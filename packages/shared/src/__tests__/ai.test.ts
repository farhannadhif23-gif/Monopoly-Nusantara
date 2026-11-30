import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSE_RULES,
  applyAction,
  createInitialGameState,
  decideAIAction,
  type GameState,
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
});
