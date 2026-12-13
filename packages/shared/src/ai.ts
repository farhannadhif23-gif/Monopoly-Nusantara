import {
  AUCTION_MIN_INCREMENT,
  AUCTION_START_BID,
  BOARD_TILES,
  COLOR_GROUP_TILES,
  DIRTY_TRICK_DEFS,
  JAIL_FINE,
  SIDE_BET_STAKE,
  getUnmortgageCost,
} from './board.js';
import {
  areInCoalition,
  calculateNetWorth,
  canBuildHouse,
  getDirtyTrickCost,
  getEffectiveRent,
  getPlayerCoalition,
  isOligarkiMode,
  ownsFullColorGroup,
} from './engine.js';
import type { AIDifficulty, CardDef, ColorGroup, GameAction, GameState, TradeOffer } from './types.js';

function scoreCardForAI(card: CardDef): number {
  switch (card.effect.type) {
    case 'GAIN_CASH':
      return card.effect.amount;
    case 'COLLECT_FROM_ALL':
      return card.effect.amount * 2;
    case 'FREE_JAIL':
      return 700_000;
    case 'MOVE_TO':
      return card.effect.collectStart ? 450_000 : 150_000;
    case 'MOVE_RELATIVE':
      return card.effect.steps > 0 ? 100_000 : -150_000;
    case 'PAY_CASH':
      return -card.effect.amount;
    case 'PAY_ALL_PLAYERS':
      return -card.effect.amount * 2;
    case 'REPAIRS':
      return -350_000;
    case 'GO_TO_JAIL':
      return -900_000;
    default:
      return 0;
  }
}

function getDifficultyParams(diff: AIDifficulty) {
  switch (diff) {
    case 'santai':
      return {
        minCashReserve: 3_000_000,
        auctionMultiplier: 0.75,
        monopolyBonus: 1.15,
        buildThreshold: 4_500_000,
        tradeFairnessRatio: 0.85,
      };
    case 'taipan':
      return {
        minCashReserve: 1_200_000,
        auctionMultiplier: 1.25,
        monopolyBonus: 1.65,
        buildThreshold: 2_000_000,
        tradeFairnessRatio: 1.15,
      };
    case 'pintar':
    default:
      return {
        minCashReserve: 2_000_000,
        auctionMultiplier: 1.0,
        monopolyBonus: 1.4,
        buildThreshold: 3_000_000,
        tradeFairnessRatio: 1.0,
      };
  }
}

function estimatePropertyValue(
  state: GameState,
  playerId: string,
  tileIndex: number,
  diff: AIDifficulty,
  mode: 'incoming' | 'outgoing' = 'incoming',
  counterpartyId?: string,
): number {
  const tile = BOARD_TILES[tileIndex];
  const base = tile?.price ?? 0;
  if (base === 0) return 0;

  const prop = state.properties[tileIndex];
  const params = getDifficultyParams(diff);
  let value = prop?.mortgaged ? Math.max(Math.floor(base * 0.25), base - getUnmortgageCost(base)) : base;

  if (tile.group) {
    const groupTiles = COLOR_GROUP_TILES[tile.group];
    const otherTiles = groupTiles.filter((idx) => idx !== tileIndex);
    const otherOwnedByMe = otherTiles.filter((idx) => state.properties[idx]?.ownerId === playerId).length;

    // Max tiles in this group held by a single opponent (or specifically counterparty when outgoing)
    let maxSingleOpponentOwned = 0;
    const opponentCounts = new Map<string, number>();
    for (const idx of otherTiles) {
      const ownerId = state.properties[idx]?.ownerId;
      if (ownerId && ownerId !== playerId) {
        const next = (opponentCounts.get(ownerId) ?? 0) + 1;
        opponentCounts.set(ownerId, next);
        if (next > maxSingleOpponentOwned) maxSingleOpponentOwned = next;
      }
    }
    const counterpartyOwned = counterpartyId ? (opponentCounts.get(counterpartyId) ?? 0) : maxSingleOpponentOwned;

    if (mode === 'outgoing') {
      if (otherOwnedByMe === groupTiles.length - 1) {
        // Giving away a tile breaks AI's own completed monopoly
        value *= params.monopolyBonus * 1.5;
      } else if (counterpartyOwned === groupTiles.length - 1 && diff !== 'santai') {
        // Giving away a tile completes the counterparty's monopoly — demand a steep premium
        value *= diff === 'taipan' ? 1.75 : 1.6;
      } else if (otherOwnedByMe > 0) {
        value *= params.monopolyBonus;
      }
    } else {
      // Completing a monopoly is hugely valuable
      if (otherOwnedByMe === groupTiles.length - 1) {
        value *= params.monopolyBonus * 1.25;
      } else if (otherOwnedByMe > 0) {
        value *= params.monopolyBonus;
      } else if (maxSingleOpponentOwned === groupTiles.length - 1 && diff !== 'santai') {
        // Blocking an opponent's monopoly
        value *= 1.35;
      }
    }
  }
  return Math.round(value);
}

