import { describe, expect, it } from 'vitest';
import {
  applyAction,
  canUseGarudaReroll,
  createInitialGameState,
  decideAIAction,
  DEFAULT_HOUSE_RULES,
  getEffectiveHouseCost,
  getEffectiveRent,
  PASS_START_BONUS,
} from '../index.js';

describe('Nusantara Dynamic World Events & 8 Token Skills (v2.0)', () => {
  it('spawns a Dynamic World Event on round 3 when nusantaraEvents is enabled', () => {
    let state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true },
      players: [
        { id: 'p1', name: 'A', token: 'bajaj', isAI: false },
        { id: 'p2', name: 'B', token: 'komodo', isAI: false },
      ],
      seed: 123,
    });
    // Jump to end of round 2
    state = { ...state, roundNumber: 2, currentPlayerIndex: 1, phase: 'TURN_END' };
    const res = applyAction(state, { type: 'END_TURN', playerId: 'p2' });
    expect(res.error).toBeUndefined();
    expect(res.state.roundNumber).toBe(3);
    expect(res.state.activeEvent).toBeTruthy();
    expect(res.events.some((e) => e.type === 'WORLD_EVENT_STARTED')).toBe(true);
  });

  it('applies Bazar UMKM 30% discount + Komodo 15% first-house discount', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Komo', token: 'komodo', isAI: false },
        { id: 'p2', name: 'Budi', token: 'bajaj', isAI: false },
      ],
      seed: 10,
    });
    state.properties[1].ownerId = 'p1';
    state.properties[3].ownerId = 'p1';
    // Base houseCost for tile 1 (Medan) is 500_000
    const komodoOnly = getEffectiveHouseCost(state, 'p1', 1);
    expect(komodoOnly).toBe(430_000); // 500k * 0.85 = 425k -> rounded to 10k = 430k

    state.activeEvent = {
      id: 'bazar_umkm',
      title: 'Bazar UMKM',
      description: 'Diskon 30%',
      remainingRounds: 1,
    };
    const bazarForNormal = getEffectiveHouseCost(state, 'p2', 1);
    expect(bazarForNormal).toBe(350_000); // 500k * 0.7
    const bazarForKomodo = getEffectiveHouseCost(state, 'p1', 1);
    expect(bazarForKomodo).toBeLessThan(bazarForNormal);
  });

  it('turns Tax tiles into +Rp 500rb subsidy during Pekan Bebas Pajak', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true },
      players: [
        { id: 'p1', name: 'A', token: 'bajaj', isAI: false },
        { id: 'p2', name: 'B', token: 'komodo', isAI: false },
      ],
      seed: 11,
    });
    state.activeEvent = {
      id: 'pekan_bebas_pajak',
      title: 'Pekan Bebas Pajak',
      description: 'Subsidi',
      remainingRounds: 1,
    };
    const cashBefore = state.players[0].cash;
    // Tile 4 is Pajak Penghasilan
    const res = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 3] });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].position).toBe(4);
    expect(res.state.players[0].cash).toBe(cashBefore + 500_000);
  });

  it('doubles Transport rent & allows Fast Travel during Festival Mudik, and Pinisi gets 25% discount', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Owner', token: 'monas', isAI: false },
        { id: 'p2', name: 'Sailor', token: 'pinisi', isAI: false },
      ],
      seed: 22,
    });
    state.properties[5].ownerId = 'p1';
    state.properties[15].ownerId = 'p1';
    state.activeEvent = {
      id: 'festival_mudik',
      title: 'Festival Mudik',
      description: '2x',
      remainingRounds: 2,
    };

    // Normal 2 transports = 500_000; Mudik 2x = 1_000_000; Pinisi 25% discount = 750_000
    const rentForPinisi = getEffectiveRent(state, 5, 7, undefined, state.players[1]);
    expect(rentForPinisi).toBe(750_000);

    // Owner on tile 5 fast-travels to tile 15
    state.players[0].position = 5;
    const travel = applyAction(state, { type: 'FAST_TRAVEL_TRANSPORT', playerId: 'p1', targetTileIndex: 15 });
    expect(travel.error).toBeUndefined();
    expect(travel.state.players[0].position).toBe(15);
    expect(travel.state.usedMudikTravelThisTurn).toBe(true);
  });

  it('boosts Booming Pariwisata target group rent by +50%', () => {
    const state = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true },
      players: [
        { id: 'p1', name: 'A', token: 'bajaj', isAI: false },
        { id: 'p2', name: 'B', token: 'komodo', isAI: false },
      ],
      seed: 33,
    });
    state.properties[31].ownerId = 'p1'; // Bali (green)
    const normalRent = getEffectiveRent(state, 31, 7);
    state.activeEvent = {
      id: 'booming_pariwisata',
      title: 'Booming Bali',
      description: '+50%',
      remainingRounds: 2,
      targetGroup: 'green',
    };
    const boostedRent = getEffectiveRent(state, 31, 7);
    expect(boostedRent).toBe(Math.round(normalRent * 1.5));
  });

  it('triggers Bajaj (+300rb MULAI), Becak (+500rb Parkir Bebas), Monas (+200rb rent bonus), Wayang (free jail)', () => {
    // 1. Bajaj
    let s1 = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Bajaj', token: 'bajaj', isAI: false },
        { id: 'p2', name: 'Monas', token: 'monas', isAI: false },
      ],
      seed: 44,
    });
    s1.players[0].position = 38;
    const cash0 = s1.players[0].cash;
    const rBajaj = applyAction(s1, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [2, 1] });
    expect(rBajaj.state.players[0].position).toBe(1);
    expect(rBajaj.state.players[0].cash).toBe(cash0 + PASS_START_BONUS + 300_000);

    // 2. Monas receives +200rb bank bonus when p1 pays rent on p2's property
    s1 = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Bajaj', token: 'bajaj', isAI: false },
        { id: 'p2', name: 'Monas', token: 'monas', isAI: false },
      ],
      seed: 45,
    });
    s1.properties[3].ownerId = 'p2';
    const monasBefore = s1.players[1].cash;
    const rent = getEffectiveRent(s1, 3, 3);
    const rMonas = applyAction(s1, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(rMonas.state.players[1].cash).toBe(monasBefore + rent + 200_000);

    // 3. Becak gets +500rb at Free Parking even with empty pot
    const sBecak = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Becak', token: 'becak', isAI: false },
        { id: 'p2', name: 'Wayang', token: 'wayang', isAI: false },
      ],
      seed: 46,
    });
    sBecak.players[0].position = 17;
    const becakCash = sBecak.players[0].cash;
    const rBecak = applyAction(sBecak, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 2] });
    expect(rBecak.state.players[0].position).toBe(20);
    expect(rBecak.state.players[0].cash).toBe(becakCash + 500_000);

    // 4. Wayang escapes jail free once
    sBecak.currentPlayerIndex = 1;
    sBecak.players[1].inJail = true;
    sBecak.players[1].position = 10;
    const wayangCash = sBecak.players[1].cash;
    const rWayang = applyAction(sBecak, { type: 'PAY_JAIL_FINE', playerId: 'p2' });
    expect(rWayang.error).toBeUndefined();
    expect(rWayang.state.players[1].inJail).toBe(false);
    expect(rWayang.state.players[1].cash).toBe(wayangCash);
    expect(rWayang.state.players[1].usedWayangEscape).toBe(true);
  });

  it('triggers Angklung 2-card choice (with AI decision) and Garuda 1x/6-turn reroll + AWARD_BONUS_CASH', () => {
    const sAng = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Angklung', token: 'angklung', isAI: true, aiDifficulty: 'pintar' },
        { id: 'p2', name: 'Garuda', token: 'garuda', isAI: false },
      ],
      seed: 55,
    });
    // Tile 2 is Dana Umum
    const rLand = applyAction(sAng, { type: 'ROLL_DICE', playerId: 'p1', forcedDice: [1, 1] });
    expect(rLand.state.phase).toBe('CHOOSE_CARD');
    expect(rLand.state.pendingCardChoices).toHaveLength(2);

    const aiPick = decideAIAction(rLand.state, 'p1');
    expect(aiPick?.type).toBe('CHOOSE_CARD');
    const rChosen = applyAction(rLand.state, aiPick!);
    expect(rChosen.error).toBeUndefined();
    expect(rChosen.state.pendingCardChoices).toBeNull();

    // Garuda reroll & cooldown
    const sGar = createInitialGameState({
      mode: 'classic',
      houseRules: { ...DEFAULT_HOUSE_RULES, tokenSkills: true },
      players: [
        { id: 'p1', name: 'Garuda', token: 'garuda', isAI: false },
        { id: 'p2', name: 'B', token: 'bajaj', isAI: false },
      ],
      seed: 66,
    });
    sGar.phase = 'TURN_END';
    expect(canUseGarudaReroll(sGar, 'p1')).toBe(true);
    const rGar = applyAction(sGar, { type: 'GARUDA_REROLL', playerId: 'p1', forcedDice: [2, 3] });
    expect(rGar.error).toBeUndefined();
    expect(rGar.state.players[0].position).toBe(5);
    expect(canUseGarudaReroll(rGar.state, 'p1')).toBe(false);

    // AWARD_BONUS_CASH for Mini-Event Rebutan winner
    const cashBefore = rGar.state.players[1].cash;
    const rBonus = applyAction(rGar.state, {
      type: 'AWARD_BONUS_CASH',
      playerId: 'p2',
      amount: 1_000_000,
      reason: 'Juara Rebutan THR',
    });
    expect(rBonus.error).toBeUndefined();
    expect(rBonus.state.players[1].cash).toBe(cashBefore + 1_000_000);
  });
});
