import { describe, expect, it } from 'vitest';
import { applyAction, createInitialGameState, DEFAULT_HOUSE_RULES } from '../index.js';

describe('Express Party Mode (15 Menit / 12 Ronde)', () => {
  const players = [
    { id: 'p1', name: 'Andi', token: 'bajaj' as const, isAI: false },
    { id: 'p2', name: 'Budi', token: 'komodo' as const, isAI: false },
    { id: 'p3', name: 'Citra', token: 'garuda' as const, isAI: false },
  ];

  it('deals 3 random properties per player and sets 12-round & 15-minute limits', () => {
    const now = 1_700_000_000_000;
    const state = createInitialGameState({
      mode: 'express_party',
      houseRules: DEFAULT_HOUSE_RULES,
      players,
      seed: 42,
      now,
    });

    expect(state.roundNumber).toBe(1);
    expect(state.maxRounds).toBe(12);
    expect(state.partyDeadline).toBe(now + 15 * 60_000);

    for (const p of state.players) {
      const owned = Object.values(state.properties).filter((pr) => pr.ownerId === p.id);
      expect(owned.length).toBe(3);
    }
  });

  it('automatically finishes by highest Net Worth when round 12 completes', () => {
    let state = createInitialGameState({
      mode: 'express_party',
      houseRules: DEFAULT_HOUSE_RULES,
      players,
      seed: 99,
    });

    // Jump to final player of round 12 in TURN_END
    state = {
      ...state,
      roundNumber: 12,
      currentPlayerIndex: 2,
      phase: 'TURN_END',
      players: state.players.map((p, idx) => ({
        ...p,
        cash: idx === 1 ? 35_000_000 : 12_000_000,
      })),
    };

    const res = applyAction(state, { type: 'END_TURN', playerId: 'p3' });
    expect(res.error).toBeUndefined();
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.winnerId).toBe('p2');
    expect(res.events.some((e) => e.type === 'GAME_OVER' && e.winnerId === 'p2')).toBe(true);
  });

  it('supports FINISH_BY_NET_WORTH when 15-minute Express timer expires', () => {
    const state = createInitialGameState({
      mode: 'express_party',
      houseRules: DEFAULT_HOUSE_RULES,
      players,
      seed: 7,
    });
    state.players[0].cash = 28_000_000;

    const res = applyAction(state, { type: 'FINISH_BY_NET_WORTH', reason: 'Waktu 15 menit habis' });
    expect(res.error).toBeUndefined();
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.winnerId).toBe('p1');
    expect(res.state.rankings[0].playerId).toBe('p1');
  });
});
