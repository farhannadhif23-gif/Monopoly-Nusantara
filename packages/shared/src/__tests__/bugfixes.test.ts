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

  it('UNMORTGAGE_PROPERTY charges exact 55% integer cost without IEEE-754 +Rp 1 overcharge', () => {
    const state = make3PlayerGame();
    // Tile 11 = Semarang (1_400_000 -> 55% = 770_000), Tile 31 = Ubud (3_000_000 -> 1_650_000), Tile 37 = Menteng (3_500_000 -> 1_925_000)
    state.properties[11].ownerId = 'p1';
    state.properties[11].mortgaged = true;
    state.properties[31].ownerId = 'p1';
    state.properties[31].mortgaged = true;
    state.properties[37].ownerId = 'p1';
    state.properties[37].mortgaged = true;
    state.players[0].cash = 770_000 + 1_650_000 + 1_925_000;

    const r1 = applyAction(state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 11 });
    expect(r1.error).toBeUndefined();
    expect(r1.state.players[0].cash).toBe(1_650_000 + 1_925_000);

    const r2 = applyAction(r1.state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 31 });
    expect(r2.error).toBeUndefined();
    expect(r2.state.players[0].cash).toBe(1_925_000);

    const r3 = applyAction(r2.state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 37 });
    expect(r3.error).toBeUndefined();
    expect(r3.state.players[0].cash).toBe(0);
  });

  it('rejects NaN, non-integer floats, and out-of-bounds inputs without crashing or corrupting cash', () => {
    const state = make3PlayerGame();

    // Out-of-bounds tileIndex on build/sell/mortgage/unmortgage
    expect(applyAction(state, { type: 'BUILD_HOUSE', playerId: 'p1', tileIndex: 999 }).error).toBeDefined();
    expect(applyAction(state, { type: 'SELL_HOUSE', playerId: 'p1', tileIndex: -1 }).error).toBeDefined();
    expect(applyAction(state, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 999 }).error).toBeDefined();
    expect(applyAction(state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: -5 }).error).toBeDefined();

    // Invalid forcedDice
    expect(applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [-1, 7] }).error).toBeDefined();
    expect(applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [Number.NaN, 2] }).error).toBeDefined();
    expect(applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1.5, 2] }).error).toBeDefined();

    // NaN / float trade cash & jail cards
    state.properties[1].ownerId = 'p1';
    const badTradeNaN = applyAction(state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p1',
      toPlayerId: 'p2',
      offerCash: Number.NaN,
      offerProperties: [1],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [],
      requestJailCards: 0,
    });
    expect(badTradeNaN.error).toBeDefined();

    const badTradeFloat = applyAction(state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p1',
      toPlayerId: 'p2',
      offerCash: 100_000.5,
      offerProperties: [],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [],
      requestJailCards: 0,
    });
    expect(badTradeFloat.error).toBeDefined();

    // NaN / float auction bid
    const rolled = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    const declined = applyAction(rolled.state, { type: 'DECLINE_PROPERTY', playerId: 'p1' });
    expect(declined.state.phase).toBe('AUCTION');
    expect(applyAction(declined.state, { type: 'PLACE_BID', playerId: 'p2', amount: Number.NaN }).error).toBeDefined();
    expect(applyAction(declined.state, { type: 'PLACE_BID', playerId: 'p2', amount: 150_000.5 }).error).toBeDefined();
  });

  it('DEBT_RESOLUTION allows demolishing a Hotel down to available bankHouses to avoid bankruptcy deadlock', () => {
    const state = make3PlayerGame();
    state.properties[1].ownerId = 'p1';
    state.properties[3].ownerId = 'p1';
    state.properties[1].houses = 5;
    state.properties[3].houses = 5;
    state.bankHouses = 1; // Classic mode needs 4 houses to break a hotel normally
    state.bankHotels = 10;
    state.players[0].cash = 100_000;
    state.phase = 'DEBT_RESOLUTION';
    state.debt = {
      debtorId: 'p1',
      creditorId: 'p2',
      amount: 1_500_000,
      reason: 'Sewa',
      returnPhase: 'TURN_END',
    };

    const check = canSellHouse(state, 'p1', 1);
    expect(check.ok).toBe(true);

    // AUTO_LIQUIDATE_DEBT should demolish hotels instead of forcing bankruptcy
    const res = applyAction(state, { type: 'AUTO_LIQUIDATE_DEBT', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].bankrupt).toBe(false);
    expect(res.state.phase).toBe('TURN_END');
    expect(res.state.bankHouses).toBeGreaterThanOrEqual(0);
    expect(res.state.bankHotels).toBeGreaterThan(10);
  });

  it('advanceTurn clears lastCard so previous turn card does not reappear next turn', () => {
    const state = make3PlayerGame();
    state.players[0].position = 0;
    state.danaUmumDeck = ['du_1', ...state.danaUmumDeck.filter((id) => id !== 'du_1')];
    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 1] });
    // Land on Dana Umum -> lastCard populated, finish turn
    expect(r1.state.lastCard).not.toBeNull();
    r1.state.phase = 'TURN_END';
    const r2 = applyAction(r1.state, { type: 'END_TURN', playerId: 'p1' });
    expect(r2.error).toBeUndefined();
    expect(r2.state.lastCard).toBeNull();
  });

  it('DECLARE_BANKRUPTCY to another player credits 50% building resale value to creditor', () => {
    const state = make3PlayerGame();
    state.properties[1].ownerId = 'p1';
    state.properties[3].ownerId = 'p1';
    state.properties[1].houses = 2; // houseCost 500_000 -> 2 houses = 500_000 resale
    state.properties[3].houses = 5; // hotel = 5 units -> 1_250_000 resale
    state.players[0].cash = 50_000;
    const p2Before = state.players[1].cash;
    state.phase = 'DEBT_RESOLUTION';
    state.debt = {
      debtorId: 'p1',
      creditorId: 'p2',
      amount: 5_000_000,
      reason: 'Sewa',
      returnPhase: 'TURN_END',
    };

    const res = applyAction(state, { type: 'DECLARE_BANKRUPTCY', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].bankrupt).toBe(true);
    // p2 receives p1's cash (50_000) + 50% resale of 2 houses (500_000) + 50% resale of hotel (1_250_000)
    expect(res.state.players[1].cash).toBe(p2Before + 50_000 + 500_000 + 1_250_000);
    expect(res.state.properties[1].houses).toBe(0);
    expect(res.state.properties[3].houses).toBe(0);
    expect(res.state.properties[1].ownerId).toBe('p2');
  });

  it('does not emit RENT_PAID when player lacks cash and enters DEBT_RESOLUTION', () => {
    const state = make3PlayerGame();
    state.properties[3].ownerId = 'p2';
    state.properties[1].ownerId = 'p2';
    state.properties[3].houses = 5; // rent 4_500_000
    state.players[0].position = 0;
    state.players[0].cash = 100_000;

    const res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(res.state.phase).toBe('DEBT_RESOLUTION');
    expect(res.events.some((e) => e.type === 'RENT_PAID')).toBe(false);
  });

  it('honors explicit now: 0 without falling back to Date.now()', () => {
    const state = make3PlayerGame();
    const rolled = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2], now: 0 });
    const declined = applyAction(rolled.state, { type: 'DECLINE_PROPERTY', playerId: 'p1', now: 0 });
    expect(declined.state.auction?.startedAt).toBe(0);
  });

  it('emits RENT_PAID with detail when rent debt is settled via PAY_DEBT', () => {
    const state = make3PlayerGame();
    state.properties[1].ownerId = 'p2';
    state.properties[3].ownerId = 'p2';
    state.properties[3].houses = 5; // Padang hotel rent = 4_500_000
    state.players[0].position = 0;
    state.players[0].cash = 100_000;

    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2], actionId: 'roll-1' });
    expect(r1.state.phase).toBe('DEBT_RESOLUTION');
    expect(r1.state.debt?.rentTileIndex).toBe(3);
    expect(r1.state.debt?.rentDetail).toBe('Hotel');
    const diceEv = r1.events.find((e) => e.type === 'DICE_ROLLED');
    expect(diceEv && diceEv.type === 'DICE_ROLLED' ? diceEv.rollId : undefined).toBe('roll-1');

    r1.state.players[0].cash = 5_000_000;
    const r2 = applyAction(r1.state, { type: 'PAY_DEBT', playerId: 'p1' });
    expect(r2.error).toBeUndefined();
    const rentEv = r2.events.find((e) => e.type === 'RENT_PAID');
    expect(rentEv).toEqual({
      type: 'RENT_PAID',
      fromPlayerId: 'p1',
      toPlayerId: 'p2',
      tileIndex: 3,
      amount: 4_500_000,
      detail: 'Hotel',
    });
  });

  it('emits RENT_WAIVED for mortgaged property and owner-in-jail house rule', () => {
    const state = make3PlayerGame();
    state.houseRules.noRentInJail = true;
    state.properties[3].ownerId = 'p2';
    state.properties[3].mortgaged = true;
    state.players[0].position = 0;

    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(r1.events).toContainEqual({
      type: 'RENT_WAIVED',
      playerId: 'p1',
      ownerId: 'p2',
      tileIndex: 3,
      reason: 'mortgaged',
    });

    const state2 = make3PlayerGame();
    state2.houseRules.noRentInJail = true;
    state2.properties[3].ownerId = 'p2';
    state2.players[1].inJail = true;
    state2.players[0].position = 0;

    const r2 = applyAction(state2, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(r2.events).toContainEqual({
      type: 'RENT_WAIVED',
      playerId: 'p1',
      ownerId: 'p2',
      tileIndex: 3,
      reason: 'owner_in_jail',
    });
  });
});
