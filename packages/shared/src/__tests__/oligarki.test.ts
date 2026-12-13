import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSE_RULES,
  OTT_BOUNTY_AMOUNT,
  SIDE_BET_STAKE,
  applyAction,
  areInCoalition,
  createInitialGameState,
  decideAIAction,
  getDirtyTrickCost,
  getEffectiveRent,
} from '../index.js';

function makeOligarkiGame(seed = 101) {
  return createInitialGameState({
    mode: 'oligarki',
    houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: false, nusantaraEvents: true },
    players: [
      { id: 'p1', name: 'Menteri A', token: 'bajaj', isAI: false },
      { id: 'p2', name: 'Menteri B', token: 'komodo', isAI: false },
      { id: 'p3', name: 'Menteri C', token: 'garuda', isAI: false },
    ],
    seed,
  });
}

describe('Mode Oligarki: Perang Anggaran Nusantara', () => {
  it('deals 2 free properties per player and escalates inflation at Round 5', () => {
    let state = makeOligarkiGame(1);
    for (const p of state.players) {
      const owned = Object.values(state.properties).filter((pr) => pr.ownerId === p.id);
      expect(owned).toHaveLength(2);
      expect(p.corruption).toBe(0);
    }
    expect(state.inflationMultiplier).toBe(1);

    // Advance from end of Round 4 -> Round 5
    state = { ...state, roundNumber: 4, currentPlayerIndex: 2, phase: 'TURN_END' };
    const res = applyAction(state, { type: 'END_TURN', playerId: 'p3' });
    expect(res.error).toBeUndefined();
    expect(res.state.roundNumber).toBe(5);
    expect(res.state.inflationMultiplier).toBe(1.25);
  });

  it('supports Hostile Takeover (Sertifikat Ganda) with defend & seize outcomes', () => {
    const state = makeOligarkiGame(2);
    state.properties[1].ownerId = 'p2';
    state.properties[1].houses = 0;
    state.properties[1].mortgaged = false;
    state.players[0].position = 0;

    // p1 lands on p2's tile 1 -> pendingTakeoverOffer created
    const r1 = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 0] as never });
    expect(r1.error).toBeDefined(); // invalid die 0 sanity check

    state.players[0].position = 39;
    const roll = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 1] });
    expect(roll.error).toBeUndefined();
    expect(roll.state.players[0].position).toBe(1);
    expect(roll.state.pendingTakeoverOffer?.tileIndex).toBe(1);

    // Initiate takeover
    const init = applyAction(roll.state, { type: 'INITIATE_TAKEOVER', playerId: 'p1', tileIndex: 1, now: 1000 });
    expect(init.error).toBeUndefined();
    expect(init.state.phase).toBe('AWAITING_TAKEOVER');
    expect(init.state.pendingTakeover?.defenderId).toBe('p2');

    // Branch A: Defender concedes -> p1 seizes property + gains +25 corruption
    const seize = applyAction(init.state, { type: 'RESPOND_TAKEOVER', playerId: 'p2', defend: false });
    expect(seize.error).toBeUndefined();
    expect(seize.state.properties[1].ownerId).toBe('p1');
    expect(seize.state.players[0].corruption).toBe(25);
    expect(seize.events.some((e) => e.type === 'TAKEOVER_RESOLVED' && !e.defended)).toBe(true);

    // Branch B: Defender defends -> pays defendCost & keeps property
    const defend = applyAction(init.state, { type: 'RESPOND_TAKEOVER', playerId: 'p2', defend: true });
    expect(defend.error).toBeUndefined();
    expect(defend.state.properties[1].ownerId).toBe('p2');
    expect(defend.events.some((e) => e.type === 'TAKEOVER_RESOLVED' && e.defended)).toBe(true);
  });

  it('executes Dirty Tricks (Kriminalisasi, Proyek Mangkrak, Revisi Tarif 3x, Studi Banding Magnet, Bekingan)', () => {
    // 1. Kriminalisasi -> sends p2 straight to Rutan
    const s1 = makeOligarkiGame(3);
    const krim = applyAction(s1, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'kriminalisasi', targetPlayerId: 'p2' });
    expect(krim.error).toBeUndefined();
    expect(krim.state.players[1].inJail).toBe(true);
    expect(krim.state.players[0].corruption).toBe(20);
    // Max 1 dirty trick per turn
    const second = applyAction(krim.state, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'studi_banding' });
    expect(second.error).toBeDefined();

    // 2. Proyek Mangkrak -> demolishes 1 building level (blocked when shielded by Bekingan)
    const s2 = makeOligarkiGame(4);
    s2.properties[1].ownerId = 'p2';
    s2.properties[1].houses = 2;
    const mangkrak = applyAction(s2, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'proyek_mangkrak', targetTileIndex: 1 });
    expect(mangkrak.error).toBeUndefined();
    expect(mangkrak.state.properties[1].houses).toBe(1);

    // Bekingan blocks Proyek Mangkrak
    s2.properties[1].shieldedUntilRound = 3;
    const blocked = applyAction(s2, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'proyek_mangkrak', targetTileIndex: 1 });
    expect(blocked.error).toContain('Bekingan');

    // 3. Revisi Tarif 3x boosts rent 3x
    const s3 = makeOligarkiGame(5);
    s3.properties[1].ownerId = 'p1';
    s3.properties[3].ownerId = 'p2';
    const baseRent = getEffectiveRent(s3, 1, 7);
    const rev = applyAction(s3, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'revisi_tarif', targetGroup: 'brown' });
    expect(rev.error).toBeUndefined();
    expect(getEffectiveRent(rev.state, 1, 7)).toBe(baseRent * 3);

    // 4. Studi Banding (Dadu Magnet ±1)
    const s4 = makeOligarkiGame(6);
    s4.players[0].position = 0;
    const prime = applyAction(s4, { type: 'USE_DIRTY_TRICK', playerId: 'p1', trickId: 'studi_banding' });
    expect(prime.error).toBeUndefined();
    const rolled = applyAction(prime.state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 3] });
    expect(rolled.state.phase).toBe('AWAITING_MAGNET');
    const shifted = applyAction(rolled.state, { type: 'CHOOSE_MAGNET_SHIFT', playerId: 'p1', shift: 1 });
    expect(shifted.error).toBeUndefined();
    expect(shifted.state.players[0].position).toBe(6); // 5 + 1 = 6
  });

  it('handles Dana Talangan loan +25% interest and Satgas Sita Aset seizure on default', () => {
    const state = makeOligarkiGame(7);
    const loan = applyAction(state, { type: 'TAKE_LOAN', playerId: 'p1', amount: 5_000_000 });
    expect(loan.error).toBeUndefined();
    expect(loan.state.players[0].loanAmount).toBe(5_000_000);
    expect(loan.state.players[0].loanLapsLeft).toBe(2);

    // Force final lap with insufficient cash so Satgas Sita Aset seizes priciest property
    loan.state.players[0].cash = 0;
    loan.state.players[0].loanLapsLeft = 1;
    loan.state.players[0].position = 39;
    const ownedBefore = Object.values(loan.state.properties).filter((pr) => pr.ownerId === 'p1').length;

    const pass = applyAction(loan.state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(pass.error).toBeUndefined();
    expect(pass.events.some((e) => e.type === 'LOAN_SEIZED')).toBe(true);
    const ownedAfter = Object.values(pass.state.properties).filter((pr) => pr.ownerId === 'p1').length;
    expect(ownedAfter).toBe(ownedBefore - 1);
  });

  it('triggers Target OTT Roll-7 bust and Whistleblower Bounty on rent', () => {
    // 1. Roll 7 while corruption = 100 -> OTT Bust!
    const s1 = makeOligarkiGame(8);
    s1.players[0].corruption = 100;
    const cashBefore = s1.players[0].cash;
    const bust = applyAction(s1, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [3, 4] });
    expect(bust.error).toBeUndefined();
    expect(bust.state.players[0].inJail).toBe(true);
    expect(bust.state.players[0].corruption).toBe(0);
    expect(bust.state.players[0].cash).toBeLessThan(cashBefore);
    expect(bust.events.some((e) => e.type === 'OTT_BUST')).toBe(true);

    // 2. Landing on opponent property while corruption = 100 -> Owner claims Whistleblower Bounty!
    const s2 = makeOligarkiGame(9);
    s2.players[0].corruption = 100;
    s2.players[0].position = 0;
    s2.properties[3].ownerId = 'p2';
    const ownerCashBefore = s2.players[1].cash;
    const rent = getEffectiveRent(s2, 3, 3, undefined, s2.players[0]);
    const landed = applyAction(s2, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(landed.state.players[1].cash).toBe(ownerCashBefore + rent + OTT_BOUNTY_AMOUNT);
    expect(landed.state.players[0].corruption).toBe(0);
  });

  it('forms Coalition (free rent) and executes Pecah Kongsi betrayal + Vendetta 50% discount', () => {
    const state = makeOligarkiGame(10);
    const prop = applyAction(state, { type: 'PROPOSE_COALITION', playerId: 'p1', targetPlayerId: 'p2' });
    expect(prop.error).toBeUndefined();
    const acc = applyAction(prop.state, { type: 'RESPOND_COALITION', playerId: 'p2', accept: true });
    expect(acc.error).toBeUndefined();
    expect(areInCoalition(acc.state, 'p1', 'p2')).toBe(true);

    // Free rent between coalition partners
    acc.state.properties[3].ownerId = 'p2';
    expect(getEffectiveRent(acc.state, 3, 5, undefined, acc.state.players[0])).toBe(0);

    // Betrayal! p1 steals 20% (max 3jt) from p2 -> p2 gets Vendetta 50% discount against p1
    const p2Before = acc.state.players[1].cash;
    const betray = applyAction(acc.state, { type: 'BETRAY_COALITION', playerId: 'p1' });
    expect(betray.error).toBeUndefined();
    expect(areInCoalition(betray.state, 'p1', 'p2')).toBe(false);
    expect(betray.state.players[1].cash).toBe(p2Before - 3_000_000);
    expect(betray.state.players[1].vendettaAgainstId).toBe('p1');
    expect(getDirtyTrickCost(betray.state, 'p2', 'kriminalisasi', 'p1')).toBe(750_000);
  });

  it('settles Side Bets (Taruhan Netizen) accurately on dice roll', () => {
    const state = makeOligarkiGame(11);
    const p2Start = state.players[1].cash;
    const bet = applyAction(state, { type: 'PLACE_SIDE_BET', playerId: 'p2', betType: 'double' });
    expect(bet.error).toBeUndefined();
    expect(bet.state.players[1].cash).toBe(p2Start - SIDE_BET_STAKE);

    const rollDouble = applyAction(bet.state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 2] });
    expect(rollDouble.error).toBeUndefined();
    // 3.5x payout on 500k stake = 1_750_000 -> net +1_250_000
    expect(rollDouble.state.players[1].cash).toBe(p2Start - SIDE_BET_STAKE + 1_750_000);
    expect(rollDouble.events.some((e) => e.type === 'SIDE_BET_SETTLED' && e.won)).toBe(true);
  });

  it('completes a full 4-AI Mode Oligarki simulation without deadlocks or invalid actions', () => {
    let state = createInitialGameState({
      mode: 'oligarki',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true, nusantaraEvents: true },
      players: [
        { id: 'ai1', name: 'Oligarki 1', token: 'garuda', isAI: true, aiDifficulty: 'taipan' },
        { id: 'ai2', name: 'Oligarki 2', token: 'monas', isAI: true, aiDifficulty: 'taipan' },
        { id: 'ai3', name: 'Oligarki 3', token: 'bajaj', isAI: true, aiDifficulty: 'pintar' },
        { id: 'ai4', name: 'Oligarki 4', token: 'komodo', isAI: true, aiDifficulty: 'pintar' },
      ],
      seed: 777,
    });

    let steps = 0;
    while (state.phase !== 'GAME_OVER' && steps < 4000) {
      let acted = false;
      for (const p of state.players) {
        if (p.bankrupt) continue;
        const act = decideAIAction(state, p.id);
        if (act) {
          const res = applyAction(state, act);
          if (res.error) throw new Error(`Oligarki AI invalid action ${act.type}: ${res.error}`);
          state = res.state;
          acted = true;
          break;
        }
      }
      if (!acted) throw new Error(`Oligarki AI stalled at phase ${state.phase}`);
      steps++;
    }
    expect(steps).toBeGreaterThan(20);
  });

  it('never deadlocks on Seed 13 (post-takeover trade with buildings) and AI exercises full Oligarki kit across 25 seeds', () => {
    let loans = 0;
    let coalitions = 0;
    let sideBets = 0;
    let bekinganOrMagnet = 0;

    for (let s = 1; s <= 25; s++) {
      let state = createInitialGameState({
        id: `reg_${s}`,
        mode: 'oligarki',
        houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true, nusantaraEvents: true },
        players: [
          { id: 'p1', name: 'P1', token: 'bajaj', isAI: true, aiDifficulty: 'taipan' },
          { id: 'p2', name: 'P2', token: 'komodo', isAI: true, aiDifficulty: 'taipan' },
          { id: 'p3', name: 'P3', token: 'garuda', isAI: true, aiDifficulty: 'pintar' },
          { id: 'p4', name: 'P4', token: 'monas', isAI: true, aiDifficulty: 'pintar' },
        ],
        seed: s * 9973 + 17, // s=13 reproduces the former PROPOSE_TRADE deadlock seed
      });

      let steps = 0;
      while (state.phase !== 'GAME_OVER' && steps < 4500) {
        let acted = false;
        for (const p of state.players) {
          if (p.bankrupt) continue;
          const act = decideAIAction(state, p.id);
          if (act) {
            const res = applyAction(state, act);
            if (res.error) throw new Error(`Seed ${s} invalid AI action ${act.type}: ${res.error}`);
            state = res.state;
            acted = true;
            for (const ev of res.events) {
              if (ev.type === 'COALITION_FORMED') coalitions++;
              if (ev.type === 'SIDE_BET_SETTLED') sideBets++;
              if (ev.type === 'CASH_CHANGED' && ev.delta > 0 && ev.reason.includes('Dana Talangan')) loans++;
              if (ev.type === 'DIRTY_TRICK_USED' && (ev.trickId === 'bekingan' || ev.trickId === 'studi_banding')) {
                bekinganOrMagnet++;
              }
            }
            break;
          }
        }
        if (!acted) throw new Error(`Seed ${s} stalled at phase ${state.phase}`);
        steps++;
      }
      expect(state.phase).toBe('GAME_OVER');
    }

    expect(coalitions).toBeGreaterThan(0);
    expect(sideBets).toBeGreaterThan(0);
    expect(loans + bekinganOrMagnet).toBeGreaterThan(0);
  });
});
