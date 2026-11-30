import { describe, expect, it } from 'vitest';
import {
  COLOR_GROUP_TILES,
  DEFAULT_HOUSE_RULES,
  JAIL_FINE,
  MAX_BANK_HOTELS,
  MAX_BANK_HOUSES,
  PASS_START_BONUS,
  STARTING_CASH,
  applyAction,
  calculateNetWorth,
  canBuildHouse,
  createInitialGameState,
  getEffectiveRent,
  type CreateGameConfig,
  type GameState,
} from '../index.js';

function makeConfig(overrides: Partial<CreateGameConfig> = {}): CreateGameConfig {
  return {
    id: 'test-game',
    mode: 'classic',
    houseRules: { ...DEFAULT_HOUSE_RULES },
    seed: 12345,
    players: [
      { id: 'p1', name: 'Budi', token: 'bajaj', isAI: false },
      { id: 'p2', name: 'Siti', token: 'komodo', isAI: false },
      { id: 'p3', name: 'Andi', token: 'pinisi', isAI: false },
    ],
    ...overrides,
  };
}

describe('Deterministic Monopoly Rules Engine', () => {
  it('initializes classic mode with Rp 15 jt cash and shuffled decks', () => {
    const state = createInitialGameState(makeConfig());
    expect(state.players).toHaveLength(3);
    expect(state.players.every((p) => p.cash === STARTING_CASH)).toBe(true);
    expect(state.bankHouses).toBe(MAX_BANK_HOUSES);
    expect(state.bankHotels).toBe(MAX_BANK_HOTELS);
    expect(state.danaUmumDeck).toHaveLength(16);
    expect(state.kesempatanDeck).toHaveLength(16);
    expect(state.phase).toBe('WAITING_ROLL');
  });

  it('Quick Mode deals 3 free properties per player with zero turn-0 monopolies', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const state = createInitialGameState(makeConfig({ mode: 'quick', seed }));
      for (const p of state.players) {
        expect(p.cash).toBe(STARTING_CASH);
        const owned = Object.values(state.properties).filter((pr) => pr.ownerId === p.id);
        expect(owned).toHaveLength(3);
        for (const groupTiles of Object.values(COLOR_GROUP_TILES)) {
          const ownsAll = groupTiles.every((idx) => state.properties[idx]?.ownerId === p.id);
          expect(ownsAll).toBe(false);
        }
      }
    }
  });

  it('handles passing MULAI (+2jt), exact MULAI doubleStartBonus (+4jt), and Free Parking pot', () => {
    let state = createInitialGameState(
      makeConfig({
        houseRules: { ...DEFAULT_HOUSE_RULES, doubleStartBonus: true, freeParkingPot: true },
      }),
    );

    // Move p1 to tile 4 (Pajak Penghasilan: Rp 2jt) -> goes into Free Parking pot
    let res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 3] });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].position).toBe(4);
    expect(res.state.players[0].cash).toBe(STARTING_CASH - 2_000_000);
    expect(res.state.freeParkingPot).toBe(2_000_000);

    // Put p1 at tile 16 and roll 4 -> lands on Parkir Bebas (20) and collects pot
    state = { ...res.state, phase: 'WAITING_ROLL', hasRolledThisTurn: false, players: res.state.players.map((p, i) => (i === 0 ? { ...p, position: 16 } : p)) };
    res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 3] });
    expect(res.state.players[0].position).toBe(20);
    expect(res.state.freeParkingPot).toBe(0);
    expect(res.state.players[0].cash).toBe(STARTING_CASH);

    // Put p1 at tile 36 and roll 4 -> lands exactly on MULAI (0) with doubleStartBonus (+4jt)
    state = { ...res.state, phase: 'WAITING_ROLL', hasRolledThisTurn: false, players: res.state.players.map((p, i) => (i === 0 ? { ...p, position: 36 } : p)) };
    res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 3] });
    expect(res.state.players[0].position).toBe(0);
    expect(res.state.players[0].cash).toBe(STARTING_CASH + PASS_START_BONUS * 2);
  });

  it('enforces 3 consecutive doubles -> Jail, and exiting Jail on doubles gives no extra roll', () => {
    let state = createInitialGameState(makeConfig());
    // Double 1: tile 6 (Cirebon) -> buy
    let res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [3, 3] });
    expect(res.state.phase).toBe('AWAITING_BUY_DECISION');
    res = applyAction(res.state, { type: 'BUY_PROPERTY', playerId: 'p1' });
    expect(res.state.phase).toBe('WAITING_ROLL'); // extra roll pending!

    // Double 2: tile 10 (Cuma Lewat)
    res = applyAction(res.state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 2] });
    expect(res.state.phase).toBe('WAITING_ROLL');

    // Double 3: immediately to Jail without moving or collecting MULAI
    const cashBefore = res.state.players[0].cash;
    res = applyAction(res.state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [4, 4] });
    expect(res.state.players[0].inJail).toBe(true);
    expect(res.state.players[0].position).toBe(10);
    expect(res.state.players[0].cash).toBe(cashBefore);
    expect(res.state.phase).toBe('TURN_END');

    // End turn until p1 again, then roll doubles to exit jail -> NO extra roll
    res = applyAction(res.state, { type: 'END_TURN', playerId: 'p1' });
    state = { ...res.state, currentPlayerIndex: 0, phase: 'WAITING_ROLL', hasRolledThisTurn: false };
    res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 2] });
    expect(res.state.players[0].inJail).toBe(false);
    expect(res.state.players[0].position).toBe(14); // Yogyakarta
    res = applyAction(res.state, { type: 'BUY_PROPERTY', playerId: 'p1' });
    expect(res.state.phase).toBe('TURN_END'); // No extra roll!
  });

  it('forces Rp 500rb jail fine on 3rd failed roll in Jail', () => {
    let state = createInitialGameState(makeConfig());
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, position: 10, inJail: true, jailTurns: 2 } : p)),
    };
    const res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 3] });
    expect(res.state.players[0].inJail).toBe(false);
    expect(res.state.players[0].cash).toBe(STARTING_CASH - JAIL_FINE);
    expect(res.state.players[0].position).toBe(14);
  });

  it('runs open-clock Auction allowing decliner to bid, enforcing +100rb increment', () => {
    let state = createInitialGameState(makeConfig());
    // p1 lands on Padang (3) and declines -> Auction starts
    let res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(res.state.players[0].position).toBe(3);
    res = applyAction(res.state, { type: 'DECLINE_PROPERTY', playerId: 'p1', now: 1000 });
    expect(res.state.phase).toBe('AUCTION');
    expect(res.state.auction?.tileIndex).toBe(3);

    // Decliner p1 bids 100_000 (allowed!)
    res = applyAction(res.state, { type: 'PLACE_BID', playerId: 'p1', amount: 100_000, now: 2000 });
    expect(res.error).toBeUndefined();
    expect(res.state.auction?.highestBidderId).toBe('p1');

    // p2 tries low bid 150_000 (< 200_000) -> rejected
    const badBid = applyAction(res.state, { type: 'PLACE_BID', playerId: 'p2', amount: 150_000, now: 3000 });
    expect(badBid.error).toBeDefined();

    // p2 bids 300_000, p1 and p3 pass -> p2 wins automatically
    res = applyAction(res.state, { type: 'PLACE_BID', playerId: 'p2', amount: 300_000, now: 3000 });
    res = applyAction(res.state, { type: 'PASS_AUCTION', playerId: 'p1' });
    res = applyAction(res.state, { type: 'PASS_AUCTION', playerId: 'p3' });
    expect(res.state.phase).toBe('TURN_END');
    expect(res.state.properties[3].ownerId).toBe('p2');
    expect(res.state.players[1].cash).toBe(STARTING_CASH - 300_000);
  });

  it('enforces even-building, bank house/hotel stock limits, and mortgage/unmortgage', () => {
    let state = createInitialGameState(makeConfig());
    // Give p1 brown monopoly (1: Medan, 3: Padang)
    state = {
      ...state,
      properties: {
        ...state.properties,
        1: { tileIndex: 1, ownerId: 'p1', houses: 0, mortgaged: false },
        3: { tileIndex: 3, ownerId: 'p1', houses: 0, mortgaged: false },
      },
    };

    // Rent on unbuilt monopoly is 2x base (Medan base 20_000 -> 40_000)
    expect(getEffectiveRent(state, 1, 7)).toBe(40_000);

    // Build 1st house on Medan -> ok
    let res = applyAction(state, { type: 'BUILD_HOUSE', playerId: 'p1', tileIndex: 1 });
    expect(res.error).toBeUndefined();
    expect(res.state.properties[1].houses).toBe(1);
    expect(res.state.bankHouses).toBe(MAX_BANK_HOUSES - 1);

    // Try building 2nd house on Medan while Padang has 0 -> rejected (even-building)
    const uneven = applyAction(res.state, { type: 'BUILD_HOUSE', playerId: 'p1', tileIndex: 1 });
    expect(uneven.error).toBeDefined();
    expect(canBuildHouse(res.state, 'p1', 1).ok).toBe(false);

    // Exhaust bank houses -> rejected
    const emptyBank: GameState = { ...res.state, bankHouses: 0 };
    const noStock = applyAction(emptyBank, { type: 'BUILD_HOUSE', playerId: 'p1', tileIndex: 3 });
    expect(noStock.error).toBeDefined();

    // Sell house on Medan -> back to 0, then mortgage Medan (+300rb) and unmortgage (-330rb)
    res = applyAction(res.state, { type: 'SELL_HOUSE', playerId: 'p1', tileIndex: 1 });
    expect(res.state.properties[1].houses).toBe(0);
    const cashPreMortgage = res.state.players[0].cash;
    res = applyAction(res.state, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 1 });
    expect(res.state.properties[1].mortgaged).toBe(true);
    expect(res.state.players[0].cash).toBe(cashPreMortgage + 300_000);
    res = applyAction(res.state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 1 });
    expect(res.state.properties[1].mortgaged).toBe(false);
    expect(res.state.players[0].cash).toBe(cashPreMortgage - 30_000);
  });

  it('supports Trade proposal, 1x counter-offer, acceptance, and active-turn restriction', () => {
    let state = createInitialGameState(makeConfig());
    state = {
      ...state,
      properties: {
        ...state.properties,
        1: { tileIndex: 1, ownerId: 'p1', houses: 0, mortgaged: false },
        3: { tileIndex: 3, ownerId: 'p2', houses: 0, mortgaged: false },
      },
    };

    // Out-of-turn player p2 cannot propose trade
    const outOfTurn = applyAction(state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p2',
      toPlayerId: 'p1',
      offerCash: 0,
      offerProperties: [3],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [1],
      requestJailCards: 0,
    });
    expect(outOfTurn.error).toBeDefined();

    // p1 proposes trade to p2
    let res = applyAction(state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p1',
      toPlayerId: 'p2',
      offerCash: 500_000,
      offerProperties: [],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [3],
      requestJailCards: 0,
      now: 1000,
    });
    expect(res.state.phase).toBe('TRADE_PENDING');

    // p2 counters once (asking 700_000)
    res = applyAction(res.state, {
      type: 'COUNTER_TRADE',
      playerId: 'p2',
      offerCash: 0,
      offerProperties: [3],
      offerJailCards: 0,
      requestCash: 700_000,
      requestProperties: [],
      requestJailCards: 0,
      now: 2000,
    });
    expect(res.error).toBeUndefined();
    expect(res.state.activeTrade?.counterCount).toBe(1);

    // 2nd counter is blocked
    const secondCounter = applyAction(res.state, {
      type: 'COUNTER_TRADE',
      playerId: 'p1',
      offerCash: 600_000,
      offerProperties: [],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [3],
      requestJailCards: 0,
      now: 3000,
    });
    expect(secondCounter.error).toBeDefined();

    // p1 accepts counter -> p1 pays 700_000 and receives tile 3
    res = applyAction(res.state, { type: 'ACCEPT_TRADE', playerId: 'p1' });
    expect(res.error).toBeUndefined();
    expect(res.state.properties[3].ownerId).toBe('p1');
    expect(res.state.players[0].cash).toBe(STARTING_CASH - 700_000);
    expect(res.state.players[1].cash).toBe(STARTING_CASH + 700_000);
    expect(res.state.phase).toBe('WAITING_ROLL');
  });

  it('handles DEBT_RESOLUTION, bankruptcy to player vs Bank, and Quick Mode net worth', () => {
    let state = createInitialGameState(makeConfig({ mode: 'quick', seed: 42 }));
    // Verify net worth formula explicitly
    state = {
      ...state,
      players: state.players.map((p, i) =>
        i === 0 ? { ...p, cash: 100_000, position: 36 } : p,
      ),
      properties: {
        ...state.properties,
        1: { tileIndex: 1, ownerId: 'p1', houses: 0, mortgaged: true }, // 600rb * 50% = 300rb
        3: { tileIndex: 3, ownerId: 'p1', houses: 0, mortgaged: false }, // 600rb
        39: { tileIndex: 39, ownerId: 'p2', houses: 5, mortgaged: false }, // SCBD hotel rent = 20jt!
      },
    };

    // Clear other p1 quick-mode properties so net worth is exact
    for (const k of Object.keys(state.properties)) {
      const idx = Number(k);
      if (idx !== 1 && idx !== 3 && idx !== 39 && state.properties[idx].ownerId === 'p1') {
        state.properties[idx] = { ...state.properties[idx], ownerId: null };
      }
    }
    expect(calculateNetWorth(state, 'p1')).toBe(100_000 + 300_000 + 600_000);

    // p1 rolls 3 -> lands on SCBD Jakarta (39), owes 20_000_000 -> DEBT_RESOLUTION
    let res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(res.state.phase).toBe('DEBT_RESOLUTION');
    expect(res.state.debt?.creditorId).toBe('p2');

    // p1 declares bankruptcy -> assets transfer to p2; in Quick Mode 1st bankruptcy ends game!
    res = applyAction(res.state, { type: 'DECLARE_BANKRUPTCY', playerId: 'p1' });
    expect(res.state.players[0].bankrupt).toBe(true);
    expect(res.state.properties[1].ownerId).toBe('p2');
    expect(res.state.properties[3].ownerId).toBe('p2');
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.winnerId).toBe('p2');
  });
});
