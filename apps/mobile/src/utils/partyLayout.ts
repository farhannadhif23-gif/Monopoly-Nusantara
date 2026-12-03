import type { GameState, PlayerState } from '@monopoli/shared';
import type { PlayType } from '../store/gameStore';

export type PartyCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

/**
 * Maps player index (0..3) to its physical corner in Landscape 2+2 Tabletop mode:
 * - 2 players: P1 bottom-left (0°), P2 top-left (180°) facing each other
 * - 3 players: P1 bottom-left (0°), P2 bottom-right (0°), P3 top-left (180°)
 * - 4 players: P1 bottom-left (0°), P2 bottom-right (0°), P3 top-left (180°), P4 top-right (180°)
 */
export function getPlayerCorner(playerIndex: number, totalPlayers: number): PartyCorner {
  if (totalPlayers <= 2) {
    return playerIndex === 0 ? 'bottom-left' : 'top-left';
  }
  switch (playerIndex) {
    case 0:
      return 'bottom-left';
    case 1:
      return 'bottom-right';
    case 2:
      return 'top-left';
    default:
      return 'top-right';
  }
}

export function isTopPartySeat(playerIndex: number, totalPlayers: number): boolean {
  const corner = getPlayerCorner(playerIndex, totalPlayers);
  return corner === 'top-left' || corner === 'top-right';
}

export function getPlayerRotationDeg(
  playType: PlayType,
  gameState: GameState | null,
  playerId: string | null | undefined,
): 0 | 180 {
  if (playType !== 'party_local' || !gameState || !playerId) return 0;
  const idx = gameState.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return 0;
  return isTopPartySeat(idx, gameState.players.length) ? 180 : 0;
}

/**
 * Determines whether the local device may control a given player's actions.
 * In 'party_local' mode, every non-AI, non-bankrupt human slot is locally controlled.
 */
export function isLocalHumanControlled(
  playType: PlayType,
  player: PlayerState | null | undefined,
  myPlayerId: string,
): boolean {
  if (!player || player.isAI || player.bankrupt) return false;
  if (playType === 'party_local') return true;
  return player.id === myPlayerId;
}
