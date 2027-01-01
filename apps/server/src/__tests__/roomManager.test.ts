import { describe, expect, it } from 'vitest';
import {
  AUCTION_INITIAL_MS,
  RECONNECT_GRACE_MS,
  TRADE_TIME_EXTENSION_MS,
  TRADE_TIMEOUT_MS,
  TURN_TIMEOUT_MS,
} from '@monopoli/shared';
import { RoomManager } from '../roomManager.js';
import { sanitizeClientAction } from '../socketHandlers.js';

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

  it('sanitizeClientAction strips forcedDice/now and rejects RESOLVE_AUCTION or forged playerId', () => {
    const rollRes = sanitizeClientAction(
      { type: 'ROLL_DICE', playerId: 'u1', forcedDice: [6, 6], now: 123 },
      'u1',
    );
    expect(rollRes.error).toBeUndefined();
    expect(rollRes.action).toEqual({ type: 'ROLL_DICE', playerId: 'u1' });

    const auctionCheat = sanitizeClientAction({ type: 'RESOLVE_AUCTION', playerId: 'u1' }, 'u1');
    expect(auctionCheat.error).toBeDefined();

    const badPlayer = sanitizeClientAction({ type: 'END_TURN', playerId: 'u2' }, 'u1');
    expect(badPlayer.error).toBeDefined();

    const malformed = sanitizeClientAction(null, 'u1');
    expect(malformed.error).toBeDefined();
  });

  it('enforces sessionToken on reconnect and blocks joinRoomByCode bypass after AI takeover', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi' });
    const token1 = mgr.getSessionToken(room.code, 'u1');
    expect(token1).toBeTruthy();

    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti' });
    const token2 = mgr.getSessionToken(room.code, 'u2');
    expect(token2).toBeTruthy();

    mgr.startMatch(room.code, 'u1', 1_000);
    mgr.handleDisconnect(room.code, 'u2', 2_000);

    // Attacker without valid sessionToken cannot hijack u2's seat
    const hijackReconnect = mgr.handleReconnect(room.code, 'u2', 5_000, 'wrong-token');
    expect(hijackReconnect.error).toBeDefined();
    const hijackJoin = mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Attacker' });
    expect(hijackJoin.error).toBeDefined();

    // Legitimate player with sessionToken reconnects cleanly
    const legit = mgr.handleReconnect(room.code, 'u2', 5_000, token2!);
    expect(legit.error).toBeUndefined();

    // After 60s expiry -> permanent AI takeover; joinRoomByCode cannot bypass it even with token
    mgr.handleDisconnect(room.code, 'u2', 10_000);
    mgr.tickTimers(10_000 + RECONNECT_GRACE_MS + 500);
    const bypass = mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti', sessionToken: token2! });
    expect(bypass.error).toBeDefined();
  });

  it('emits tick update & migrates host on 60s AI takeover, and deletes all-AI rooms', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Host' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Guest' });
    mgr.startMatch(room.code, 'u1', 1_000);

    // Host disconnects -> after 60s, AI takes over, host migrates to u2, AND tick emits update!
    mgr.handleDisconnect(room.code, 'u1', 2_000);
    const ticks = mgr.tickTimers(2_000 + RECONNECT_GRACE_MS + 100);
    expect(ticks.length).toBeGreaterThan(0);
    const updated = mgr.getRoomState(room.code)!;
    expect(updated.players.find((p) => p.id === 'u1')?.isAI).toBe(true);
    expect(updated.players.find((p) => p.id === 'u1')?.isHost).toBe(false);
    expect(updated.players.find((p) => p.id === 'u2')?.isHost).toBe(true);

    // Now u2 also disconnects and expires -> all players are AI -> room gets cleaned up
    mgr.handleDisconnect(room.code, 'u2', 100_000);
    const cleanupTicks = mgr.tickTimers(100_000 + RECONNECT_GRACE_MS + 100);
    expect(cleanupTicks.some((t) => t.code === room.code && t.closed)).toBe(true);
    expect(mgr.getRoomState(room.code)).toBeNull();
  });

  it('cleans up dead disconnected lobbies and prevents Quick Match from joining dead host rooms', () => {
    const mgr = new RoomManager();
    const deadLobby = mgr.enqueueQuickMatch({ id: 'u1', name: 'DeadHost' }, 'classic');
    mgr.handleDisconnect(deadLobby.code, 'u1', 1_000);

    // New Quick Match player should NOT be trapped in a lobby with a disconnected host
    const freshLobby = mgr.enqueueQuickMatch({ id: 'u2', name: 'LivePlayer' }, 'classic');
    expect(freshLobby.code).not.toBe(deadLobby.code);

    // After grace expiry, dead lobby is deleted by tickTimers
    mgr.tickTimers(1_000 + RECONNECT_GRACE_MS + 100);
    expect(mgr.getRoomState(deadLobby.code)).toBeNull();
  });

  it('mid-game leaveRoom preserves room when other human is within 60s grace period and ignores non-members', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'A' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'B' });
    mgr.startMatch(room.code, 'u1', 1_000);

    // Outsider calling leaveRoom does nothing
    const outsider = mgr.leaveRoom(room.code, 'outsider');
    expect(outsider.closed).toBe(false);
    expect(mgr.getRoomState(room.code)).not.toBeNull();

    // u2 briefly disconnects; u1 leaves -> room must survive for u2 to reconnect!
    mgr.handleDisconnect(room.code, 'u2', 2_000);
    const u1Left = mgr.leaveRoom(room.code, 'u1');
    expect(u1Left.closed).toBe(false);
    expect(mgr.getRoomState(room.code)).not.toBeNull();
    expect(u1Left.room?.players.find((p) => p.id === 'u2')?.isHost).toBe(true);
  });

  it('auto-resolves expired auction & trade timers using authoritative server now', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'A' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'B' });
    mgr.startMatch(room.code, 'u1', 10_000);

    // Move u1 onto unowned Medan (1) by rolling forcedDice internally via gameState setup
    const gs = mgr.getRoomState(room.code)!.gameState!;
    gs.phase = 'AWAITING_BUY_DECISION';
    gs.pendingTileIndex = 1;
    gs.hasRolledThisTurn = true;

    // Decline WITHOUT `now` property -> server must still stamp authoritative now=20_000
    const dec = mgr.submitAction(room.code, { type: 'DECLINE_PROPERTY', playerId: 'u1' }, 20_000);
    expect(dec.error).toBeUndefined();
    expect(dec.room?.gameState?.phase).toBe('AUCTION');
    expect(dec.room?.gameState?.auction?.startedAt).toBe(20_000);
    expect(dec.room?.gameState?.auction?.expiresAt).toBe(20_000 + AUCTION_INITIAL_MS);

    // Tick after auction expires -> auto-resolves auction
    mgr.tickTimers(20_000 + AUCTION_INITIAL_MS + 100);
    expect(mgr.getRoomState(room.code)?.gameState?.phase).toBe('TURN_END');

    // Propose trade without `now` -> server stamps now=50_000, tick after TRADE_TIMEOUT_MS rejects
    const prop = mgr.submitAction(
      room.code,
      {
        type: 'PROPOSE_TRADE',
        playerId: 'u1',
        toPlayerId: 'u2',
        offerCash: 100_000,
        offerProperties: [],
        offerJailCards: 0,
        requestCash: 50_000,
        requestProperties: [],
        requestJailCards: 0,
      },
      50_000,
    );
    expect(prop.error).toBeUndefined();
    expect(prop.room?.gameState?.phase).toBe('TRADE_PENDING');
    expect(prop.room?.gameState?.activeTrade?.expiresAt).toBe(50_000 + TRADE_TIMEOUT_MS);

    mgr.tickTimers(50_000 + TRADE_TIMEOUT_MS + 100);
    expect(mgr.getRoomState(room.code)?.gameState?.phase).toBe('TURN_END');
    expect(mgr.getRoomState(room.code)?.gameState?.activeTrade).toBeNull();
  });

  it('assigns unique colors after lobby leave and guards NaN maxPlayers', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'A' }, { maxPlayers: Number.NaN });
    expect(room.maxPlayers).toBe(4);

    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'B' });
    mgr.leaveRoom(room.code, 'u1');
    const joined3 = mgr.joinRoomByCode(room.code, { id: 'u3', name: 'C' });
    const colors = joined3.room!.players.map((p) => p.color);
    expect(new Set(colors).size).toBe(colors.length);

    const cfg = mgr.updateConfig(room.code, 'u2', { maxPlayers: Number.NaN });
    expect(cfg.room?.maxPlayers).toBe(4);
  });

  it('delays AI follow-up action after ROLL_DICE so online clients finish dice and hop animations', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Host' });
    mgr.addAI(room.code, 'u1', 'pintar');
    mgr.startMatch(room.code, 'u1', 10_000);

    // Advance turn to the AI player (index 1)
    const gs = mgr.getRoomState(room.code)!.gameState!;
    gs.currentPlayerIndex = 1;
    gs.phase = 'WAITING_ROLL';

    // AI rolls dice at t=20_000
    const rollTicks = mgr.tickTimers(20_000);
    expect(rollTicks.length).toBeGreaterThan(0);
    const afterRoll = mgr.getRoomState(room.code)!.gameState!;
    expect(afterRoll.hasRolledThisTurn).toBe(true);
    const phaseAfterRoll = afterRoll.phase;

    // 2.5s later (while client diceReveal + hopping is still playing), AI should NOT act yet
    const earlyTicks = mgr.tickTimers(22_500);
    expect(earlyTicks).toHaveLength(0);
    expect(mgr.getRoomState(room.code)!.gameState!.phase).toBe(phaseAfterRoll);

    // 4.3s after roll (animations settled), AI proceeds cleanly
    const followUpTicks = mgr.tickTimers(24_300);
    expect(followUpTicks.length).toBeGreaterThan(0);
  });

  it('deduplicates duplicate ROLL_DICE packets with the same actionId even on doubles (TC-02)', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti' });
    mgr.startMatch(room.code, 'u1', 10_000);

    // sanitizeClientAction preserves actionId while still stripping forcedDice/now
    const sanitized = sanitizeClientAction(
      { type: 'ROLL_DICE', playerId: 'u1', actionId: 'roll-abc-1', forcedDice: [2, 2], now: 999 },
      'u1',
    );
    expect(sanitized.error).toBeUndefined();
    expect(sanitized.action).toEqual({ type: 'ROLL_DICE', playerId: 'u1', actionId: 'roll-abc-1' });

    // Force doubles landing on Pajak Penghasilan (tile 4) so phase stays WAITING_ROLL
    const r1 = mgr.submitAction(
      room.code,
      { type: 'ROLL_DICE', playerId: 'u1', actionId: 'roll-dup-1', forcedDice: [2, 2] },
      11_000,
    );
    expect(r1.error).toBeUndefined();
    expect(r1.deduplicated).toBeUndefined();
    expect(r1.room?.gameState?.phase).toBe('WAITING_ROLL');
    expect(r1.room?.gameState?.players[0].position).toBe(4);

    // Resend exact same actionId -> must be deduplicated without moving avatar a second time
    const r2 = mgr.submitAction(
      room.code,
      { type: 'ROLL_DICE', playerId: 'u1', actionId: 'roll-dup-1', forcedDice: [2, 2] },
      11_200,
    );
    expect(r2.error).toBeUndefined();
    expect(r2.deduplicated).toBe(true);
    expect(r2.result?.events).toHaveLength(0);
    expect(mgr.getRoomState(room.code)?.gameState?.players[0].position).toBe(4);
  });

  it('grants +60s trade extension at most once per turn and resets on next turn (TC-06 & TC-07)', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti' });
    mgr.startMatch(room.code, 'u1', 10_000);

    const initialDeadline = mgr.getRoomState(room.code)!.turnDeadline!;
    expect(initialDeadline).toBe(10_000 + TURN_TIMEOUT_MS);
    expect(mgr.getRoomState(room.code)!.tradeTimeExtended).toBe(false);

    // Non-active player cannot extend
    const denied = mgr.extendTradeTime(room.code, 'u2', 35_000);
    expect(denied.error).toBeDefined();
    expect(denied.extended).toBe(false);

    // 1st Trade click by active player (20s remaining) -> +60s = 80s remaining
    const ext1 = mgr.extendTradeTime(room.code, 'u1', 35_000);
    expect(ext1.error).toBeUndefined();
    expect(ext1.extended).toBe(true);
    expect(ext1.room?.tradeTimeExtended).toBe(true);
    expect(ext1.room?.turnDeadline).toBe(initialDeadline + TRADE_TIME_EXTENSION_MS);

    // 2nd Trade click in the same turn -> no-op, deadline unchanged
    const ext2 = mgr.extendTradeTime(room.code, 'u1', 36_000);
    expect(ext2.error).toBeUndefined();
    expect(ext2.extended).toBe(false);
    expect(ext2.room?.turnDeadline).toBe(initialDeadline + TRADE_TIME_EXTENSION_MS);

    // End u1's turn -> next player (u2) gets fresh tradeTimeExtended = false
    const gs = mgr.getRoomState(room.code)!.gameState!;
    gs.phase = 'TURN_END';
    const ended = mgr.submitAction(room.code, { type: 'END_TURN', playerId: 'u1' }, 40_000);
    expect(ended.error).toBeUndefined();
    expect(ended.room?.tradeTimeExtended).toBe(false);

    // u2 can now use their own +60s extension
    const extU2 = mgr.extendTradeTime(room.code, 'u2', 41_000);
    expect(extU2.extended).toBe(true);
    expect(extU2.room?.tradeTimeExtended).toBe(true);
  });

  it('tracks offline/reconnect presence, bumps stateSeq, logs activity, and lets offline turn timer run (PRD v1.2 TC-03/04/05)', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Pemain 1' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Pemain 2' });
    const token2 = mgr.getSessionToken(room.code, 'u2')!;
    mgr.startMatch(room.code, 'u1', 10_000);

    const seqBeforeDisc = mgr.getStateSeq(room.code);

    // TC-03: u2 disconnects -> connected=false, stateSeq increments, game log recorded
    const discRoom = mgr.handleDisconnect(room.code, 'u2', 12_000);
    expect(discRoom).not.toBeNull();
    expect(discRoom?.players.find((p) => p.id === 'u2')?.connected).toBe(false);
    expect(discRoom?.gameState?.players.find((p) => p.id === 'u2')?.connected).toBe(false);
    expect(mgr.getStateSeq(room.code)).toBeGreaterThan(seqBeforeDisc);
    expect(discRoom?.gameState?.logs.some((l) => l.includes('Pemain 2 sedang offline'))).toBe(true);

    // Duplicate disconnect while already offline is ignored (returns null)
    expect(mgr.handleDisconnect(room.code, 'u2', 12_500)).toBeNull();

    // TC-05: Advance turn to offline Pemain 2 -> AI must NOT immediately hijack before turn timer expires
    const gs = mgr.getRoomState(room.code)!.gameState!;
    gs.phase = 'TURN_END';
    mgr.submitAction(room.code, { type: 'END_TURN', playerId: 'u1' }, 15_000);
    expect(mgr.getRoomState(room.code)!.gameState!.currentPlayerIndex).toBe(1);

    // 5s into Pemain 2's turn -> still WAITING_ROLL while waiting for Pemain 2 to come back online
    const midTicks = mgr.tickTimers(20_000);
    expect(midTicks).toHaveLength(0);
    expect(mgr.getRoomState(room.code)!.gameState!.phase).toBe('WAITING_ROLL');
    expect(mgr.getRoomState(room.code)!.gameState!.hasRolledThisTurn).toBe(false);

    // TC-04: Pemain 2 reconnects within grace period -> connected=true, reconnected=true, seq increments, log recorded
    const seqBeforeReconn = mgr.getStateSeq(room.code);
    const reconn = mgr.handleReconnect(room.code, 'u2', 25_000, token2);
    expect(reconn.error).toBeUndefined();
    expect(reconn.reconnected).toBe(true);
    expect(reconn.room?.players.find((p) => p.id === 'u2')?.connected).toBe(true);
    expect(reconn.room?.gameState?.players.find((p) => p.id === 'u2')?.connected).toBe(true);
    expect(mgr.getStateSeq(room.code)).toBeGreaterThan(seqBeforeReconn);
    expect(reconn.room?.gameState?.logs.some((l) => l.includes('Pemain 2 kembali online'))).toBe(true);

    // Disconnect again and let turn timer expire -> server auto-advances on timeout
    mgr.handleDisconnect(room.code, 'u2', 26_000);
    const timeoutTicks = mgr.tickTimers(15_000 + TURN_TIMEOUT_MS + 100);
    expect(timeoutTicks.length).toBeGreaterThan(0);
    expect(mgr.getRoomState(room.code)!.gameState!.hasRolledThisTurn).toBe(true);
  });

  it('sanitizes Phase 3 client actions (CHOOSE_CARD, GARUDA_REROLL, FAST_TRAVEL_TRANSPORT) and rejects server-only actions', () => {
    // CHOOSE_CARD valid & invalid
    const chooseOk = sanitizeClientAction({ type: 'CHOOSE_CARD', playerId: 'u1', cardId: ' du_1 ' }, 'u1');
    expect(chooseOk.error).toBeUndefined();
    expect(chooseOk.action).toEqual({ type: 'CHOOSE_CARD', playerId: 'u1', cardId: 'du_1' });

    const chooseBad = sanitizeClientAction({ type: 'CHOOSE_CARD', playerId: 'u1', cardId: '   ' }, 'u1');
    expect(chooseBad.error).toBeDefined();

    // GARUDA_REROLL strips forcedDice & now
    const garudaOk = sanitizeClientAction(
      { type: 'GARUDA_REROLL', playerId: 'u1', forcedDice: [6, 6], now: 999999 },
      'u1',
    );
    expect(garudaOk.error).toBeUndefined();
    expect(garudaOk.action).toEqual({ type: 'GARUDA_REROLL', playerId: 'u1' });

    // FAST_TRAVEL_TRANSPORT valid & invalid
    const travelOk = sanitizeClientAction({ type: 'FAST_TRAVEL_TRANSPORT', playerId: 'u1', targetTileIndex: 15 }, 'u1');
    expect(travelOk.error).toBeUndefined();
    expect(travelOk.action).toEqual({ type: 'FAST_TRAVEL_TRANSPORT', playerId: 'u1', targetTileIndex: 15 });

    const travelBad = sanitizeClientAction({ type: 'FAST_TRAVEL_TRANSPORT', playerId: 'u1', targetTileIndex: 99 }, 'u1');
    expect(travelBad.error).toBeDefined();

    // Server-only / offline-only actions must be rejected from untrusted clients
    expect(sanitizeClientAction({ type: 'FINISH_BY_NET_WORTH', playerId: 'u1' }, 'u1').error).toBeDefined();
    expect(
      sanitizeClientAction({ type: 'AWARD_BONUS_CASH', playerId: 'u1', amount: 5_000_000, reason: 'hack' }, 'u1').error,
    ).toBeDefined();
  });

  it('auto-resolves CHOOSE_CARD (Angklung skill) on turn timeout without soft-locking', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom(
      { id: 'u1', name: 'Budi', token: 'angklung' },
      { mode: 'classic', houseRules: { tokenSkills: true } },
    );
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti', token: 'bajaj' });
    const started = mgr.startMatch(room.code, 'u1', 10_000);
    expect(started.error).toBeUndefined();

    // Force Angklung player to land on tile 2 (Dana Umum) -> enters CHOOSE_CARD phase
    const rollRes = mgr.submitAction(room.code, { type: 'ROLL_DICE', playerId: 'u1', forcedDice: [1, 1] }, 11_000);
    expect(rollRes.error).toBeUndefined();
    const gsAfterRoll = mgr.getRoomState(room.code)!.gameState!;
    expect(gsAfterRoll.phase).toBe('CHOOSE_CARD');
    expect(gsAfterRoll.pendingCardChoices).toHaveLength(2);

    // Let turn timer expire -> server auto-picks first card and exits CHOOSE_CARD
    const ticks = mgr.tickTimers(11_000 + TURN_TIMEOUT_MS + 100);
    expect(ticks.length).toBeGreaterThan(0);
    const gsAfterTimeout = mgr.getRoomState(room.code)!.gameState!;
    expect(gsAfterTimeout.phase).not.toBe('CHOOSE_CARD');
    expect(gsAfterTimeout.pendingCardChoices).toBeFalsy();
  });

  it('finishes express_party room automatically when partyDeadline expires', () => {
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Budi', token: 'bajaj' }, { mode: 'express_party' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Siti', token: 'komodo' });
    const startNow = 100_000;
    const started = mgr.startMatch(room.code, 'u1', startNow);
    expect(started.error).toBeUndefined();

    const gs = mgr.getRoomState(room.code)!.gameState!;
    expect(gs.mode).toBe('express_party');
    expect(gs.partyDeadline).toBeGreaterThan(startNow);

    const lateRoll = mgr.submitAction(room.code, { type: 'ROLL_DICE', playerId: 'u1' }, gs.partyDeadline!);
    expect(lateRoll.error).toBeDefined();
    expect(gs.lastDice).toBeNull();

    // Tick past partyDeadline -> server triggers FINISH_BY_NET_WORTH
    const ticks = mgr.tickTimers(gs.partyDeadline! + 500);
    expect(ticks.length).toBeGreaterThan(0);
    const finalRoom = mgr.getRoomState(room.code)!;
    expect(finalRoom.status).toBe('finished');
    expect(finalRoom.gameState!.phase).toBe('GAME_OVER');
    expect(finalRoom.gameState!.rankings.length).toBe(2);
  });

  it('sanitizes Mode Oligarki client actions and auto-resolves AWAITING_TAKEOVER on timeout', () => {
    // Reject server-only RESOLVE_TAKEOVER from client
    expect(sanitizeClientAction({ type: 'RESOLVE_TAKEOVER', playerId: 'u1' }, 'u1').error).toBeDefined();

    // Whitelist valid Oligarki actions
    const trickOk = sanitizeClientAction(
      { type: 'USE_DIRTY_TRICK', playerId: 'u1', trickId: 'kriminalisasi', targetPlayerId: 'u2' },
      'u1',
    );
    expect(trickOk.error).toBeUndefined();
    expect(trickOk.action).toMatchObject({ type: 'USE_DIRTY_TRICK', trickId: 'kriminalisasi', targetPlayerId: 'u2' });

    const betOk = sanitizeClientAction({ type: 'PLACE_SIDE_BET', playerId: 'u2', betType: 'jail' }, 'u2');
    expect(betOk.error).toBeUndefined();

    // Auto-resolve AWAITING_TAKEOVER timeout on server
    const mgr = new RoomManager();
    const room = mgr.createPrivateRoom({ id: 'u1', name: 'Menteri 1', token: 'bajaj' }, { mode: 'oligarki' });
    mgr.joinRoomByCode(room.code, { id: 'u2', name: 'Menteri 2', token: 'komodo' });
    mgr.startMatch(room.code, 'u1', 10_000);

    const gs = mgr.getRoomState(room.code)!.gameState!;
    gs.properties[1].ownerId = 'u2';
    gs.properties[1].houses = 0;
    gs.players[0].position = 39;

    mgr.submitAction(room.code, { type: 'ROLL_DICE', playerId: 'u1', forcedDice: [1, 1] }, 11_000);
    const init = mgr.submitAction(room.code, { type: 'INITIATE_TAKEOVER', playerId: 'u1', tileIndex: 1 }, 12_000);
    expect(init.error).toBeUndefined();
    expect(mgr.getRoomState(room.code)!.gameState!.phase).toBe('AWAITING_TAKEOVER');

    // Expire takeover timer -> attacker u1 wins the property automatically
    const expiresAt = mgr.getRoomState(room.code)!.gameState!.pendingTakeover!.expiresAt;
    const ticks = mgr.tickTimers(expiresAt + 100);
    expect(ticks.length).toBeGreaterThan(0);
    expect(mgr.getRoomState(room.code)!.gameState!.properties[1].ownerId).toBe('u1');
    expect(mgr.getRoomState(room.code)!.gameState!.phase).not.toBe('AWAITING_TAKEOVER');
  });
});

it('keeps the absolute roll deadline across multiple side bets', () => {
  const mgr = new RoomManager();
  const room = mgr.createPrivateRoom({ id: 'u1', name: 'A', token: 'bajaj' }, { mode: 'oligarki' });
  mgr.joinRoomByCode(room.code, { id: 'u2', name: 'B', token: 'komodo' });
  mgr.joinRoomByCode(room.code, { id: 'u3', name: 'C', token: 'garuda' });
  mgr.startMatch(room.code, 'u1', 10_000);
  for (const playerId of ['u2', 'u3']) {
    const result = mgr.submitAction(room.code, { type: 'PLACE_SIDE_BET', playerId, betType: 'jail' }, 54_000);
    expect(result.error).toBeUndefined();
    expect(room.turnDeadline).toBe(55_000);
  }
  const ticks = [...mgr.tickTimers(55_000), ...mgr.tickTimers(55_001)];
  expect(ticks.flatMap(t => t.events).filter(e => e.type === 'DICE_ROLLED')).toHaveLength(1);
});
