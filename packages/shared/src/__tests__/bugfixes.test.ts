import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSE_RULES,
  JAIL_FINE,
  applyAction,
  canSellHouse,
  createInitialGameState,
} from '../index.js';

function make3PlayerGame(freeParkingPot = true) {
  return createInitialGameState({
    mode: 'classic',
    houseRules: { ...DEFAULT_HOUSE_RULES, freeParkingPot },
    players: [
      { id: 'p1', name: 'Budi', token: 'bajaj', isAI: false },
      { id: 'p2', name: 'Sari', token: 'komodo', isAI: false },
      { id: 'p3', name: 'Andi', token: 'garuda', isAI: false },
    ],
    seed: 12345,
  });
}

describe('Engine bugfix regressions', () => {
  it('PAY_ALL_PLAYERS pays all other players (not Free Parking) after debt resolution', () => {
    const state = make3PlayerGame(true);
    // Position p1 so rolling 7 lands on tile 7 (Kesempatan)
    state.players[0].position = 0;
    state.players[0].cash = 500_000; // Not enough to pay 2 * 500_000 = 1_000_000
    state.kesempatanDeck = ['ks_14', ...state.kesempatanDeck.filter((id) => id !== 'ks_14')];
    const p2Before = state.players[1].cash;
    const p3Before = state.players[2].cash;

    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [3, 4] });
    expect(r1.state.phase).toBe('DEBT_RESOLUTION');
    expect(r1.state.debt?.creditors).toHaveLength(2);
    expect(r1.state.debt?.addToFreeParking).toBe(false);

    // Give p1 enough cash to pay debt
    r1.state.players[0].cash = 1_200_000;
    const r2 = applyAction(r1.state, { type: 'PAY_DEBT', playerId: 'p1' });
    expect(r2.error).toBeUndefined();
    expect(r2.state.phase).toBe('TURN_END');
    expect(r2.state.freeParkingPot).toBe(0);
    expect(r2.state.players[1].cash).toBe(p2Before + 500_000);
    expect(r2.state.players[2].cash).toBe(p3Before + 500_000);
    expect(r2.state.players[0].cash).toBe(200_000);
  });

  it('3rd-turn Jail fine debt executes pendingMoveTotal after PAY_DEBT', () => {
    const state = make3PlayerGame(true);
    state.players[0].position = 10;
    state.players[0].inJail = true;
    state.players[0].jailTurns = 2; // Next non-double is 3rd failed turn
    state.players[0].cash = 100_000; // Less than JAIL_FINE (500_000)

    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 3] });
    expect(r1.state.phase).toBe('DEBT_RESOLUTION');
    expect(r1.state.debt?.pendingMoveTotal).toBe(5);
    expect(r1.state.players[0].position).toBe(10);

    // Raise cash and pay jail fine
    r1.state.players[0].cash = JAIL_FINE + 100_000;
    const r2 = applyAction(r1.state, { type: 'PAY_DEBT', playerId: 'p1' });
    expect(r2.error).toBeUndefined();
    expect(r2.state.players[0].position).toBe(15); // Moved 5 steps from Jail (10 -> 15)
    expect(r2.state.freeParkingPot).toBe(JAIL_FINE);
  });

  it('SELL_HOUSE blocks downgrading a Hotel when Bank lacks enough houses', () => {
    const state = make3PlayerGame();
    state.properties[1].ownerId = 'p1';
    state.properties[3].ownerId = 'p1';
    state.properties[1].houses = 5;
    state.properties[3].houses = 5;
    state.bankHouses = 2; // Classic mode needs 4 houses to break a hotel

    const check = canSellHouse(state, 'p1', 1);
    expect(check.ok).toBe(false);
    const res = applyAction(state, { type: 'SELL_HOUSE', playerId: 'p1', tileIndex: 1 });
    expect(res.error).toBeDefined();
    expect(res.state.properties[1].houses).toBe(5);
    expect(res.state.bankHouses).toBe(2);

    // With 4 bank houses available, selling hotel succeeds cleanly
    state.bankHouses = 4;
    const okRes = applyAction(state, { type: 'SELL_HOUSE', playerId: 'p1', tileIndex: 1 });
    expect(okRes.error).toBeUndefined();
    expect(okRes.state.properties[1].houses).toBe(4);
    expect(okRes.state.bankHouses).toBe(0);
    expect(okRes.state.bankHotels).toBe(state.bankHotels + 1);
  });

  it('USE_JAIL_CARD returns the FREE_JAIL card back to its deck', () => {
    const state = make3PlayerGame();
    // Simulate p1 holding du_5 (removed from danaUmumDeck)
    state.danaUmumDeck = state.danaUmumDeck.filter((id) => id !== 'du_5');
    state.players[0].freeJailCards = 1;
    state.players[0].inJail = true;
    state.players[0].position = 10;

    const res = applyAction(state, { type: 'USE_JAIL_CARD', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].inJail).toBe(false);
    expect(res.state.players[0].freeJailCards).toBe(0);
    expect(res.state.danaUmumDeck).toContain('du_5');
  });

  it('COLLECT_FROM_ALL triggers DEBT_RESOLUTION for broke opponents instead of letting them off free', () => {
    const state = make3PlayerGame();
    // Tile 2 is Dana Umum; du_7 is COLLECT_FROM_ALL 500_000
    state.players[0].position = 0;
    state.players[1].cash = 100_000; // Cannot pay 500_000
    state.players[2].cash = 2_000_000; // Can pay immediately
    state.danaUmumDeck = ['du_7', ...state.danaUmumDeck.filter((id) => id !== 'du_7')];
    const p1Start = state.players[0].cash;

    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 1] });
    expect(r1.state.phase).toBe('DEBT_RESOLUTION');
    expect(r1.state.debt?.debtorId).toBe('p2');
    expect(r1.state.debt?.creditorId).toBe('p1');
    expect(r1.state.debt?.amount).toBe(500_000);
    // p3 already paid immediately
    expect(r1.state.players[2].cash).toBe(1_500_000);
    expect(r1.state.players[0].cash).toBe(p1Start + 500_000);

    // Once p2 raises cash and pays debt, p1 receives the remaining 500_000
    r1.state.players[1].cash = 600_000;
    const r2 = applyAction(r1.state, { type: 'PAY_DEBT', playerId: 'p2' });
    expect(r2.error).toBeUndefined();
    expect(r2.state.players[0].cash).toBe(p1Start + 1_000_000);
    expect(r2.state.players[1].cash).toBe(100_000);
  });

  it('PAY_DEBT after rolling doubles preserves extra roll even if followed by a trade', () => {
    const state = make3PlayerGame(true);
    state.players[0].position = 0;
    state.players[0].cash = 500_000;
    // Tile 4 is Pajak Penghasilan (2_000_000) -> rolling [2, 2] triggers doubles + debt
    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 2] });
    expect(r1.state.phase).toBe('DEBT_RESOLUTION');
    expect(r1.state.debt?.returnPhase).toBe('WAITING_ROLL');

    r1.state.players[0].cash = 2_500_000;
    const r2 = applyAction(r1.state, { type: 'PAY_DEBT', playerId: 'p1' });
    expect(r2.state.phase).toBe('WAITING_ROLL');
    expect(r2.state.hasRolledThisTurn).toBe(false);

    // Propose and reject a trade -> should still be WAITING_ROLL for p1's extra roll
    const r3 = applyAction(r2.state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p1',
      toPlayerId: 'p2',
      offerCash: 100_000,
      offerProperties: [],
      offerJailCards: 0,
      requestCash: 50_000,
      requestProperties: [],
      requestJailCards: 0,
    });
    expect(r3.error).toBeUndefined();
    const r4 = applyAction(r3.state, { type: 'REJECT_TRADE', playerId: 'p2' });
    expect(r4.state.phase).toBe('WAITING_ROLL');
  });

  it('MOVE_RELATIVE negative steps emits backward: true on PLAYER_MOVED', () => {
    const state = make3PlayerGame();
    state.players[0].position = 0;
    state.kesempatanDeck = ['ks_8', ...state.kesempatanDeck.filter((id) => id !== 'ks_8')];
    const res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [3, 4] });
    const backEv = res.events.find((e) => e.type === 'PLAYER_MOVED' && e.from === 7);
    expect(backEv).toBeDefined();
    if (backEv?.type === 'PLAYER_MOVED') {
      expect(backEv.to).toBe(4);
      expect(backEv.backward).toBe(true);
    }
  });
});