export function evaluateTradeForAI(state: GameState, playerId: string, offer: TradeOffer): 'accept' | 'reject' {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 'reject';
  const diff = player.aiDifficulty ?? 'pintar';
  const params = getDifficultyParams(diff);
  const counterpartyId = offer.fromPlayerId === playerId ? offer.toPlayerId : offer.fromPlayerId;

  let incomingValue = offer.offerCash + offer.offerJailCards * 500_000;
  for (const idx of offer.offerProperties) {
    incomingValue += estimatePropertyValue(state, playerId, idx, diff, 'incoming', counterpartyId);
  }

  let outgoingValue = offer.requestCash + offer.requestJailCards * 500_000;
  for (const idx of offer.requestProperties) {
    outgoingValue += estimatePropertyValue(state, playerId, idx, diff, 'outgoing', counterpartyId);
  }

  if (outgoingValue === 0) return incomingValue > 0 ? 'accept' : 'reject';
  return incomingValue >= outgoingValue * params.tradeFairnessRatio ? 'accept' : 'reject';
}

export function decideAIAction(state: GameState, playerId: string, now?: number): GameAction | null {
  if (state.phase === 'GAME_OVER') return null;
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return null;

  const diff = player.aiDifficulty ?? 'pintar';
  const params = getDifficultyParams(diff);
  const current = state.players[state.currentPlayerIndex];
  const nowField = now !== undefined ? { now } : {};

  // 1. Auction phase: any active non-passed non-highest bidder can act
  if (state.phase === 'AUCTION' && state.auction) {
    const a = state.auction;
    if (a.passedPlayerIds.includes(playerId) || a.highestBidderId === playerId) {
      return null;
    }
    const minBid = a.highestBidderId === null ? AUCTION_START_BID : a.currentBid + AUCTION_MIN_INCREMENT;
    const valuation = Math.round(
      estimatePropertyValue(state, playerId, a.tileIndex, diff, 'incoming') * params.auctionMultiplier,
    );
    const maxAffordable = Math.max(0, player.cash - Math.floor(params.minCashReserve * 0.5));

    if (minBid <= valuation && minBid <= maxAffordable) {
      return { type: 'PLACE_BID', playerId, amount: minBid, ...nowField };
    }
    return { type: 'PASS_AUCTION', playerId };
  }

  // 2. Trade pending: target responds
  if (state.phase === 'TRADE_PENDING' && state.activeTrade) {
    if (state.activeTrade.toPlayerId !== playerId) return null;
    const verdict = evaluateTradeForAI(state, playerId, state.activeTrade);
    return verdict === 'accept' ? { type: 'ACCEPT_TRADE', playerId } : { type: 'REJECT_TRADE', playerId };
  }

  // 2b. Oligarki: Takeover defense ("Sidang Sengketa")
  if (state.phase === 'AWAITING_TAKEOVER' && state.pendingTakeover) {
    if (state.pendingTakeover.defenderId !== playerId) return null;
    const tk = state.pendingTakeover;
    const tile = BOARD_TILES[tk.tileIndex];
    const hasMonopoly = Boolean(tile.group && ownsFullColorGroup(state, playerId, tile.group));
    const shouldDefend =
      player.cash >= tk.defendCost + (hasMonopoly ? 200_000 : params.minCashReserve) &&
      (hasMonopoly || diff !== 'santai' || tk.defendCost <= (tile.price ?? 0) * 0.65);
    return { type: 'RESPOND_TAKEOVER', playerId, defend: shouldDefend };
  }

  // 2c. Oligarki: Pending Coalition proposal response
  if (state.pendingCoalitionProposal && state.pendingCoalitionProposal.toPlayerId === playerId) {
    const proposer = state.players.find((p) => p.id === state.pendingCoalitionProposal!.fromPlayerId);
    const accept = Boolean(proposer && !proposer.bankrupt && (diff === 'santai' || player.cash <= proposer.cash + 3_000_000));
    return { type: 'RESPOND_COALITION', playerId, accept };
  }

  // 3. Debt resolution: debtor auto-liquidates or declares bankruptcy
  if (state.phase === 'DEBT_RESOLUTION' && state.debt) {
    if (state.debt.debtorId !== playerId) return null;
    if (player.cash >= state.debt.amount) {
      return { type: 'PAY_DEBT', playerId };
    }
    return { type: 'AUTO_LIQUIDATE_DEBT', playerId };
  }

  // 3a-pre. Oligarki: Non-active AI occasionally places Taruhan Netizen (Side Bet) before active player rolls
  if (
    isOligarkiMode(state) &&
    state.phase === 'WAITING_ROLL' &&
    !state.hasRolledThisTurn &&
    current.id !== playerId &&
    diff !== 'santai' &&
    player.cash >= SIDE_BET_STAKE + params.minCashReserve + 2_000_000 &&
    !(state.sideBets ?? []).some((b) => b.bettorId === playerId)
  ) {
    const hash = Math.abs((state.rngSeed ^ (state.turnNumber * 2654435761)) + player.position * 31) % 9;
    if (hash === 0) {
      return { type: 'PLACE_SIDE_BET', playerId, betType: 'pay' };
    }
    if (hash === 1 && diff === 'taipan') {
      return { type: 'PLACE_SIDE_BET', playerId, betType: 'double' };
    }
  }

  // Remaining phases belong to current player only
  if (current.id !== playerId) return null;

  // 3a. Oligarki: Studi Banding (Dadu Magnet ±1)
  if (state.phase === 'AWAITING_MAGNET' && state.pendingMagnetDice) {
    const baseTotal = state.pendingMagnetDice[0] + state.pendingMagnetDice[1];
    let bestShift: -1 | 0 | 1 = 0;
    let bestScore = -Infinity;
    for (const shift of [-1, 0, 1] as const) {
      const target = (player.position + Math.max(1, baseTotal + shift)) % 40;
      const tile = BOARD_TILES[target];
      const prop = state.properties[target];
      let score = 0;
      if (tile.type === 'go_to_jail') score = -2_000_000;
      else if (tile.type === 'tax') score = -(tile.taxAmount ?? 1_000_000);
      else if (tile.type === 'start') score = 2_000_000;
      else if (prop && !prop.ownerId && tile.price) score = player.cash >= tile.price ? 600_000 : -100_000;
      else if (prop && prop.ownerId && prop.ownerId !== playerId) {
        score = -getEffectiveRent(state, target, baseTotal + shift, undefined, player);
      }
      if (score > bestScore) {
        bestScore = score;
        bestShift = shift;
      }
    }
    return { type: 'CHOOSE_MAGNET_SHIFT', playerId, shift: bestShift };
  }

  // 3b. Angklung skill: choose better card from 2 drawn options
  if (state.phase === 'CHOOSE_CARD' && state.pendingCardChoices) {
    const [c1, c2] = state.pendingCardChoices;
    const chosen = scoreCardForAI(c1) >= scoreCardForAI(c2) ? c1 : c2;
    return { type: 'CHOOSE_CARD', playerId, cardId: chosen.id };
  }

  if (state.phase === 'WAITING_ROLL') {
    // Oligarki: Repay Dana Talangan early when cash is genuinely comfortable (strict hysteresis vs TAKE_LOAN < 1M)
    if (
      isOligarkiMode(state) &&
      (player.loanAmount ?? 0) > 0 &&
      (((player.loanLapsLeft ?? 2) <= 1 && player.cash >= (player.loanAmount ?? 0) + 1_200_000) ||
        player.cash >= (player.loanAmount ?? 0) + Math.max(params.minCashReserve, 1_500_000) + 1_000_000)
    ) {
      return { type: 'REPAY_LOAN', playerId };
    }
    // Oligarki: Take emergency Dana Talangan when cash-strapped (pintar/taipan)
    if (
      isOligarkiMode(state) &&
      diff !== 'santai' &&
      (player.loanAmount ?? 0) === 0 &&
      player.cash < 1_000_000 &&
      Object.values(state.properties).some((pr) => pr.ownerId === playerId)
    ) {
      return { type: 'TAKE_LOAN', playerId, amount: 3_000_000 };
    }
    // Oligarki: Ruthless Dirty Tricks before rolling (pintar/taipan)
    if (isOligarkiMode(state) && !state.usedDirtyTrickThisTurn && diff !== 'santai') {
      const curRound = state.roundNumber ?? 1;
      // 1) Sabotage opponent's highest building (Proyek Mangkrak)
      const mangkrakReady = (player.dirtyTrickCooldowns?.proyek_mangkrak ?? 0) <= curRound;
      if (mangkrakReady) {
        const oppBuilding = Object.values(state.properties)
          .filter(
            (pr) =>
              pr.ownerId &&
              pr.ownerId !== playerId &&
              !areInCoalition(state, playerId, pr.ownerId) &&
              pr.houses >= (diff === 'taipan' ? 2 : 3) &&
              !(pr.shieldedUntilRound && curRound <= pr.shieldedUntilRound),
          )
          .sort((a, b) => b.houses - a.houses)[0];
        if (oppBuilding) {
          const cost = getDirtyTrickCost(state, playerId, 'proyek_mangkrak', oppBuilding.ownerId!);
          if (player.cash >= cost + params.minCashReserve) {
            return { type: 'USE_DIRTY_TRICK', playerId, trickId: 'proyek_mangkrak', targetTileIndex: oppBuilding.tileIndex };
          }
        }
      }
      // 2) Kriminalisasi richest unjailed opponent (especially if Target OTT!)
      const krimReady = (player.dirtyTrickCooldowns?.kriminalisasi ?? 0) <= curRound;
      if (krimReady) {
        const victim = state.players
          .filter((p) => p.id !== playerId && !p.bankrupt && !p.inJail && !areInCoalition(state, playerId, p.id))
          .sort((a, b) => ((b.corruption ?? 0) >= 100 ? 1 : 0) - ((a.corruption ?? 0) >= 100 ? 1 : 0) || b.cash - a.cash)[0];
        if (victim && ((victim.corruption ?? 0) >= 100 || (diff === 'taipan' && victim.cash > player.cash + 3_000_000))) {
          const cost = getDirtyTrickCost(state, playerId, 'kriminalisasi', victim.id);
          if (player.cash >= cost + params.minCashReserve) {
            return { type: 'USE_DIRTY_TRICK', playerId, trickId: 'kriminalisasi', targetPlayerId: victim.id };
          }
        }
      }
      // 3) Bekingan Orang Dalam to shield own developed monopoly group against Proyek Mangkrak / Sertifikat Ganda
      const bekinganReady = (player.dirtyTrickCooldowns?.bekingan ?? 0) <= curRound;
      if (bekinganReady) {
        const unshieldedDevelopedGroup = (Object.keys(COLOR_GROUP_TILES) as ColorGroup[]).find((g) => {
          if (!ownsFullColorGroup(state, playerId, g)) return false;
          const tiles = COLOR_GROUP_TILES[g];
          const hasHouses = tiles.some((idx) => (state.properties[idx]?.houses ?? 0) >= 1);
          const alreadyShielded = tiles.every(
            (idx) => (state.properties[idx]?.shieldedUntilRound ?? 0) >= curRound,
          );
          return hasHouses && !alreadyShielded;
        });
        const def = DIRTY_TRICK_DEFS.find((d) => d.id === 'bekingan')!;
        if (unshieldedDevelopedGroup && player.cash >= def.cost + params.minCashReserve + 500_000) {
          return { type: 'USE_DIRTY_TRICK', playerId, trickId: 'bekingan', targetGroup: unshieldedDevelopedGroup };
        }
      }
      // 4) Studi Banding (Dadu Magnet ±1) when approaching lethal opponent rent ahead
      const magnetReady = (player.dirtyTrickCooldowns?.studi_banding ?? 0) <= curRound;
      if (magnetReady && !player.hasMagnetReady && !player.inJail) {
        let dangerAhead = false;
        for (let step = 3; step <= 11; step++) {
          const idx = (player.position + step) % 40;
          const pr = state.properties[idx];
          if (pr?.ownerId && pr.ownerId !== playerId && !areInCoalition(state, playerId, pr.ownerId)) {
            if (getEffectiveRent(state, idx, step, undefined, player) >= 2_000_000) {
              dangerAhead = true;
              break;
            }
          }
        }
        const def = DIRTY_TRICK_DEFS.find((d) => d.id === 'studi_banding')!;
        if (dangerAhead && player.cash >= def.cost + params.minCashReserve) {
          return { type: 'USE_DIRTY_TRICK', playerId, trickId: 'studi_banding' };
        }
      }
      // 5) Revisi Tarif 3x on own monopoly
      const revisiReady = (player.dirtyTrickCooldowns?.revisi_tarif ?? 0) <= curRound;
      if (revisiReady && diff === 'taipan') {
        const myMonopolyGroup = (Object.keys(COLOR_GROUP_TILES) as ColorGroup[]).find((g) =>
          ownsFullColorGroup(state, playerId, g),
        );
        const def = DIRTY_TRICK_DEFS.find((d) => d.id === 'revisi_tarif')!;
        if (myMonopolyGroup && player.cash >= def.cost + params.minCashReserve + 1_000_000) {
          return { type: 'USE_DIRTY_TRICK', playerId, trickId: 'revisi_tarif', targetGroup: myMonopolyGroup };
        }
      }
    }
    if (player.inJail) {
      if (player.freeJailCards > 0) {
        return { type: 'USE_JAIL_CARD', playerId };
      }
      if (player.cash >= JAIL_FINE + params.minCashReserve) {
        return { type: 'PAY_JAIL_FINE', playerId };
      }
    }
    return { type: 'ROLL_DICE', playerId };
  }

  if (state.phase === 'AWAITING_BUY_DECISION' && state.pendingTileIndex !== null) {
    const tile = BOARD_TILES[state.pendingTileIndex];
    const price = tile.price ?? 0;
    const val = estimatePropertyValue(state, playerId, state.pendingTileIndex, diff, 'incoming');
    const canComfortablyBuy = player.cash >= price + (diff === 'santai' ? params.minCashReserve : 400_000);

    if (player.cash >= price && (canComfortablyBuy || val >= price * 1.25)) {
      return { type: 'BUY_PROPERTY', playerId };
    }
    return { type: 'DECLINE_PROPERTY', playerId, ...nowField };
  }

  if (state.phase === 'TURN_END') {
    // Oligarki: Initiate Hostile Takeover ("Sertifikat Ganda") if affordable & high value
    if (isOligarkiMode(state) && state.pendingTakeoverOffer && diff !== 'santai') {
      const offer = state.pendingTakeoverOffer;
      const val = estimatePropertyValue(state, playerId, offer.tileIndex, diff, 'incoming');
      if (player.cash >= offer.offerAmount + params.minCashReserve && (diff === 'taipan' || val >= offer.offerAmount * 0.95)) {
        return { type: 'INITIATE_TAKEOVER', playerId, tileIndex: offer.tileIndex, ...nowField };
      }
    }

    // Oligarki: Betray coalition on its last round if partner is cash-rich!
    if (isOligarkiMode(state) && diff !== 'santai') {
      const coal = getPlayerCoalition(state, playerId);
      if (coal && coal.remainingRounds <= 1) {
        const partnerId = coal.playerIds[0] === playerId ? coal.playerIds[1] : coal.playerIds[0];
        const partner = state.players.find((p) => p.id === partnerId);
        if (partner && partner.cash >= 4_500_000) {
          return { type: 'BETRAY_COALITION', playerId };
        }
      }
      // Or propose a coalition against the net-worth leader (at most once per several logs to prevent re-ask loops)
      const alivePlayers = state.players.filter((p) => !p.bankrupt);
      if (
        !coal &&
        !state.pendingCoalitionProposal &&
        (state.roundNumber ?? 1) >= 4 &&
        alivePlayers.length >= 3 &&
        state.turnNumber % 5 === 0 &&
        !state.logs.slice(-6).some((l) => l.toLowerCase().includes('koalisi'))
      ) {
        const sortedByWealth = [...alivePlayers].sort(
          (a, b) => calculateNetWorth(state, b.id) - calculateNetWorth(state, a.id),
        );
        const leaderId = sortedByWealth[0]?.id;
        if (leaderId && leaderId !== playerId) {
          const candidate = sortedByWealth.find(
            (p) => p.id !== playerId && p.id !== leaderId && !getPlayerCoalition(state, p.id),
          );
          if (candidate) {
            return { type: 'PROPOSE_COALITION', playerId, targetPlayerId: candidate.id };
          }
        }
      }
    }

    // Unmortgage if cash is abundant
    if (player.cash > params.buildThreshold + 1_500_000) {
      const mortgaged = Object.values(state.properties).find(
        (pr) =>
          pr.ownerId === playerId &&
          pr.mortgaged &&
          player.cash >= getUnmortgageCost(BOARD_TILES[pr.tileIndex].price ?? 0) + params.minCashReserve,
      );
      if (mortgaged) {
        return { type: 'UNMORTGAGE_PROPERTY', playerId, tileIndex: mortgaged.tileIndex };
      }
    }

    // Build houses/hotels on monopolies when cash exceeds threshold
    if (player.cash > params.buildThreshold) {
      for (const prop of Object.values(state.properties)) {
        if (prop.ownerId !== playerId) continue;
        const tile = BOARD_TILES[prop.tileIndex];
        if (!tile.group || !tile.houseCost) continue;
        if (!ownsFullColorGroup(state, playerId, tile.group)) continue;
        if (player.cash - tile.houseCost < params.minCashReserve) continue;
        if (canBuildHouse(state, playerId, prop.tileIndex).ok) {
          return { type: 'BUILD_HOUSE', playerId, tileIndex: prop.tileIndex };
        }
      }
    }

    // Propose a monopoly-completing trade (pintar / taipan) once per turn
    if (diff !== 'santai' && state.tradeProposalsThisTurn === 0 && player.cash > params.minCashReserve + 1_500_000) {
      for (const groupTiles of Object.values(COLOR_GROUP_TILES)) {
        // Engine forbids trading any property whose color group still has buildings (e.g. after Oligarki takeover)
        if (groupTiles.some((idx) => (state.properties[idx]?.houses ?? 0) > 0)) continue;
        const ownedByMe = groupTiles.filter((idx) => state.properties[idx]?.ownerId === playerId);
        if (ownedByMe.length !== groupTiles.length - 1) continue;
        const missingIdx = groupTiles.find((idx) => state.properties[idx]?.ownerId !== playerId)!;
        const missingProp = state.properties[missingIdx];
        const ownerId = missingProp?.ownerId;
        if (!ownerId) continue;
        const tile = BOARD_TILES[missingIdx];
        const basePrice = tile.price ?? 1_000_000;
        const effectiveBase = missingProp.mortgaged
          ? Math.max(Math.floor(basePrice * 0.25), basePrice - getUnmortgageCost(basePrice))
          : basePrice;
        const offerCash = Math.min(
          player.cash - params.minCashReserve,
          Math.round(effectiveBase * 2.1),
        );
        if (offerCash >= Math.round(effectiveBase * 1.4)) {
          return {
            type: 'PROPOSE_TRADE',
            playerId,
            toPlayerId: ownerId,
            offerCash,
            offerProperties: [],
            offerJailCards: 0,
            requestCash: 0,
            requestProperties: [missingIdx],
            requestJailCards: 0,
            ...nowField,
          };
        }
      }
    }

    return { type: 'END_TURN', playerId };
  }

  return null;
}
