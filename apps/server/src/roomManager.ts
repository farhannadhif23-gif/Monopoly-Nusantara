import crypto from 'node:crypto';
import {
  DEFAULT_HOUSE_RULES,
  PLAYER_COLORS,
  RECONNECT_GRACE_MS,
  TOKEN_DEFS,
  TURN_TIMEOUT_MS,
  applyAction,
  createInitialGameState,
  decideAIAction,
  type AIDifficulty,
  type ActionResult,
  type GameAction,
  type GameEvent,
  type GameMode,
  type HouseRules,
  type RoomPlayer,
  type RoomState,
  type TokenId,
} from '@monopoli/shared';

const FINISHED_ROOM_TTL_MS = 5 * 60_000;
const MAX_PLAYER_NAME_LEN = 24;
const AI_STEP_DELAY_MS = 2_200;
const AI_POST_ROLL_DELAY_MS = 4_200;

const VALID_TOKEN_IDS = new Set<string>(TOKEN_DEFS.map((t) => t.id));
const VALID_MODES = new Set<string>(['classic', 'quick']);
const VALID_AI_DIFFICULTIES = new Set<string>(['santai', 'pintar', 'taipan']);

interface InternalRoom {
  state: RoomState;
  disconnectedAt: Map<string, number>;
  sessionTokens: Map<string, string>;
  nextAIStepAt: number;
  finishedAt: number | null;
}

export interface JoinInput {
  id: string;
  name: string;
  token?: TokenId;
  sessionToken?: string;
}

export interface PublicRoomSummary {
  code: string;
  mode: GameMode;
  status: RoomState['status'];
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

export interface TickOutput {
  code: string;
  events: GameEvent[];
  roomState: RoomState;
  closed?: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `NUSA${Math.floor(10 + Math.random() * 89)}`;
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  const cleaned = typeof raw === 'string' ? raw.trim().slice(0, MAX_PLAYER_NAME_LEN) : '';
  return cleaned || fallback;
}

function clampMaxPlayers(raw: number | undefined, minAllowed: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return Math.min(4, Math.max(minAllowed, fallback));
  }
  return Math.min(4, Math.max(minAllowed, Math.floor(raw)));
}

function pickAvailableToken(players: RoomPlayer[], preferred?: TokenId): TokenId {
  const used = new Set(players.map((p) => p.token));
  if (preferred && VALID_TOKEN_IDS.has(preferred) && !used.has(preferred)) return preferred;
  const free = TOKEN_DEFS.find((t) => !used.has(t.id));
  return free ? free.id : TOKEN_DEFS[0].id;
}

function pickAvailableColor(players: RoomPlayer[]): string {
  const used = new Set(players.map((p) => p.color));
  const free = PLAYER_COLORS.find((c) => !used.has(c));
  return free ?? PLAYER_COLORS[players.length % PLAYER_COLORS.length];
}

