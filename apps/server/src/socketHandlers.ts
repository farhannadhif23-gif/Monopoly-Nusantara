import type { Server, Socket } from 'socket.io';
import type { AIDifficulty, ChatMessage, GameAction, GameMode, HouseRules, TokenId } from '@monopoli/shared';
import type { RoomManager } from './roomManager.js';

interface SocketMeta {
  playerId?: string;
  playerName?: string;
  roomCode?: string;
}

export function registerSocketHandlers(io: Server, manager: RoomManager): void {
  io.on('connection', (socket: Socket) => {
    const meta: SocketMeta = {};

    socket.on(
      'room:create',
      (
        payload: {
          playerId: string;
          name: string;
          token?: TokenId;
          mode?: GameMode;
          houseRules?: Partial<HouseRules>;
          maxPlayers?: number;
        },
        cb?: (resp: unknown) => void,
      ) => {
        const room = manager.createPrivateRoom(
          { id: payload.playerId, name: payload.name, token: payload.token },
          { mode: payload.mode, houseRules: payload.houseRules, maxPlayers: payload.maxPlayers },
        );
        meta.playerId = payload.playerId;
        meta.playerName = payload.name;
        meta.roomCode = room.code;
        socket.join(room.code);
        io.to(room.code).emit('room:updated', room);
        cb?.({ ok: true, room });
      },
    );

    socket.on(
      'room:join',
      (
        payload: { code: string; playerId: string; name: string; token?: TokenId },
        cb?: (resp: unknown) => void,
      ) => {
        const res = manager.joinRoomByCode(payload.code, {
          id: payload.playerId,
          name: payload.name,
          token: payload.token,
        });
        if (res.error || !res.room) {
          cb?.({ ok: false, error: res.error });
          return;
        }
        meta.playerId = payload.playerId;
        meta.playerName = payload.name;
        meta.roomCode = res.room.code;
        socket.join(res.room.code);
        io.to(res.room.code).emit('room:updated', res.room);
        cb?.({ ok: true, room: res.room });
      },
    );

    socket.on(
      'room:quickmatch',
      (
        payload: { playerId: string; name: string; token?: TokenId; mode: GameMode },
        cb?: (resp: unknown) => void,
      ) => {
        const room = manager.enqueueQuickMatch(
          { id: payload.playerId, name: payload.name, token: payload.token },
          payload.mode,
        );
        meta.playerId = payload.playerId;
        meta.playerName = payload.name;
        meta.roomCode = room.code;
        socket.join(room.code);
        io.to(room.code).emit('room:updated', room);
        cb?.({ ok: true, room });
      },
    );

    socket.on(
      'room:updateConfig',
      (
        payload: { code: string; mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number },
        cb?: (resp: unknown) => void,
      ) => {
        if (!meta.playerId) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
        const res = manager.updateConfig(payload.code, meta.playerId, payload);
        if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
        io.to(res.room.code).emit('room:updated', res.room);
        cb?.({ ok: true, room: res.room });
      },
    );

    socket.on(
      'room:addAI',
      (payload: { code: string; difficulty?: AIDifficulty }, cb?: (resp: unknown) => void) => {
        if (!meta.playerId) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
        const res = manager.addAI(payload.code, meta.playerId, payload.difficulty);
        if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
        io.to(res.room.code).emit('room:updated', res.room);
        cb?.({ ok: true, room: res.room });
      },
    );

    socket.on(
      'room:removePlayer',
      (payload: { code: string; targetId: string }, cb?: (resp: unknown) => void) => {
        if (!meta.playerId) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
        const res = manager.removePlayer(payload.code, meta.playerId, payload.targetId);
        if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
        io.to(res.room.code).emit('room:updated', res.room);
        cb?.({ ok: true, room: res.room });
      },
    );

    socket.on('room:start', (payload: { code: string }, cb?: (resp: unknown) => void) => {
      if (!meta.playerId) return cb?.({ ok: false, error: 'Belum terautentikasi.' });
      const res = manager.startMatch(payload.code, meta.playerId);
      if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
      io.to(res.room.code).emit('room:updated', res.room);
      if (res.room.gameState) {
        io.to(res.room.code).emit('game:state', res.room.gameState);
      }
      cb?.({ ok: true, room: res.room });
    });

    socket.on('room:reconnect', (payload: { code: string; playerId: string }, cb?: (resp: unknown) => void) => {
      const res = manager.handleReconnect(payload.code, payload.playerId);
      if (res.error || !res.room) return cb?.({ ok: false, error: res.error });
      meta.playerId = payload.playerId;
      meta.roomCode = res.room.code;
      socket.join(res.room.code);
      io.to(res.room.code).emit('room:updated', res.room);
      if (res.room.gameState) socket.emit('game:state', res.room.gameState);
      cb?.({ ok: true, room: res.room });
    });

    socket.on('room:leave', (payload: { code: string }) => {
      if (!meta.playerId) return;
      const res = manager.leaveRoom(payload.code, meta.playerId);
      socket.leave(payload.code.toUpperCase());
      meta.roomCode = undefined;
      if (res.closed) {
        io.to(payload.code.toUpperCase()).emit('room:closed');
      } else if (res.room) {
        io.to(res.room.code).emit('room:updated', res.room);
      }
    });

    socket.on('game:action', (payload: { code: string; action: GameAction }, cb?: (resp: unknown) => void) => {
      if (!meta.playerId || !meta.roomCode) {
        const err = 'Belum tergabung dalam room.';
        socket.emit('game:error', err);
        cb?.({ ok: false, error: err });
        return;
      }
      if (!payload?.code || payload.code.toUpperCase() !== meta.roomCode) {
        const err = 'Kode room tidak sesuai dengan sesi Anda.';
        socket.emit('game:error', err);
        cb?.({ ok: false, error: err });
        return;
      }
      if (!payload?.action || !('playerId' in payload.action) || payload.action.playerId !== meta.playerId) {
        const err = 'Tidak berhak mengirim aksi atas nama pemain lain.';
        socket.emit('game:error', err);
        cb?.({ ok: false, error: err });
        return;
      }
      const res = manager.submitAction(meta.roomCode, payload.action);
      if (res.error || !res.room || !res.result) {
        socket.emit('game:error', res.error ?? 'Aksi tidak valid.');
        cb?.({ ok: false, error: res.error });
        return;
      }
      io.to(res.room.code).emit('game:events', res.result.events);
      io.to(res.room.code).emit('game:state', res.result.state);
      io.to(res.room.code).emit('room:updated', res.room);
      cb?.({ ok: true });
    });

    socket.on('chat:send', (payload: { code: string; text: string; isEmote?: boolean }) => {
      if (!meta.playerId || !payload.text.trim()) return;
      const msg: ChatMessage = {
        id: `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        senderId: meta.playerId,
        senderName: meta.playerName ?? 'Pemain',
        text: payload.text.trim().slice(0, 140),
        isEmote: payload.isEmote,
        timestamp: Date.now(),
      };
      io.to(payload.code.toUpperCase()).emit('chat:message', msg);
    });

    socket.on('disconnect', () => {
      if (meta.roomCode && meta.playerId) {
        const room = manager.handleDisconnect(meta.roomCode, meta.playerId);
        if (room) {
          io.to(room.code).emit('room:updated', room);
        }
      }
    });
  });
}
