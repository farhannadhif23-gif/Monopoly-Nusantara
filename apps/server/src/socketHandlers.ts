import type { Server, Socket } from 'socket.io';
import type {
  AIDifficulty,
  ChatMessage,
  ColorGroup,
  DirtyTrickId,
  GameAction,
  GameMode,
  HouseRules,
  PlayerPresenceEvent,
  SideBetType,
  TokenId,
} from '@monopoli/shared';
import type { RoomManager } from './roomManager.js';

interface SocketMeta {
  playerId?: string;
  playerName?: string;
  roomCode?: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isTileIndex(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 40;
}

function isTileIndexArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.every((item) => isTileIndex(item));
}

function isNonNegSafeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

const VALID_DIRTY_TRICKS = new Set<DirtyTrickId>([
  'kriminalisasi',
  'proyek_mangkrak',
  'revisi_tarif',
  'studi_banding',
  'bekingan',
]);

const VALID_COLOR_GROUPS = new Set<ColorGroup>([
  'brown',
  'light_blue',
  'magenta',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
]);

const VALID_SIDE_BETS = new Set<SideBetType>(['pay', 'double', 'jail']);

/**
 * Validates and rebuilds a client-submitted GameAction using a strict whitelist.
 * Strips internal/server-only fields (`forcedDice`, `now`) and rejects server-only actions.
 */