function enrichActionWithNow(action: GameAction, now: number): GameAction {
  switch (action.type) {
    case 'ROLL_DICE':
    case 'DECLINE_PROPERTY':
    case 'PLACE_BID':
    case 'PROPOSE_TRADE':
    case 'COUNTER_TRADE':
      return { ...action, now };
    default:
      return action;
  }
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();

  getRoomState(code: string): RoomState | null {
    if (typeof code !== 'string') return null;
    return this.rooms.get(code.toUpperCase())?.state ?? null;
  }

  getSessionToken(code: string, playerId: string): string | null {
    if (typeof code !== 'string' || typeof playerId !== 'string') return null;
    return this.rooms.get(code.toUpperCase())?.sessionTokens.get(playerId) ?? null;
  }

  listPublicRooms(): PublicRoomSummary[] {
    const out: PublicRoomSummary[] = [];
    for (const internal of this.rooms.values()) {
      const r = internal.state;
      if (!r.isPublic || r.status !== 'lobby') continue;
      const host = r.players.find((p) => p.isHost);
      if (!host || !host.connected) continue;
      out.push({
        code: r.code,
        mode: r.mode,
        status: r.status,
        playerCount: r.players.length,
        maxPlayers: r.maxPlayers,
        hostName: host.name,
      });
    }
    return out;
  }

  createPrivateRoom(
    host: JoinInput,
    options?: { mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number; isPublic?: boolean },
  ): RoomState {
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const token = pickAvailableToken([], host.token);
    const mode: GameMode = options?.mode && VALID_MODES.has(options.mode) ? options.mode : 'classic';

    const roomState: RoomState = {
      code,
      isPublic: Boolean(options?.isPublic),
      status: 'lobby',
      mode,
      houseRules: { ...DEFAULT_HOUSE_RULES, ...options?.houseRules },
      maxPlayers: clampMaxPlayers(options?.maxPlayers, 2, 4),
      players: [
        {
          id: host.id,
          name: sanitizeName(host.name, 'Pemain 1'),
          token,
          color: PLAYER_COLORS[0],
          isAI: false,
          isHost: true,
          connected: true,
          ready: true,
        },
      ],
      turnDeadline: null,
      gameState: null,
    };

    const sessionTokens = new Map<string, string>();
    sessionTokens.set(host.id, crypto.randomUUID());

    this.rooms.set(code, {
      state: roomState,
      disconnectedAt: new Map(),
      sessionTokens,
      nextAIStepAt: 0,
      finishedAt: null,
    });
    return roomState;
  }

  joinRoomByCode(code: string, player: JoinInput, now = Date.now()): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Kode room tidak valid.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Kode room tidak ditemukan.' };
    const room = internal.state;

    // Rejoin if already in room — delegate to handleReconnect with strict token enforcement
    const existing = room.players.find((p) => p.id === player.id);
    if (existing) {
      return this.handleReconnect(code, player.id, now, player.sessionToken ?? '');
    }

    if (room.status !== 'lobby') return { error: 'Permainan sudah dimulai.' };
    if (room.players.length >= room.maxPlayers) return { error: 'Room sudah penuh.' };

    const token = pickAvailableToken(room.players, player.token);
    room.players.push({
      id: player.id,
      name: sanitizeName(player.name, `Pemain ${room.players.length + 1}`),
      token,
      color: pickAvailableColor(room.players),
      isAI: false,
      isHost: false,
      connected: true,
      ready: true,
    });
    internal.sessionTokens.set(player.id, crypto.randomUUID());

    return { room };
  }

  enqueueQuickMatch(player: JoinInput, mode: GameMode): RoomState {
    const safeMode: GameMode = VALID_MODES.has(mode) ? mode : 'classic';
    // Find an open public lobby matching the requested mode whose host is still connected
    for (const internal of this.rooms.values()) {
      const r = internal.state;
      const host = r.players.find((p) => p.isHost);
      if (
        r.isPublic &&
        r.status === 'lobby' &&
        r.mode === safeMode &&
        r.players.length < r.maxPlayers &&
        host?.connected
      ) {
        const joined = this.joinRoomByCode(r.code, player);
        if (joined.room) return joined.room;
      }
    }

    // Create a new public room for this mode
    return this.createPrivateRoom(player, { mode: safeMode, isPublic: true, maxPlayers: 4 });
  }

  updateConfig(
    code: string,
    hostId: string,
    patch: { mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number },
  ): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Room tidak ditemukan.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    const host = room.players.find((p) => p.id === hostId && p.isHost);
    if (!host) return { error: 'Hanya host yang bisa mengubah pengaturan.' };
    if (room.status !== 'lobby') return { error: 'Tidak bisa mengubah pengaturan setelah mulai.' };

    if (patch.mode && VALID_MODES.has(patch.mode)) room.mode = patch.mode;
    if (patch.houseRules) room.houseRules = { ...room.houseRules, ...patch.houseRules };
    if (patch.maxPlayers !== undefined) {
      room.maxPlayers = clampMaxPlayers(patch.maxPlayers, Math.max(2, room.players.length), room.maxPlayers);
    }
    return { room };
  }

  addAI(code: string, hostId: string, difficulty: AIDifficulty = 'pintar'): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Room tidak ditemukan.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (!room.players.some((p) => p.id === hostId && p.isHost)) {
      return { error: 'Hanya host yang bisa menambah AI.' };
    }
    if (room.status !== 'lobby') return { error: 'Permainan sudah berjalan.' };
    if (room.players.length >= room.maxPlayers) return { error: 'Room sudah penuh.' };

    const safeDiff: AIDifficulty = VALID_AI_DIFFICULTIES.has(difficulty) ? difficulty : 'pintar';
    const aiNames = ['Bot Garuda', 'Bot Komodo', 'Bot Pinisi', 'Bot Nusantara'];
    const usedNames = new Set(room.players.map((p) => p.name));
    const name = aiNames.find((n) => !usedNames.has(n)) ?? `Bot ${room.players.length + 1}`;
    const token = pickAvailableToken(room.players);

    room.players.push({
      id: `ai_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name,
      token,
      color: pickAvailableColor(room.players),
      isAI: true,
      aiDifficulty: safeDiff,
      isHost: false,
      connected: true,
      ready: true,
    });
    return { room };
  }

  removePlayer(code: string, hostId: string, targetId: string): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Room tidak ditemukan.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (!room.players.some((p) => p.id === hostId && p.isHost)) {
      return { error: 'Hanya host yang bisa mengeluarkan pemain.' };
    }
    if (room.status !== 'lobby') return { error: 'Tidak bisa mengeluarkan pemain saat game berjalan.' };
    if (hostId === targetId) return { error: 'Gunakan leaveRoom untuk keluar.' };

    room.players = room.players.filter((p) => p.id !== targetId);
    internal.disconnectedAt.delete(targetId);
    internal.sessionTokens.delete(targetId);
    return { room };
  }

  leaveRoom(code: string, playerId: string): { room: RoomState | null; closed: boolean } {
    if (typeof code !== 'string') return { room: null, closed: false };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { room: null, closed: true };
    const room = internal.state;

    // Verify playerId is actually a member of this room before mutating or closing
    const member = room.players.find((p) => p.id === playerId);
    if (!member) {
      return { room: null, closed: false };
    }

    internal.disconnectedAt.delete(playerId);
    internal.sessionTokens.delete(playerId);

    if (room.status === 'lobby') {
      room.players = room.players.filter((p) => p.id !== playerId);
      const remainingHumans = room.players.filter((p) => !p.isAI);
      if (remainingHumans.length === 0) {
        this.rooms.delete(room.code);
        return { room: null, closed: true };
      }
      if (!room.players.some((p) => p.isHost)) {
        const connectedHuman = remainingHumans.find((p) => p.connected) ?? remainingHumans[0];
        connectedHuman.isHost = true;
      }
      return { room, closed: false };
    }

    // Mid-game leave: permanently hand seat over to AI so match stays balanced
    member.isAI = true;
    member.aiDifficulty = 'pintar';
    member.connected = false;
    member.isHost = false;

    if (room.gameState) {
      const gp = room.gameState.players.find((p) => p.id === playerId);
      if (gp) {
        gp.isAI = true;
        gp.aiDifficulty = 'pintar';
        gp.connected = false;
      }
    }

    // Keep room alive as long as at least one non-AI human remains (even if briefly within 60s reconnect grace)
    const remainingHumans = room.players.filter((p) => !p.isAI);
    if (remainingHumans.length === 0) {
      this.rooms.delete(room.code);
      return { room: null, closed: true };
    }
    if (!room.players.some((p) => p.isHost)) {
      const nextHost = remainingHumans.find((p) => p.connected) ?? remainingHumans[0];
      nextHost.isHost = true;
    }
    return { room, closed: false };
  }

  handleDisconnect(code: string, playerId: string, now = Date.now()): RoomState | null {
    if (typeof code !== 'string') return null;
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return null;
    const room = internal.state;
    const rp = room.players.find((p) => p.id === playerId);
    if (!rp || rp.isAI) return room;

    rp.connected = false;
    internal.disconnectedAt.set(playerId, now);
    if (room.gameState) {
      const gp = room.gameState.players.find((p) => p.id === playerId);
      if (gp) gp.connected = false;
    }
    return room;
  }

  handleReconnect(
    code: string,
    playerId: string,
    now = Date.now(),
    sessionToken?: string,
  ): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Room tidak ditemukan.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (room.status === 'finished') return { error: 'Permainan sudah selesai.' };
    const rp = room.players.find((p) => p.id === playerId);
    if (!rp) return { error: 'Pemain tidak terdaftar di room ini.' };

    const expectedToken = internal.sessionTokens.get(playerId);
    if (sessionToken !== undefined && expectedToken && sessionToken !== expectedToken) {
      return { error: 'Token sesi tidak valid.' };
    }

    const discAt = internal.disconnectedAt.get(playerId);
    if (discAt !== undefined && now - discAt > RECONNECT_GRACE_MS) {
      return { error: 'Waktu reconnect 60 detik sudah habis; kursi diambil alih AI.' };
    }
    if (rp.isAI) {
      return { error: 'Kursi sudah diambil alih AI.' };
    }

    rp.connected = true;
    internal.disconnectedAt.delete(playerId);
    if (room.gameState) {
      const gp = room.gameState.players.find((p) => p.id === playerId);
      if (gp) gp.connected = true;
    }
    return { room };
  }

  startMatch(code: string, hostId: string, now = Date.now()): { room?: RoomState; error?: string } {
    if (typeof code !== 'string') return { error: 'Room tidak ditemukan.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (!room.players.some((p) => p.id === hostId && p.isHost)) {
      return { error: 'Hanya host yang bisa memulai permainan.' };
    }
    if (room.status !== 'lobby') return { error: 'Permainan sudah dimulai.' };

    // Auto-backfill 1 AI if solo host clicks start
    if (room.players.length < 2) {
      this.addAI(room.code, hostId, 'pintar');
    }

    room.gameState = createInitialGameState({
      id: `match_${room.code}_${now}`,
      mode: room.mode,
      houseRules: room.houseRules,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        token: p.token,
        color: p.color,
        isAI: p.isAI,
        aiDifficulty: p.aiDifficulty,
      })),
      now,
    });
    room.status = 'playing';
    room.turnDeadline = now + TURN_TIMEOUT_MS;
    return { room };
  }

  submitAction(
    code: string,
    action: GameAction,
    now = Date.now(),
  ): { room?: RoomState; result?: ActionResult; error?: string } {
    if (typeof code !== 'string') return { error: 'Permainan tidak aktif.' };
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal || !internal.state.gameState) return { error: 'Permainan tidak aktif.' };

    const enriched = enrichActionWithNow(action, now);
    const result = applyAction(internal.state.gameState, enriched);
    if (result.error) {
      return { error: result.error, result };
    }

    internal.state.gameState = result.state;
    if (action.type === 'ROLL_DICE') {
      internal.nextAIStepAt = Math.max(internal.nextAIStepAt, now + AI_POST_ROLL_DELAY_MS);
    }
    if (result.state.phase === 'GAME_OVER') {
      internal.state.status = 'finished';
      internal.state.turnDeadline = null;
      internal.finishedAt = now;
    } else if (result.state.phase === 'AUCTION' && result.state.auction) {
      internal.state.turnDeadline = result.state.auction.expiresAt;
    } else if (result.state.phase === 'TRADE_PENDING' && result.state.activeTrade) {
      internal.state.turnDeadline = result.state.activeTrade.expiresAt;
    } else {
      internal.state.turnDeadline = now + TURN_TIMEOUT_MS;
    }

    return { room: internal.state, result };
  }

  tickTimers(now = Date.now()): TickOutput[] {
    const outputs: TickOutput[] = [];

    for (const [code, internal] of Array.from(this.rooms.entries())) {
      try {
        const room = internal.state;

        // Clean up expired finished rooms to prevent unbounded memory leaks
        if (room.status === 'finished') {
          const allHumansGone = room.players.every((p) => p.isAI || !p.connected);
          if (
            (internal.finishedAt !== null && now - internal.finishedAt >= FINISHED_ROOM_TTL_MS) ||
            (allHumansGone && internal.finishedAt !== null && now - internal.finishedAt >= 30_000)
          ) {
            this.rooms.delete(code);
            outputs.push({ code, events: [], roomState: room, closed: true });
          }
          continue;
        }

        // Clean up disconnected lobby players & dead zombie lobbies
        if (room.status === 'lobby') {
          let lobbyChanged = false;
          for (const [pid, discAt] of Array.from(internal.disconnectedAt.entries())) {
            if (now - discAt >= RECONNECT_GRACE_MS) {
              internal.disconnectedAt.delete(pid);
              internal.sessionTokens.delete(pid);
              room.players = room.players.filter((p) => p.id !== pid);
              lobbyChanged = true;
            }
          }
          if (lobbyChanged) {
            const remainingHumans = room.players.filter((p) => !p.isAI);
            if (remainingHumans.length === 0) {
              this.rooms.delete(code);
              outputs.push({ code, events: [], roomState: room, closed: true });
              continue;
            }
            if (!room.players.some((p) => p.isHost)) {
              const nextHost = remainingHumans.find((p) => p.connected) ?? remainingHumans[0];
              nextHost.isHost = true;
            }
            outputs.push({ code, events: [], roomState: room });
          }
          continue;
        }

        const gs = room.gameState;
        if (!gs || gs.phase === 'GAME_OVER') continue;

        const roomEvents: GameEvent[] = [];
        let stateChanged = false;

        // 1. Check 60s disconnect grace expiry -> permanent AI takeover & host migration
        for (const [pid, discAt] of Array.from(internal.disconnectedAt.entries())) {
          if (now - discAt >= RECONNECT_GRACE_MS) {
            internal.disconnectedAt.delete(pid);
            internal.sessionTokens.delete(pid);
            const rp = room.players.find((p) => p.id === pid);
            if (rp) {
              rp.isAI = true;
              rp.aiDifficulty = 'pintar';
              rp.isHost = false;
              stateChanged = true;
            }
            const gp = gs.players.find((p) => p.id === pid);
            if (gp) {
              gp.isAI = true;
              gp.aiDifficulty = 'pintar';
              stateChanged = true;
            }
          }
        }

        if (stateChanged) {
          const remainingHumans = room.players.filter((p) => !p.isAI);
          if (remainingHumans.length === 0) {
            this.rooms.delete(code);
            outputs.push({ code, events: roomEvents, roomState: room, closed: true });
            continue;
          }
          if (!room.players.some((p) => p.isHost)) {
            const nextHost = remainingHumans.find((p) => p.connected) ?? remainingHumans[0];
            nextHost.isHost = true;
          }
        }

        // 2. Check auction / trade / turn deadline expiry
        if (gs.phase === 'AUCTION' && gs.auction && now >= gs.auction.expiresAt) {
          const res = this.submitAction(code, { type: 'RESOLVE_AUCTION' }, now);
          if (!res.error && res.result) roomEvents.push(...res.result.events);
        } else if (gs.phase === 'TRADE_PENDING' && gs.activeTrade && now >= gs.activeTrade.expiresAt) {
          const res = this.submitAction(
            code,
            { type: 'REJECT_TRADE', playerId: gs.activeTrade.toPlayerId },
            now,
          );
          if (!res.error && res.result) roomEvents.push(...res.result.events);
        } else if (room.turnDeadline && now >= room.turnDeadline) {
          const active = gs.players[gs.currentPlayerIndex];
          let fallback: GameAction | null = null;
          if (gs.phase === 'WAITING_ROLL') fallback = { type: 'ROLL_DICE', playerId: active.id, now };
          else if (gs.phase === 'AWAITING_BUY_DECISION') fallback = { type: 'DECLINE_PROPERTY', playerId: active.id, now };
          else if (gs.phase === 'DEBT_RESOLUTION' && gs.debt) {
            fallback = { type: 'AUTO_LIQUIDATE_DEBT', playerId: gs.debt.debtorId };
          } else if (gs.phase === 'TURN_END') fallback = { type: 'END_TURN', playerId: active.id };

          if (fallback) {
            const res = this.submitAction(code, fallback, now);
            if (!res.error && res.result) roomEvents.push(...res.result.events);
          }
        }

        // 3. Step AI players (or disconnected players temporarily controlled by AI)
        const latestGs = room.gameState;
        if (latestGs && latestGs.phase !== 'GAME_OVER' && now >= internal.nextAIStepAt) {
          for (const p of latestGs.players) {
            if (p.bankrupt) continue;
            if (!p.isAI && p.connected) continue;
            const aiAction = decideAIAction(latestGs, p.id, now);
            if (aiAction) {
              const res = this.submitAction(code, aiAction, now);
              if (!res.error && res.result) {
                roomEvents.push(...res.result.events);
                internal.nextAIStepAt =
                  now + (aiAction.type === 'ROLL_DICE' ? AI_POST_ROLL_DELAY_MS : AI_STEP_DELAY_MS);
                break;
              }
            }
          }
        }

        if (stateChanged || roomEvents.length > 0) {
          outputs.push({ code, events: roomEvents, roomState: room });
        }
      } catch (err) {
        console.error(`[RoomManager.tickTimers] error in room ${code}:`, err);
      }
    }

    return outputs;
  }
}
