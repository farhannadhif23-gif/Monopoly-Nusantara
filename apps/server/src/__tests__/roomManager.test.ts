import { describe, expect, it } from 'vitest';
import { RECONNECT_GRACE_MS, TURN_TIMEOUT_MS } from '@monopoli/shared';
import { RoomManager } from '../roomManager.js';

describe('Authoritative Multiplayer RoomManager', () => {
  it('creates private room, joins players, and migrates host when host leaves', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi', token: 'bajaj' });
    expect(room.code).toHaveLength(6);
    expect(room.players[0].isHost).toBe(true);

    const joined = mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti', token: 'komodo' });
    expect(joined.error).toBeUndefined();
    expect(joined.room?.players).toHaveLength(2);

    const left = mgr.leaveRoom(room.code, 'u1');
    expect(left.closed).toBe(false);
    expect(left.room?.players).toHaveLength(1);
    expect(left.room?.players[0].id).toBe('u2');
    expect(left.room?.players[0].isHost).toBe(true);
  });

  it('separates Quick Match queues by mode (classic vs quick)', () => {
    const mgr = new RoomManager();
    const rClassic = mgr.enqueueQuickMatch({ id: 'u1', name: 'A' }, 'classic');
    const rQuick = mgr.enqueueQuickMatch({ id: 'u2', name: 'B' }, 'quick');
    expect(rClassic.code).not.toBe(rQuick.code);

    const rClassic2 = mgr.enqueueQuickMatch({ id: 'u3', name: 'C' }, 'classic');
    expect(rClassic2.code).toBe(rClassic.code);
    expect(rClassic2.players).toHaveLength(2);
  });

  it('rejects out-of-turn actions and auto-resolves expired turn & auction timers', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti' });
    const started = mgr.startMatch(room.code, 'u1', 10_000);
    expect(started.room?.status).toBe('playing');

    // Out-of-turn roll rejected
    const bad = mgr.submitAction(room.code, { type: 'ROLL_DICE', playerId: 'u2' }, 11_000);
    expect(bad.error).toBeDefined();

    // Turn timer expires at 10_000 + TURN_TIMEOUT_MS -> auto-rolls for u1
    const ticks = mgr.tickTimers(10_000 + TURN_TIMEOUT_MS + 100);
    expect(ticks.length).toBeGreaterThan(0);
    expect(mgr.getRoomState(room.code)?.gameState?.hasRolledThisTurn).toBe(true);
  });

  it('handles 60s reconnect grace period and permanent AI takeover after expiry', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti' });
    mgr.startMatch(room.code, 'u1', 1_000);

    // Disconnect u2 at t=2000, reconnect within 60s -> succeeds
    mgr.handleDisconnect(room.code, 'u2', 2_000);
    const ok = mgr.handleReconnect(room.code, 'u2', 30_000);
    expect(ok.error).toBeUndefined();
    expect(ok.room?.players.find((p) => p.id === 'u2')?.connected).toBe(true);

    // Disconnect u2 again and let >60s pass -> AI permanently takes over
    mgr.handleDisconnect(room.code, 'u2', 40_000);
    mgr.tickTimers(40_000 + RECONNECT_GRACE_MS + 500);
    const after = mgr.getRoomState(room.code)!;
    expect(after.players.find((p) => p.id === 'u2')?.isAI).toBe(true);

    const lateReconnect = mgr.handleReconnect(room.code, 'u2', 40_000 + RECONNECT_GRACE_MS + 1000);
    expect(lateReconnect.error).toBeDefined();
  });
});