export function sanitizeClientAction(
  raw: unknown,
  expectedPlayerId: string,
): { action?: GameAction; error?: string } {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return { error: 'Format aksi tidak valid.' };
  }
  if (
    raw.type === 'RESOLVE_AUCTION' ||
    raw.type === 'RESOLVE_TAKEOVER' ||
    raw.type === 'FINISH_BY_NET_WORTH' ||
    raw.type === 'AWARD_BONUS_CASH'
  ) {
    return { error: 'Aksi ini hanya dapat dijalankan oleh server.' };
  }
  if (typeof raw.playerId !== 'string' || raw.playerId !== expectedPlayerId) {
    return { error: 'Tidak berhak mengirim aksi atas nama pemain lain.' };
  }
  const playerId = expectedPlayerId;

  switch (raw.type) {
    case 'ROLL_DICE': {
      // Intentionally omit forcedDice & now so clients cannot rig rolls or spoof timestamps
      const actionId =
        typeof raw.actionId === 'string' && raw.actionId.trim().length > 0
          ? raw.actionId.trim().slice(0, 64)
          : undefined;
      return { action: actionId ? { type: 'ROLL_DICE', playerId, actionId } : { type: 'ROLL_DICE', playerId } };
    }
    case 'BUY_PROPERTY':
      return { action: { type: 'BUY_PROPERTY', playerId } };
    case 'DECLINE_PROPERTY':
      return { action: { type: 'DECLINE_PROPERTY', playerId } };
    case 'PLACE_BID':
      if (!isNonNegSafeInt(raw.amount)) return { error: 'Nominal tawaran tidak valid.' };
      return { action: { type: 'PLACE_BID', playerId, amount: raw.amount } };
    case 'PASS_AUCTION':
      return { action: { type: 'PASS_AUCTION', playerId } };
    case 'BUILD_HOUSE':
      if (!isTileIndex(raw.tileIndex)) return { error: 'Indeks petak tidak valid.' };
      return { action: { type: 'BUILD_HOUSE', playerId, tileIndex: raw.tileIndex } };
    case 'SELL_HOUSE':
      if (!isTileIndex(raw.tileIndex)) return { error: 'Indeks petak tidak valid.' };
      return { action: { type: 'SELL_HOUSE', playerId, tileIndex: raw.tileIndex } };
    case 'MORTGAGE_PROPERTY':
      if (!isTileIndex(raw.tileIndex)) return { error: 'Indeks petak tidak valid.' };
      return { action: { type: 'MORTGAGE_PROPERTY', playerId, tileIndex: raw.tileIndex } };
    case 'UNMORTGAGE_PROPERTY':
      if (!isTileIndex(raw.tileIndex)) return { error: 'Indeks petak tidak valid.' };
      return { action: { type: 'UNMORTGAGE_PROPERTY', playerId, tileIndex: raw.tileIndex } };
    case 'PAY_JAIL_FINE':
      return { action: { type: 'PAY_JAIL_FINE', playerId } };
    case 'USE_JAIL_CARD':
      return { action: { type: 'USE_JAIL_CARD', playerId } };
    case 'PROPOSE_TRADE':
      if (
        !isNonEmptyString(raw.toPlayerId) ||
        !isNonNegSafeInt(raw.offerCash) ||
        !isTileIndexArray(raw.offerProperties) ||
        !isNonNegSafeInt(raw.offerJailCards) ||
        !isNonNegSafeInt(raw.requestCash) ||
        !isTileIndexArray(raw.requestProperties) ||
        !isNonNegSafeInt(raw.requestJailCards)
      ) {
        return { error: 'Data tawaran trade tidak valid.' };
      }
      return {
        action: {
          type: 'PROPOSE_TRADE',
          playerId,
          toPlayerId: raw.toPlayerId,
          offerCash: raw.offerCash,
          offerProperties: [...raw.offerProperties],
          offerJailCards: raw.offerJailCards,
          requestCash: raw.requestCash,
          requestProperties: [...raw.requestProperties],
          requestJailCards: raw.requestJailCards,
        },
      };
    case 'COUNTER_TRADE':
      if (
        !isNonNegSafeInt(raw.offerCash) ||
        !isTileIndexArray(raw.offerProperties) ||
        !isNonNegSafeInt(raw.offerJailCards) ||
        !isNonNegSafeInt(raw.requestCash) ||
        !isTileIndexArray(raw.requestProperties) ||
        !isNonNegSafeInt(raw.requestJailCards)
      ) {
        return { error: 'Data counter-offer tidak valid.' };
      }
      return {
        action: {
          type: 'COUNTER_TRADE',
          playerId,
          offerCash: raw.offerCash,
          offerProperties: [...raw.offerProperties],
          offerJailCards: raw.offerJailCards,
          requestCash: raw.requestCash,
          requestProperties: [...raw.requestProperties],
          requestJailCards: raw.requestJailCards,
        },
      };
    case 'ACCEPT_TRADE':
      return { action: { type: 'ACCEPT_TRADE', playerId } };
    case 'REJECT_TRADE':
      return { action: { type: 'REJECT_TRADE', playerId } };
    case 'PAY_DEBT':
      return { action: { type: 'PAY_DEBT', playerId } };
    case 'AUTO_LIQUIDATE_DEBT':
      return { action: { type: 'AUTO_LIQUIDATE_DEBT', playerId } };
    case 'DECLARE_BANKRUPTCY':
      return { action: { type: 'DECLARE_BANKRUPTCY', playerId } };
    case 'END_TURN':
      return { action: { type: 'END_TURN', playerId } };
    case 'CHOOSE_CARD':
      if (!isNonEmptyString(raw.cardId) || raw.cardId.trim().length > 64) {
        return { error: 'Pilihan kartu tidak valid.' };
      }
      return { action: { type: 'CHOOSE_CARD', playerId, cardId: raw.cardId.trim() } };
    case 'GARUDA_REROLL':
      // Intentionally omit forcedDice & now so clients cannot rig rerolls or spoof timestamps
      return { action: { type: 'GARUDA_REROLL', playerId } };
    case 'FAST_TRAVEL_TRANSPORT':
      if (!isTileIndex(raw.targetTileIndex)) {
        return { error: 'Tujuan petak transportasi tidak valid.' };
      }
      return { action: { type: 'FAST_TRAVEL_TRANSPORT', playerId, targetTileIndex: raw.targetTileIndex } };
    case 'USE_DIRTY_TRICK': {
      if (typeof raw.trickId !== 'string' || !VALID_DIRTY_TRICKS.has(raw.trickId as DirtyTrickId)) {
        return { error: 'Manuver Lobi Gelap tidak valid.' };
      }
      const targetPlayerId = isNonEmptyString(raw.targetPlayerId) ? raw.targetPlayerId.trim().slice(0, 64) : undefined;
      const targetTileIndex = isTileIndex(raw.targetTileIndex) ? raw.targetTileIndex : undefined;
      const targetGroup =
        typeof raw.targetGroup === 'string' && VALID_COLOR_GROUPS.has(raw.targetGroup as ColorGroup)
          ? (raw.targetGroup as ColorGroup)
          : undefined;
      return {
        action: {
          type: 'USE_DIRTY_TRICK',
          playerId,
          trickId: raw.trickId as DirtyTrickId,
          targetPlayerId,
          targetTileIndex,
          targetGroup,
        },
      };
    }
    case 'CHOOSE_MAGNET_SHIFT':
      if (raw.shift !== -1 && raw.shift !== 0 && raw.shift !== 1) {
        return { error: 'Geser Dadu Magnet tidak valid.' };
      }
      return { action: { type: 'CHOOSE_MAGNET_SHIFT', playerId, shift: raw.shift } };
    case 'INITIATE_TAKEOVER':
      if (!isTileIndex(raw.tileIndex)) return { error: 'Petak sengketa tidak valid.' };
      return { action: { type: 'INITIATE_TAKEOVER', playerId, tileIndex: raw.tileIndex } };
    case 'RESPOND_TAKEOVER':
      if (typeof raw.defend !== 'boolean') return { error: 'Pilihan sengketa tidak valid.' };
      return { action: { type: 'RESPOND_TAKEOVER', playerId, defend: raw.defend } };
    case 'TAKE_LOAN':
      if (raw.amount !== 3_000_000 && raw.amount !== 5_000_000) {
        return { error: 'Nominal Dana Talangan tidak valid.' };
      }
      return { action: { type: 'TAKE_LOAN', playerId, amount: raw.amount } };
    case 'REPAY_LOAN':
      return { action: { type: 'REPAY_LOAN', playerId } };
    case 'PROPOSE_COALITION':
      if (!isNonEmptyString(raw.targetPlayerId)) return { error: 'Target koalisi tidak valid.' };
      return { action: { type: 'PROPOSE_COALITION', playerId, targetPlayerId: raw.targetPlayerId.trim().slice(0, 64) } };
    case 'RESPOND_COALITION':
      if (typeof raw.accept !== 'boolean') return { error: 'Respon koalisi tidak valid.' };
      return { action: { type: 'RESPOND_COALITION', playerId, accept: raw.accept } };
    case 'BETRAY_COALITION':
      return { action: { type: 'BETRAY_COALITION', playerId } };
    case 'PLACE_SIDE_BET':
      if (typeof raw.betType !== 'string' || !VALID_SIDE_BETS.has(raw.betType as SideBetType)) {
        return { error: 'Jenis taruhan tidak valid.' };
      }
      return { action: { type: 'PLACE_SIDE_BET', playerId, betType: raw.betType as SideBetType } };
    default:
      return { error: 'Jenis aksi tidak dikenal.' };
  }
}

