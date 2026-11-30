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

interface InternalRoom {
  state: RoomState;
  disconnectedAt: Map<string, number>;
  lastAIStepAt: number;
}

export interface JoinInput {
  id: string;
  name: string;
  token?: TokenId;
}

export interface TickOutput {
  code: string;
  events: GameEvent[];
  roomState: RoomState;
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

function pickAvailableToken(players: RoomPlayer[], preferred?: TokenId): TokenId {
  const used = new Set(players.map((p) => p.token));
  if (preferred && !used.has(preferred)) return preferred;
  const free = TOKEN_DEFS.find((t) => !used.has(t.id));
  return free ? free.id : TOKEN_DEFS[0].id;
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();

  getRoomState(code: string): RoomState | null {
    return this.rooms.get(code.toUpperCase())?.state ?? null;
  }

  listPublicRooms(): RoomState[] {
    return Array.from(this.rooms.values())
      .map((r) => r.state)
      .filter((r) => r.isPublic && r.status === 'lobby');
  }

  createPrivateRoom(
    host: JoinInput,
    options?: { mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number; isPublic?: boolean },
  ): RoomState {
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const token = pickAvailableToken([], host.token);

    const roomState: RoomState = {
      code,
      isPublic: options?.isPublic ?? false,
      status: 'lobby',
      mode: options?.mode ?? 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, ...options?.houseRules },
      maxPlayers: Math.min(4, Math.max(2, options?.maxPlayers ?? 4)),
      players: [
        {
          id: host.id,
          name: host.name.trim() || 'Pemain 1',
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

    this.rooms.set(code, {
      state: roomState,
      disconnectedAt: new Map(),
      lastAIStepAt: 0,
    });
    return roomState;
  }

  joinRoomByCode(code: string, player: JoinInput): { room?: RoomState; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Kode room tidak ditemukan.' };
    const room = internal.state;

    // Rejoin if already in room
    const existing = room.players.find((p) => p.id === player.id);
    if (existing) {
      existing.connected = true;
      internal.disconnectedAt.delete(player.id);
      if (room.gameState) {
        const gp = room.gameState.players.find((p) => p.id === player.id);
        if (gp) gp.connected = true;
      }
      return { room };
    }

    if (room.status !== 'lobby') return { error: 'Permainan sudah dimulai.' };
    if (room.players.length >= room.maxPlayers) return { error: 'Room sudah penuh.' };

    const token = pickAvailableToken(room.players, player.token);
    room.players.push({
      id: player.id,
      name: player.name.trim() || `Pemain ${room.players.length + 1}`,
      token,
      color: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
      isAI: false,
      isHost: false,
      connected: true,
      ready: true,
    });

    return { room };
  }

  enqueueQuickMatch(player: JoinInput, mode: GameMode): RoomState {
    // Find an open public lobby matching the requested mode
    for (const internal of this.rooms.values()) {
      const r = internal.state;
      if (r.isPublic && r.status === 'lobby' && r.mode === mode && r.players.length < r.maxPlayers) {
        const joined = this.joinRoomByCode(r.code, player);
        if (joined.room) return joined.room;
      }
    }

    // Create a new public room for this mode
    return this.createPrivateRoom(player, { mode, isPublic: true, maxPlayers: 4 });
  }

  updateConfig(
    code: string,
    hostId: string,
    patch: { mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number },
  ): { room?: RoomState; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    const host = room.players.find((p) => p.id === hostId && p.isHost);
    if (!host) return { error: 'Hanya host yang bisa mengubah pengaturan.' };
    if (room.status !== 'lobby') return { error: 'Tidak bisa mengubah pengaturan setelah mulai.' };

    if (patch.mode) room.mode = patch.mode;
    if (patch.houseRules) room.houseRules = { ...room.houseRules, ...patch.houseRules };
    if (patch.maxPlayers) {
      room.maxPlayers = Math.min(4, Math.max(room.players.length, patch.maxPlayers));
    }
    return { room };
  }

  addAI(code: string, hostId: string, difficulty: AIDifficulty = 'pintar'): { room?: RoomState; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (!room.players.some((p) => p.id === hostId && p.isHost)) {
      return { error: 'Hanya host yang bisa menambah AI.' };
    }
    if (room.status !== 'lobby') return { error: 'Permainan sudah berjalan.' };
    if (room.players.length >= room.maxPlayers) return { error: 'Room sudah penuh.' };

    const aiNames = ['Bot Garuda', 'Bot Komodo', 'Bot Pinisi', 'Bot Nusantara'];
    const usedNames = new Set(room.players.map((p) => p.name));
    const name = aiNames.find((n) => !usedNames.has(n)) ?? `Bot ${room.players.length + 1}`;
    const token = pickAvailableToken(room.players);

    room.players.push({
      id: `ai_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name,
      token,
      color: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
      isAI: true,
      aiDifficulty: difficulty,
      isHost: false,
      connected: true,
      ready: true,
    });
    return { room };
  }

  removePlayer(code: string, hostId: string, targetId: string): { room?: RoomState; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    if (!room.players.some((p) => p.id === hostId && p.isHost)) {
      return { error: 'Hanya host yang bisa mengeluarkan pemain.' };
    }
    if (room.status !== 'lobby') return { error: 'Tidak bisa mengeluarkan pemain saat game berjalan.' };
    if (hostId === targetId) return { error: 'Gunakan leaveRoom untuk keluar.' };

    room.players = room.players.filter((p) => p.id !== targetId);
    return { room };
  }

  leaveRoom(code: string, playerId: string): { room: RoomState | null; closed: boolean } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { room: null, closed: true };
    const room = internal.state;

    if (room.status === 'lobby') {
      room.players = room.players.filter((p) => p.id !== playerId);
      const remainingHumans = room.players.filter((p) => !p.isAI);
      if (remainingHumans.length === 0) {
        this.rooms.delete(room.code);
        return { room: null, closed: true };
      }
      if (!room.players.some((p) => p.isHost)) {
        remainingHumans[0].isHost = true;
      }
      return { room, closed: false };
    }

    // Mid-game leave: permanently hand seat over to AI so match stays balanced
    const rp = room.players.find((p) => p.id === playerId);
    if (rp) {
      rp.isAI = true;
      rp.aiDifficulty = 'pintar';
      rp.connected = false;
      rp.isHost = false;
    }
    if (room.gameState) {
      const gp = room.gameState.players.find((p) => p.id === playerId);
      if (gp) {
        gp.isAI = true;
        gp.aiDifficulty = 'pintar';
        gp.connected = false;
      }
    }

    const remainingHumans = room.players.filter((p) => !p.isAI && p.connected);
    if (remainingHumans.length === 0) {
      this.rooms.delete(room.code);
      return { room: null, closed: true };
    }
    if (!room.players.some((p) => p.isHost)) {
      remainingHumans[0].isHost = true;
    }
    return { room, closed: false };
  }

  handleDisconnect(code: string, playerId: string, now = Date.now()): RoomState | null {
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

  handleReconnect(code: string, playerId: string, now = Date.now()): { room?: RoomState; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal) return { error: 'Room tidak ditemukan.' };
    const room = internal.state;
    const rp = room.players.find((p) => p.id === playerId);
    if (!rp) return { error: 'Pemain tidak terdaftar di room ini.' };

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

  submitAction(code: string, action: GameAction, now = Date.now()): { room?: RoomState; result?: ActionResult; error?: string } {
    const internal = this.rooms.get(code.toUpperCase());
    if (!internal || !internal.state.gameState) return { error: 'Permainan tidak aktif.' };

    const enriched: GameAction = 'now' in action ? { ...action, now } : action;
    const result = applyAction(internal.state.gameState, enriched);
    if (result.error) {
      return { error: result.error, result };
    }

    internal.state.gameState = result.state;
    if (result.state.phase === 'GAME_OVER') {
      internal.state.status = 'finished';
      internal.state.turnDeadline = null;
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

    for (const [code, internal] of this.rooms.entries()) {
      const room = internal.state;
      const gs = room.gameState;
      if (room.status !== 'playing' || !gs || gs.phase === 'GAME_OVER') continue;

      const roomEvents: GameEvent[] = [];

      // 1. Check 60s disconnect grace expiry -> permanent AI takeover
      for (const [pid, discAt] of internal.disconnectedAt.entries()) {
        if (now - discAt >= RECONNECT_GRACE_MS) {
          internal.disconnectedAt.delete(pid);
          const rp = room.players.find((p) => p.id === pid);
          if (rp) {
            rp.isAI = true;
            rp.aiDifficulty = 'pintar';
          }
          const gp = gs.players.find((p) => p.id === pid);
          if (gp) {
            gp.isAI = true;
            gp.aiDifficulty = 'pintar';
          }
        }
      }

      // 2. Check auction / trade / turn deadline expiry
      if (gs.phase === 'AUCTION' && gs.auction && now >= gs.auction.expiresAt) {
        const res = this.submitAction(code, { type: 'RESOLVE_AUCTION' }, now);
        if (res.result) roomEvents.push(...res.result.events);
      } else if (gs.phase === 'TRADE_PENDING' && gs.activeTrade && now >= gs.activeTrade.expiresAt) {
        const res = this.submitAction(
          code,
          { type: 'REJECT_TRADE', playerId: gs.activeTrade.toPlayerId },
          now,
        );
        if (res.result) roomEvents.push(...res.result.events);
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
          if (res.result) roomEvents.push(...res.result.events);
        }
      }

      // 3. Step AI players (or disconnected players temporarily controlled by AI)
      const latestGs = room.gameState;
      if (latestGs && latestGs.phase !== 'GAME_OVER' && now - internal.lastAIStepAt >= 2200) {
        for (const p of latestGs.players) {
          if (p.bankrupt) continue;
          if (!p.isAI && p.connected) continue;
          const aiAction = decideAIAction(latestGs, p.id);
          if (aiAction) {
            const res = this.submitAction(code, aiAction, now);
            if (res.result) {
              roomEvents.push(...res.result.events);
              internal.lastAIStepAt = now;
            }
            break;
          }
        }
      }

      if (roomEvents.length > 0) {
        outputs.push({ code, events: roomEvents, roomState: room });
      }
    }

    return outputs;
  }
}
