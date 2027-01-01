import { describe, expect, it } from 'vitest';
import {
  applyAction, calculateNetWorth, createInitialGameState, decideAIAction, DEFAULT_HOUSE_RULES,
} from '../index.js';

function game(mode: 'express_party' | 'oligarki') {
  return createInitialGameState({
    mode, seed: 2, now: 1_000, houseRules: DEFAULT_HOUSE_RULES,
    players: (['bajaj', 'komodo', 'garuda'] as const).map((token, i) => ({
      id: 'p' + i, name: token, token, isAI: true, aiDifficulty: 'pintar' as const,
    })),
  });
}

describe('Express Party settlement', () => {
  it('collects Solo hotel rent before announcing the winner exactly once', () => {
    let state = game('express_party');
    for (let i = 0; i < 155; i++) {
      const action = state.players.filter(p => !p.bankrupt)
        .map(p => decideAIAction(state, p.id, 1000 + i)).find(Boolean);
      if (!action) throw new Error('AI stopped at action ' + i);
      state = applyAction(state, action).state;
    }
    expect(state.debt).toMatchObject({ amount: 7_500_000, rentTileIndex: 13 });
    const result = applyAction(state, { type: 'FINISH_BY_NET_WORTH' });
    expect(result.state.rankings.map(r => [r.playerId, r.netWorth])).toEqual([
      ['p1', 23_850_000], ['p0', 23_490_000], ['p2', 16_360_000],
    ]);
    expect(result.events.filter(e => e.type === 'GAME_OVER')).toHaveLength(1);
    expect(applyAction(result.state, { type: 'FINISH_BY_NET_WORTH' }).events).toEqual([]);
  });

  it('pays multiple creditors once and cancels deferred movement at the deadline', () => {
    const state = game('express_party');
    const cash = state.players.map(p => p.cash);
    state.phase = 'DEBT_RESOLUTION';
    state.debt = {
      debtorId: 'p0', creditorId: null, reason: 'Kartu', amount: 300_000, returnPhase: 'TURN_END',
      creditors: [{ playerId: 'p1', amount: 100_000 }, { playerId: 'p2', amount: 200_000 }],
      pendingDebts: [{
        debtorId: 'p1', creditorId: null, amount: 50_000, reason: 'Denda', returnPhase: 'TURN_END',
        pendingMoveTotal: 7,
      }],
    };
    const result = applyAction(state, { type: 'FINISH_BY_NET_WORTH' });
    expect(result.state.players.map(p => p.cash)).toEqual([cash[0] - 300_000, cash[1] + 50_000, cash[2] + 200_000]);
    expect(result.events.some(e => e.type === 'PLAYER_MOVED')).toBe(false);
    expect(result.state.debt).toBeNull();
  });

  it('continues queued collections after insolvency without advancing the turn', () => {
    const state = game('express_party');
    state.phase = 'DEBT_RESOLUTION';
    const initial = state.players[2].cash;
    state.debt = {
      debtorId: 'p0', creditorId: null, reason: 'Pajak', amount: 100_000_000, returnPhase: 'TURN_END',
      pendingDebts: [{ debtorId: 'p1', creditorId: 'p2', amount: 100_000, reason: 'Kartu', returnPhase: 'TURN_END' }],
    };
    const result = applyAction(state, { type: 'FINISH_BY_NET_WORTH' });
    expect(result.state.players[0].bankrupt).toBe(true);
    expect(result.state.players[2].cash).toBe(initial + 100_000);
    expect(result.state.turnNumber).toBe(state.turnNumber);
    expect(result.events.filter(e => e.type === 'GAME_OVER')).toHaveLength(1);
  });
});

it('counts outstanding loan principal and accrued interest once, including old saves', () => {
  const state = game('oligarki');
  delete state.players[0].loanAmount;
  const initial = calculateNetWorth(state, 'p0');
  const borrowed = applyAction(state, { type: 'TAKE_LOAN', playerId: 'p0', amount: 5_000_000 }).state;
  expect(calculateNetWorth(borrowed, 'p0')).toBe(initial);
  borrowed.players[0].loanAmount = 6_250_000;
  const paid = applyAction(borrowed, { type: 'REPAY_LOAN', playerId: 'p0' }).state;
  expect(calculateNetWorth(borrowed, 'p0')).toBe(initial - 1_250_000);
  expect(calculateNetWorth(paid, 'p0')).toBe(initial - 1_250_000);
  borrowed.players[0].loanAmount = initial + 6_000_000;
  expect(calculateNetWorth(borrowed, 'p0')).toBe(-1_000_000);
});
