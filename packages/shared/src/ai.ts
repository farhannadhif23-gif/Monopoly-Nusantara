import {
  AUCTION_MIN_INCREMENT,
  AUCTION_START_BID,
  BOARD_TILES,
  COLOR_GROUP_TILES,
  JAIL_FINE,
} from './board.js';
import { canBuildHouse, ownsFullColorGroup } from './engine.js';
import type { AIDifficulty, GameAction, GameState, TradeOffer } from './types.js';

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

function estimatePropertyValue(state: GameState, playerId: string, tileIndex: number, diff: AIDifficulty): number {
  const tile = BOARD_TILES[tileIndex];
  const base = tile.price ?? 0;
  if (base === 0) return 0;

  const params = getDifficultyParams(diff);
  let value = base;

  if (tile.group) {
    const groupTiles = COLOR_GROUP_TILES[tile.group];
    const ownedByMe = groupTiles.filter((idx) => state.properties[idx]?.ownerId === playerId).length;
    const ownedByOthers = groupTiles.filter(
      (idx) => state.properties[idx]?.ownerId && state.properties[idx]?.ownerId !== playerId,
    ).length;

    // Completing a monopoly is hugely valuable
    if (ownedByMe === groupTiles.length - 1) {
      value *= params.monopolyBonus * 1.25;
    } else if (ownedByMe > 0) {
      value *= params.monopolyBonus;
    } else if (ownedByOthers === groupTiles.length - 1 && diff !== 'santai') {
      // Blocking an opponent's monopoly
      value *= 1.3;
    }
  }
  return Math.round(value);
}

export function evaluateTradeForAI(state: GameState, playerId: string, offer: TradeOffer): 'accept' | 'reject' {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 'reject';
  const diff = player.aiDifficulty ?? 'pintar';
  const params = getDifficultyParams(diff);

  let incomingValue = offer.offerCash + offer.offerJailCards * 500_000;
  for (const idx of offer.offerProperties) {
    incomingValue += estimatePropertyValue(state, playerId, idx, diff);
  }

  let outgoingValue = offer.requestCash + offer.requestJailCards * 500_000;
  for (const idx of offer.requestProperties) {
    outgoingValue += estimatePropertyValue(state, playerId, idx, diff);
  }

  if (outgoingValue === 0) return incomingValue > 0 ? 'accept' : 'reject';
  return incomingValue >= outgoingValue * params.tradeFairnessRatio ? 'accept' : 'reject';
}

export function decideAIAction(state: GameState, playerId: string): GameAction | null {
  if (state.phase === 'GAME_OVER') return null;
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return null;

  const diff = player.aiDifficulty ?? 'pintar';
  const params = getDifficultyParams(diff);
  const current = state.players[state.currentPlayerIndex];

  // 1. Auction phase: any active non-passed non-highest bidder can act
  if (state.phase === 'AUCTION' && state.auction) {
    const a = state.auction;
    if (a.passedPlayerIds.includes(playerId) || a.highestBidderId === playerId) {
      return null;
    }
    const minBid = a.highestBidderId === null ? AUCTION_START_BID : a.currentBid + AUCTION_MIN_INCREMENT;
    const valuation = Math.round(
      estimatePropertyValue(state, playerId, a.tileIndex, diff) * params.auctionMultiplier,
    );
    const maxAffordable = Math.max(0, player.cash - Math.floor(params.minCashReserve * 0.5));

    if (minBid <= valuation && minBid <= maxAffordable) {
      return { type: 'PLACE_BID', playerId, amount: minBid };
    }
    return { type: 'PASS_AUCTION', playerId };
  }

  // 2. Trade pending: target responds
  if (state.phase === 'TRADE_PENDING' && state.activeTrade) {
    if (state.activeTrade.toPlayerId !== playerId) return null;
    const verdict = evaluateTradeForAI(state, playerId, state.activeTrade);
    return verdict === 'accept' ? { type: 'ACCEPT_TRADE', playerId } : { type: 'REJECT_TRADE', playerId };
  }

  // 3. Debt resolution: debtor auto-liquidates or declares bankruptcy
  if (state.phase === 'DEBT_RESOLUTION' && state.debt) {
    if (state.debt.debtorId !== playerId) return null;
    if (player.cash >= state.debt.amount) {
      return { type: 'PAY_DEBT', playerId };
    }
    return { type: 'AUTO_LIQUIDATE_DEBT', playerId };
  }

  // Remaining phases belong to current player only
  if (current.id !== playerId) return null;

  if (state.phase === 'WAITING_ROLL') {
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
    const val = estimatePropertyValue(state, playerId, state.pendingTileIndex, diff);
    const canComfortablyBuy = player.cash >= price + (diff === 'santai' ? params.minCashReserve : 400_000);

    if (player.cash >= price && (canComfortablyBuy || val >= price * 1.25)) {
      return { type: 'BUY_PROPERTY', playerId };
    }
    return { type: 'DECLINE_PROPERTY', playerId };
  }

  if (state.phase === 'TURN_END') {
    // Unmortgage if cash is abundant
    if (player.cash > params.buildThreshold + 1_500_000) {
      const mortgaged = Object.values(state.properties).find(
        (pr) => pr.ownerId === playerId && pr.mortgaged && player.cash >= Math.ceil((BOARD_TILES[pr.tileIndex].price ?? 0) * 0.55) + params.minCashReserve,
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
        const ownedByMe = groupTiles.filter((idx) => state.properties[idx]?.ownerId === playerId);
        if (ownedByMe.length !== groupTiles.length - 1) continue;
        const missingIdx = groupTiles.find((idx) => state.properties[idx]?.ownerId !== playerId)!;
        const ownerId = state.properties[missingIdx]?.ownerId;
        if (!ownerId) continue;
        const tile = BOARD_TILES[missingIdx];
        const offerCash = Math.min(
          player.cash - params.minCashReserve,
          Math.round((tile.price ?? 1_000_000) * 2.1),
        );
        if (offerCash >= Math.round((tile.price ?? 0) * 1.4)) {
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
          };
        }
      }
    }

    return { type: 'END_TURN', playerId };
  }

  return null;
}
