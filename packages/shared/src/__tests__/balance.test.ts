import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSE_RULES,
  TOKEN_DEFS,
  applyAction,
  calculateNetWorth,
  createInitialGameState,
  decideAIAction,
  type GameState,
  type TokenId,
} from '../index.js';

interface TokenStats {
  token: TokenId;
  games: number;
  wins: number;
  totalNetWorth: number;
  skillTriggers: number;
}

function countSkillLogs(logs: string[], token: TokenId): number {
  const markers: Record<TokenId, string> = {
    bajaj: 'Skill Bajaj',
    komodo: 'Skill Komodo',
    pinisi: 'Skill Pinisi',
    garuda: 'Skill Garuda',
    monas: 'Skill Monas',
    wayang: 'Skill Wayang',
    angklung: 'Skill Angklung',
    becak: 'Skill Becak',
  };
  const marker = markers[token];
  let count = 0;
  for (const line of logs) {
    if (line.includes(marker)) count++;
  }
  return count;
}

function runQuickMatch(tokens: [TokenId, TokenId, TokenId, TokenId], seed: number, maxSteps = 5000): GameState {
  let state = createInitialGameState({
    mode: 'quick',
    houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
    seed,
    players: tokens.map((token, idx) => ({
      id: `p${idx + 1}`,
      name: `AI-${token}`,
      token,
      isAI: true,
      aiDifficulty: 'pintar',
    })),
  });

  let steps = 0;
  while (state.phase !== 'GAME_OVER' && steps < maxSteps) {
    let acted = false;
    for (const p of state.players) {
      if (p.bankrupt) continue;
      const action = decideAIAction(state, p.id);
      if (action) {
        const res = applyAction(state, action);
        if (res.error) {
          throw new Error(`Invalid AI action ${action.type} on seed ${seed}: ${res.error}`);
        }
        state = res.state;
        acted = true;
        break;
      }
    }
    if (!acted) {
      throw new Error(`AI stalled on seed ${seed} at phase ${state.phase}`);
    }
    steps++;
  }

  if (state.phase !== 'GAME_OVER') {
    const fin = applyAction(state, { type: 'FINISH_BY_NET_WORTH', reason: 'Simulasi batas langkah' });
    state = fin.state;
  }

  return state;
}

describe('8-Token Skill Balance Telemetry (BAL-SKILL-01)', () => {
  it('evaluates 8 token skills deterministically over 200 seat-balanced 4-AI seeds', () => {
    const allTokens = TOKEN_DEFS.map((t) => t.id);
    expect(allTokens).toHaveLength(8);

    // Determinism check on a single seed
    const detA = runQuickMatch(['monas', 'bajaj', 'wayang', 'garuda'], 1337);
    const detB = runQuickMatch(['monas', 'bajaj', 'wayang', 'garuda'], 1337);
    expect(detA.winnerId).toBe(detB.winnerId);
    expect(detA.rankings).toEqual(detB.rankings);

    const stats = new Map<TokenId, TokenStats>();
    for (const token of allTokens) {
      stats.set(token, { token, games: 0, wins: 0, totalNetWorth: 0, skillTriggers: 0 });
    }

    // 200 seeds: 800 player-slots total -> 100 games per token, balanced across seats 0..3
    const TOTAL_SEEDS = 200;
    for (let s = 0; s < TOTAL_SEEDS; s++) {
      // Pairwise rotate 2 disjoint quartets with cyclic seat shifts every 8 seeds
      const isSecondHalf = s % 2 === 1;
      const shift = Math.floor(s / 2) % 4;
      const baseOffset = Math.floor(s / 8) % 8;
      const picked: TokenId[] = [];
      for (let seat = 0; seat < 4; seat++) {
        const idx = (baseOffset + (isSecondHalf ? 4 : 0) + ((seat + shift) % 4)) % 8;
        picked.push(allTokens[idx]);
      }
      const quartet = picked as [TokenId, TokenId, TokenId, TokenId];
      const finalState = runQuickMatch(quartet, 10_000 + s);
      expect(finalState.phase).toBe('GAME_OVER');

      const winnerId = finalState.winnerId ?? finalState.rankings[0]?.playerId ?? null;
      for (const p of finalState.players) {
        const rec = stats.get(p.token)!;
        rec.games += 1;
        if (p.id === winnerId) rec.wins += 1;
        rec.totalNetWorth += calculateNetWorth(finalState, p.id);
        rec.skillTriggers += countSkillLogs(finalState.logs, p.token);
      }
    }

    const rows = allTokens.map((t) => {
      const r = stats.get(t)!;
      const winRate = (r.wins / r.games) * 100;
      const avgNw = Math.round(r.totalNetWorth / r.games);
      const avgTriggers = r.skillTriggers / r.games;
      return { token: t, games: r.games, wins: r.wins, winRate, avgNw, avgTriggers };
    });

    rows.sort((a, b) => b.winRate - a.winRate);
    const maxWr = rows[0].winRate;
    const minWr = rows[rows.length - 1].winRate;
    const spread = maxWr - minWr;

    // Emit clean telemetry table for balance inspection
    console.log('\n[BAL-SKILL-01] 200-Seed 4-AI Quick Mode Token Balance:');
    for (const r of rows) {
      console.log(
        `  ${r.token.padEnd(10)} | games=${r.games} | wins=${String(r.wins).padStart(2)} | WR=${r.winRate.toFixed(1)}% | avgNW=Rp ${(r.avgNw / 1_000_000).toFixed(2)}jt | avgSkill=${r.avgTriggers.toFixed(2)}/game`,
      );
    }
    console.log(`  Spread (max - min): ${spread.toFixed(1)}%`);

    for (const r of rows) {
      expect(r.games).toBe(100);
      expect(r.wins).toBeGreaterThan(0);
    }
    expect(spread).toBeLessThanOrEqual(15);
  }, 30_000);
});
