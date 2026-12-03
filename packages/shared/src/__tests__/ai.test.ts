import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSE_RULES,
  applyAction,
  createInitialGameState,
  decideAIAction,
  evaluateTradeForAI,
  type GameState,
  type TradeOffer,
} from '../index.js';

function simulateMatch(mode: 'classic' | 'quick', seed: number, maxSteps = 4000): { state: GameState; steps: number } {
  let state = createInitialGameState({
    mode,
    houseRules: { ...DEFAULT_HOUSE_RULES },
    seed,
    players: [
      { id: 'ai1', name: 'Bot Santai', token: 'bajaj', isAI: true, aiDifficulty: 'santai' },
      { id: 'ai2', name: 'Bot Pintar', token: 'komodo', isAI: true, aiDifficulty: 'pintar' },
      { id: 'ai3', name: 'Bot Taipan', token: 'garuda', isAI: true, aiDifficulty: 'taipan' },
      { id: 'ai4', name: 'Bot Pinisi', token: 'pinisi', isAI: true, aiDifficulty: 'taipan' },
    ],
  });

  let steps = 0;
  while (state.phase !== 'GAME_OVER' && steps < maxSteps) {
    let acted = false;
    for (const p of state.players) {
      if (p.bankrupt) continue;
      const action = decideAIAction(state, p.id);
      if (action) {
        const res = applyAction(state, action);
        expect(res.error).toBeUndefined();
        state = res.state;
        acted = true;
        break;
      }
    }
    expect(acted).toBe(true);
    steps++;
  }

  return { state, steps };
}

describe('3-Level AI Decision Engine', () => {
  it('completes a 4-AI Quick Mode simulation cleanly with zero invalid actions', () => {
    const { state, steps } = simulateMatch('quick', 2026, 6000);
    expect(steps).toBeGreaterThan(20);
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerId).not.toBeNull();
  });

  it('runs a 4-AI Classic Mode simulation without deadlocks or invalid actions', () => {
    const { state, steps } = simulateMatch('classic', 999, 1500);
    expect(steps).toBeGreaterThan(50);
    expect(state.turnNumber).toBeGreaterThan(20);
  });

  it('rejects mortgaged-property cash exploit in evaluateTradeForAI', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES },
      seed: 42,
      players: [
        { id: 'p1', name: 'Human', token: 'bajaj', isAI: false },
        { id: 'ai2', name: 'Bot Pintar', token: 'komodo', isAI: true, aiDifficulty: 'pintar' },
      ],
    });
    // Human mortgages SCBD (4_000_000 -> got 2_000_000 cash, needs 2_200_000 to unmortgage)
    // and tries to sell it to AI for 3_800_000 cash (95% of full unmortgaged price)
    state.properties[39].ownerId = 'p1';
    state.properties[39].mortgaged = true;

    const exploitOffer: TradeOffer = {
      id: 't1',
      fromPlayerId: 'p1',
      toPlayerId: 'ai2',
      offerCash: 0,
      offerProperties: [39],
      offerJailCards: 0,
      requestCash: 3_800_000,
      requestProperties: [],
      requestJailCards: 0,
      counterCount: 0,
      createdAt: 1000,
      expiresAt: 31000,
    };

    expect(evaluateTradeForAI(state, 'ai2', exploitOffer)).toBe('reject');
  });

  it('refuses to cheaply sell away a tile that completes an opponent monopoly (3-tile group)', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES },
      seed: 42,
      players: [
        { id: 'p1', name: 'Human', token: 'bajaj', isAI: false },
        { id: 'ai2', name: 'Bot Pintar', token: 'komodo', isAI: true, aiDifficulty: 'pintar' },
      ],
    });
    // Human owns Balikpapan (21) & Makassar (23), AI owns Manado (24, price 2_400_000).
    // Selling Manado completes Human's red monopoly!
    state.properties[21].ownerId = 'p1';
    state.properties[23].ownerId = 'p1';
    state.properties[24].ownerId = 'ai2';

    const cheapOffer: TradeOffer = {
      id: 't2',
      fromPlayerId: 'p1',
      toPlayerId: 'ai2',
      offerCash: 3_500_000, // ~1.45x base price — too cheap to hand over a 3-tile red monopoly
      offerProperties: [],
      offerJailCards: 0,
      requestCash: 0,
      requestProperties: [24],
      requestJailCards: 0,
      counterCount: 0,
      createdAt: 1000,
      expiresAt: 31000,
    };

    expect(evaluateTradeForAI(state, 'ai2', cheapOffer)).toBe('reject');
  });

  it('decideAIAction accepts optional now for deterministic timed actions', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES },
      seed: 42,
      players: [
        { id: 'ai1', name: 'Bot', token: 'bajaj', isAI: true, aiDifficulty: 'santai' },
        { id: 'ai2', name: 'Bot 2', token: 'komodo', isAI: true, aiDifficulty: 'pintar' },
      ],
    });
    state.players[0].cash = 100_000;
    state.pendingTileIndex = 39;
    state.phase = 'AWAITING_BUY_DECISION';

    const action = decideAIAction(state, 'ai1', 555_000);
    expect(action).toEqual({ type: 'DECLINE_PROPERTY', playerId: 'ai1', now: 555_000 });
  });
});