export function registerSocketHandlers(io: Server, manager: RoomManager): void {
  const socketRegistry = new Map<string, { socket: Socket; meta: SocketMeta }>();

  const leaveCurrentRoom = (socket: Socket, meta: SocketMeta): void => {
    if (!meta.roomCode || !meta.playerId) return;
    const prevCode = meta.roomCode;
    const prevPlayerId = meta.playerId;
    const res = manager.leaveRoom(prevCode, prevPlayerId);
    socket.leave(prevCode);
    meta.roomCode = undefined;
    if (res.closed) {
      io.to(prevCode).emit('room:closed');
    } else if (res.room) {
      io.to(res.room.code).emit('room:updated', res.room);
      if (res.room.gameState) {
        io.to(res.room.code).emit('game:update', {
          seq: manager.getStateSeq(res.room.code),
          state: res.room.gameState,
          events: [],
          room: res.room,
        });
      }
    }
  };

  io.on('connection', (socket: Socket) => {
    const meta: SocketMeta = {};
    let lastChatAt = 0;

    const registerPlayerSocket = (playerId: string) => {
      socketRegistry.set(playerId, { socket, meta });
    };

    socket.on(
      'room:create',
      (
        payload: {
          playerId?: string;
          name?: string;
          token?: TokenId;
          mode?: GameMode;
          houseRules?: Partial<HouseRules>;
          maxPlayers?: number;
        },
        cb?: (resp: unknown) => void,
      ) => {
        try {
          if (!isRecord(payload) || !isNonEmptyString(payload.playerId)) {
            cb?.({ ok: false, error: 'Payload pembuatan room tidak valid.' });
            return;
          }
          leaveCurrentRoom(socket, meta);
          const room = manager.createPrivateRoom(
            { id: payload.playerId, name: typeof payload.name === 'string' ? payload.name : '', token: payload.token },
            { mode: payload.mode, houseRules: payload.houseRules, maxPlayers: payload.maxPlayers },
          );
          const sessionToken = manager.getSessionToken(room.code, payload.playerId);
          meta.playerId = payload.playerId;
          meta.playerName = room.players[0]?.name ?? 'Pemain 1';
          meta.roomCode = room.code;
          registerPlayerSocket(payload.playerId);
          socket.join(room.code);
          io.to(room.code).emit('room:updated', room);
          cb?.({ ok: true, room, sessionToken });
        } catch (err) {
          console.error('[room:create] error:', err);
          cb?.({ ok: false, error: 'Gagal membuat room.' });
        }
      },
    );

    socket.on(
      'room:join',
      (
        payload: { code?: string; playerId?: string; name?: string; token?: TokenId; sessionToken?: string },
        cb?: (resp: unknown) => void,
      ) => {
        try {
          if (!isRecord(payload) || !isNonEmptyString(payload.code) || !isNonEmptyString(payload.playerId)) {
            cb?.({ ok: false, error: 'Kode room atau ID pemain tidak valid.' });
            return;
          }
          const targetCode = payload.code.trim().toUpperCase();
          if (meta.roomCode && meta.roomCode !== targetCode) {
            leaveCurrentRoom(socket, meta);
          }
          const res = manager.joinRoomByCode(targetCode, {
            id: payload.playerId,
            name: typeof payload.name === 'string' ? payload.name : '',
            token: payload.token,
            sessionToken: typeof payload.sessionToken === 'string' ? payload.sessionToken : undefined,
          });
          if (res.error || !res.room) {
            cb?.({ ok: false, error: res.error });
            return;
          }
          const joinedPlayer = res.room.players.find((p) => p.id === payload.playerId);
          const sessionToken = manager.getSessionToken(res.room.code, payload.playerId);
          const seq = manager.getStateSeq(res.room.code);
          meta.playerId = payload.playerId;
          meta.playerName = joinedPlayer?.name ?? 'Pemain';
          meta.roomCode = res.room.code;
          registerPlayerSocket(payload.playerId);
          socket.join(res.room.code);
          io.to(res.room.code).emit('room:updated', res.room);
          if (res.room.gameState) {
            io.to(res.room.code).emit('game:update', {
              seq,
              state: res.room.gameState,
              events: [],
              room: res.room,
            });
          }
          if (res.reconnected) {
            const presence: PlayerPresenceEvent = {
              playerId: payload.playerId,
              playerName: meta.playerName,
              status: 'online',
              timestamp: Date.now(),
            };
            io.to(res.room.code).emit('player:presence', presence);
          }
          cb?.({ ok: true, room: res.room, sessionToken, seq });
        } catch (err) {
          console.error('[room:join] error:', err);
          cb?.({ ok: false, error: 'Gagal bergabung ke room.' });
        }
      },
    );

    socket.on(
      'room:quickmatch',
      (
        payload: { playerId?: string; name?: string; token?: TokenId; mode?: GameMode },
        cb?: (resp: unknown) => void,
      ) => {
        try {
          if (!isRecord(payload) || !isNonEmptyString(payload.playerId)) {
            cb?.({ ok: false, error: 'Payload Quick Match tidak valid.' });
            return;
          }
          leaveCurrentRoom(socket, meta);
          const room = manager.enqueueQuickMatch(
            { id: payload.playerId, name: typeof payload.name === 'string' ? payload.name : '', token: payload.token },
            payload.mode ?? 'classic',
          );
          const joinedPlayer = room.players.find((p) => p.id === payload.playerId);
          const sessionToken = manager.getSessionToken(room.code, payload.playerId);
          meta.playerId = payload.playerId;
          meta.playerName = joinedPlayer?.name ?? 'Pemain';
          meta.roomCode = room.code;
          registerPlayerSocket(payload.playerId);
          socket.join(room.code);
          io.to(room.code).emit('room:updated', room);
          cb?.({ ok: true, room, sessionToken });
        } catch (err) {
          console.error('[room:quickmatch] error:', err);
          cb?.({ ok: false, error: 'Gagal masuk antrean Quick Match.' });
        }
      },
    );

    socket.on(
      'room:updateConfig',
      (
        payload: { code?: string; mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number },
        cb?: (resp: unknown) => void,
      ) => {
        try {
          if (!meta.playerId || !meta.roomCode) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
          if (!isRecord(payload) || !isNonEmptyString(payload.code) || payload.code.toUpperCase() !== meta.roomCode) {
            return cb?.({ ok: false, error: 'Kode room tidak sesuai.' });
          }
          const res = manager.updateConfig(meta.roomCode, meta.playerId, payload);
          if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
          io.to(res.room.code).emit('room:updated', res.room);
          cb?.({ ok: true, room: res.room });
        } catch (err) {
          console.error('[room:updateConfig] error:', err);
          cb?.({ ok: false, error: 'Gagal memperbarui pengaturan room.' });
        }
      },
    );

    socket.on(
      'room:addAI',
      (payload: { code?: string; difficulty?: AIDifficulty }, cb?: (resp: unknown) => void) => {
        try {
          if (!meta.playerId || !meta.roomCode) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
          if (!isRecord(payload) || !isNonEmptyString(payload.code) || payload.code.toUpperCase() !== meta.roomCode) {
            return cb?.({ ok: false, error: 'Kode room tidak sesuai.' });
          }
          const res = manager.addAI(meta.roomCode, meta.playerId, payload.difficulty);
          if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
          io.to(res.room.code).emit('room:updated', res.room);
          cb?.({ ok: true, room: res.room });
        } catch (err) {
          console.error('[room:addAI] error:', err);
          cb?.({ ok: false, error: 'Gagal menambahkan AI.' });
        }
      },
    );

    socket.on(
      'room:removePlayer',
      (payload: { code?: string; targetId?: string }, cb?: (resp: unknown) => void) => {
        try {
          if (!meta.playerId || !meta.roomCode) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
          if (
            !isRecord(payload) ||
            !isNonEmptyString(payload.code) ||
            !isNonEmptyString(payload.targetId) ||
            payload.code.toUpperCase() !== meta.roomCode
          ) {
            return cb?.({ ok: false, error: 'Payload tidak valid.' });
          }
          const res = manager.removePlayer(meta.roomCode, meta.playerId, payload.targetId);
          if (res.error || !res.room) return cb?.({ ok: false, error: res.error });

          // Evict kicked player's socket from the room and notify them
          const targetEntry = socketRegistry.get(payload.targetId);
          if (targetEntry && targetEntry.meta.roomCode === res.room.code) {
            targetEntry.socket.leave(res.room.code);
            targetEntry.meta.roomCode = undefined;
            targetEntry.socket.emit('room:kicked', { code: res.room.code });
          }

          io.to(res.room.code).emit('room:updated', res.room);
          cb?.({ ok: true, room: res.room });
        } catch (err) {
          console.error('[room:removePlayer] error:', err);
          cb?.({ ok: false, error: 'Gagal mengeluarkan pemain.' });
        }
      },
    );

    socket.on('room:start', (payload: { code?: string }, cb?: (resp: unknown) => void) => {
      try {
        if (!meta.playerId || !meta.roomCode) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
        if (!isRecord(payload) || !isNonEmptyString(payload.code) || payload.code.toUpperCase() !== meta.roomCode) {
          return cb?.({ ok: false, error: 'Kode room tidak sesuai.' });
        }
        const res = manager.startMatch(meta.roomCode, meta.playerId);
        if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
        io.to(res.room.code).emit('room:updated', res.room);
        if (res.room.gameState) {
          io.to(res.room.code).emit('game:update', {
            seq: manager.getStateSeq(res.room.code),
            state: res.room.gameState,
            events: [],
            room: res.room,
          });
        }
        cb?.({ ok: true, room: res.room });
      } catch (err) {
        console.error('[room:start] error:', err);
        cb?.({ ok: false, error: 'Gagal memulai permainan.' });
      }
    });

    socket.on(
      'room:reconnect',
      (payload: { code?: string; playerId?: string; sessionToken?: string }, cb?: (resp: unknown) => void) => {
        try {
          if (!isRecord(payload) || !isNonEmptyString(payload.code) || !isNonEmptyString(payload.playerId)) {
            return cb?.({ ok: false, error: 'Payload reconnect tidak valid.' });
          }
          const targetCode = payload.code.trim().toUpperCase();
          if (meta.roomCode && meta.roomCode !== targetCode) {
            leaveCurrentRoom(socket, meta);
          }
          const token = typeof payload.sessionToken === 'string' ? payload.sessionToken : '';
          const res = manager.handleReconnect(targetCode, payload.playerId, Date.now(), token);
          if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
          const rp = res.room.players.find((p) => p.id === payload.playerId);
          const seq = manager.getStateSeq(res.room.code);
          meta.playerId = payload.playerId;
          meta.playerName = rp?.name ?? meta.playerName ?? 'Pemain';
          meta.roomCode = res.room.code;
          registerPlayerSocket(payload.playerId);
          socket.join(res.room.code);
          io.to(res.room.code).emit('room:updated', res.room);
          if (res.room.gameState) {
            io.to(res.room.code).emit('game:update', {
              seq,
              state: res.room.gameState,
              events: [],
              room: res.room,
            });
          }
          if (res.reconnected) {
            const presence: PlayerPresenceEvent = {
              playerId: payload.playerId,
              playerName: meta.playerName,
              status: 'online',
              timestamp: Date.now(),
            };
            io.to(res.room.code).emit('player:presence', presence);
          }
          cb?.({ ok: true, room: res.room, seq });
        } catch (err) {
          console.error('[room:reconnect] error:', err);
          cb?.({ ok: false, error: 'Gagal menyambung ulang ke room.' });
        }
      },
    );

    socket.on('room:leave', (payload: { code?: string }) => {
      try {
        if (!meta.playerId || !meta.roomCode) return;
        if (!isRecord(payload) || !isNonEmptyString(payload.code)) return;
        if (payload.code.trim().toUpperCase() !== meta.roomCode) return;
        leaveCurrentRoom(socket, meta);
      } catch (err) {
        console.error('[room:leave] error:', err);
      }
    });

    socket.on('game:action', (payload: { code?: string; action?: unknown }, cb?: (resp: unknown) => void) => {
      try {
        if (!meta.playerId || !meta.roomCode) {
          const err = 'Belum tergabung dalam room.';
          socket.emit('game:error', err);
          cb?.({ ok: false, error: err });
          return;
        }
        if (!isRecord(payload) || !isNonEmptyString(payload.code) || payload.code.toUpperCase() !== meta.roomCode) {
          const err = 'Kode room tidak sesuai dengan sesi Anda.';
          socket.emit('game:error', err);
          cb?.({ ok: false, error: err });
          return;
        }
        const sanitized = sanitizeClientAction(payload.action, meta.playerId);
        if (sanitized.error || !sanitized.action) {
          const err = sanitized.error ?? 'Aksi tidak valid.';
          socket.emit('game:error', err);
          cb?.({ ok: false, error: err });
          return;
        }
        const res = manager.submitAction(meta.roomCode, sanitized.action);
        if (res.error || !res.room || !res.result) {
          socket.emit('game:error', res.error ?? 'Aksi tidak valid.');
          cb?.({ ok: false, error: res.error });
          return;
        }
        if (res.deduplicated) {
          cb?.({ ok: true, deduplicated: true });
          return;
        }
        io.to(res.room.code).emit('game:update', {
          seq: res.seq ?? manager.getStateSeq(res.room.code),
          state: res.result.state,
          events: res.result.events,
          room: res.room,
        });
        cb?.({ ok: true });
      } catch (err) {
        console.error('[game:action] error:', err);
        socket.emit('game:error', 'Terjadi kesalahan saat memproses aksi.');
        cb?.({ ok: false, error: 'Terjadi kesalahan saat memproses aksi.' });
      }
    });

    socket.on('turn:extendTradeTime', (payload: { code?: string }, cb?: (resp: unknown) => void) => {
      try {
        if (!meta.playerId || !meta.roomCode) {
          cb?.({ ok: false, extended: false, error: 'Belum tergabung dalam room.' });
          return;
        }
        if (!isRecord(payload) || !isNonEmptyString(payload.code) || payload.code.toUpperCase() !== meta.roomCode) {
          cb?.({ ok: false, extended: false, error: 'Kode room tidak sesuai.' });
          return;
        }
        const res = manager.extendTradeTime(meta.roomCode, meta.playerId);
        if (res.error || !res.room) {
          cb?.({ ok: false, extended: false, error: res.error });
          return;
        }
        if (res.extended) {
          io.to(res.room.code).emit('room:updated', res.room);
          io.to(res.room.code).emit('turn:tradeTimeExtended', {
            playerId: meta.playerId,
            playerName: res.playerName ?? meta.playerName ?? 'Pemain',
            turnDeadline: res.room.turnDeadline,
          });
        }
        cb?.({ ok: true, extended: res.extended, room: res.room });
      } catch (err) {
        console.error('[turn:extendTradeTime] error:', err);
        cb?.({ ok: false, extended: false, error: 'Gagal menambah waktu trade.' });
      }
    });

    socket.on('chat:send', (payload: { code?: string; text?: string; isEmote?: boolean }) => {
      try {
        if (!meta.playerId || !meta.roomCode) return;
        if (!isRecord(payload) || !isNonEmptyString(payload.code) || !isNonEmptyString(payload.text)) return;
        if (payload.code.trim().toUpperCase() !== meta.roomCode) return;

        // Basic anti-spam rate limit (max 1 chat message per 350ms)
        const now = Date.now();
        if (now - lastChatAt < 350) return;
        lastChatAt = now;

        const msg: ChatMessage = {
          id: `msg_${now}_${Math.floor(Math.random() * 1000)}`,
          senderId: meta.playerId,
          senderName: meta.playerName ?? 'Pemain',
          text: payload.text.trim().slice(0, 140),
          isEmote: Boolean(payload.isEmote),
          timestamp: now,
        };
        io.to(meta.roomCode).emit('chat:message', msg);
      } catch (err) {
        console.error('[chat:send] error:', err);
      }
    });

    socket.on('disconnect', () => {
      try {
        const activeEntry = meta.playerId ? socketRegistry.get(meta.playerId) : undefined;
        const isCurrentSocket = !activeEntry || activeEntry.socket === socket;
        if (meta.playerId && activeEntry?.socket === socket) {
          socketRegistry.delete(meta.playerId);
        }
        if (isCurrentSocket && meta.roomCode && meta.playerId) {
          const room = manager.handleDisconnect(meta.roomCode, meta.playerId);
          if (room) {
            const disconnectedPlayer = room.players.find((p) => p.id === meta.playerId);
            const presence: PlayerPresenceEvent = {
              playerId: meta.playerId,
              playerName: disconnectedPlayer?.name ?? meta.playerName ?? 'Pemain',
              status: 'offline',
              timestamp: Date.now(),
            };
            io.to(room.code).emit('player:presence', presence);
            io.to(room.code).emit('room:updated', room);
            if (room.gameState) {
              io.to(room.code).emit('game:update', {
                seq: manager.getStateSeq(room.code),
                state: room.gameState,
                events: [],
                room,
              });
            }
          }
        }
      } catch (err) {
        console.error('[disconnect] error:', err);
      }
    });
  });
}
