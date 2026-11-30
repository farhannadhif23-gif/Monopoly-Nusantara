export interface TileTransform {
  index: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotationY: number;
  side: 'bottom' | 'left' | 'top' | 'right' | 'corner';
}

export const TILE_WIDTH = 1.05;
export const TILE_DEPTH = 1.65;
export const CORNER_SIZE = 1.65;
export const TOKEN_REST_Y = 0.12;
export const JAIL_CELL_OFFSET = { x: 0.27, z: -0.27 } as const;

// 9 regular tiles + 2 corners per side:
// Total board span = 9 * 1.05 + 2 * 1.65 = 12.75
export const BOARD_SPAN = 9 * TILE_WIDTH + 2 * CORNER_SIZE;
export const HALF_BOARD = BOARD_SPAN / 2;
const EDGE_CENTER = HALF_BOARD - CORNER_SIZE / 2; // 5.55

export const TILE_TRANSFORMS: TileTransform[] = Array.from({ length: 40 }, (_, index) => {
  if (index === 0) {
    return { index, x: EDGE_CENTER, z: EDGE_CENTER, width: CORNER_SIZE, depth: CORNER_SIZE, rotationY: 0, side: 'corner' };
  }
  if (index === 10) {
    return { index, x: -EDGE_CENTER, z: EDGE_CENTER, width: CORNER_SIZE, depth: CORNER_SIZE, rotationY: 0, side: 'corner' };
  }
  if (index === 20) {
    return { index, x: -EDGE_CENTER, z: -EDGE_CENTER, width: CORNER_SIZE, depth: CORNER_SIZE, rotationY: 0, side: 'corner' };
  }
  if (index === 30) {
    return { index, x: EDGE_CENTER, z: -EDGE_CENTER, width: CORNER_SIZE, depth: CORNER_SIZE, rotationY: 0, side: 'corner' };
  }

  // Bottom row: 1..9 (right to left)
  if (index > 0 && index < 10) {
    const offset = 5 - index; // +4 to -4
    return {
      index,
      x: offset * TILE_WIDTH,
      z: EDGE_CENTER,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotationY: 0,
      side: 'bottom',
    };
  }

  // Left column: 11..19 (bottom to top)
  if (index > 10 && index < 20) {
    const step = index - 10; // 1..9
    const offset = 5 - step; // +4 to -4
    return {
      index,
      x: -EDGE_CENTER,
      z: offset * TILE_WIDTH,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotationY: -Math.PI / 2,
      side: 'left',
    };
  }

  // Top row: 21..29 (left to right)
  if (index > 20 && index < 30) {
    const step = index - 20;
    const offset = step - 5; // -4 to +4
    return {
      index,
      x: offset * TILE_WIDTH,
      z: -EDGE_CENTER,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotationY: Math.PI,
      side: 'top',
    };
  }

  // Right column: 31..39 (top to bottom)
  const step = index - 30;
  const offset = step - 5; // -4 to +4
  return {
    index,
    x: EDGE_CENTER,
    z: offset * TILE_WIDTH,
    width: TILE_WIDTH,
    depth: TILE_DEPTH,
    rotationY: Math.PI / 2,
    side: 'right',
  };
});

export function getTokenSlotPosition(
  tileIndex: number,
  slotIndex: number,
  totalOnTile: number,
  inJail?: boolean,
): [number, number, number] {
  const t = TILE_TRANSFORMS[tileIndex];

  if (tileIndex === 10 && inJail !== undefined) {
    if (inJail) {
      const spread = totalOnTile > 1 ? 0.16 : 0;
      const angle = (slotIndex / Math.max(1, totalOnTile)) * Math.PI * 2;
      return [
        t.x + JAIL_CELL_OFFSET.x + Math.cos(angle) * spread,
        TOKEN_REST_Y,
        t.z + JAIL_CELL_OFFSET.z + Math.sin(angle) * spread,
      ];
    }
    const visitorSlots: Array<[number, number]> = [
      [-0.52, 0.54],
      [-0.08, 0.54],
      [-0.54, 0.12],
      [0.36, 0.54],
    ];
    const [ox, oz] = visitorSlots[slotIndex % visitorSlots.length];
    return [t.x + ox, TOKEN_REST_Y, t.z + oz];
  }

  const spread = totalOnTile > 1 ? 0.27 : 0;
  const angle = (slotIndex / Math.max(1, totalOnTile)) * Math.PI * 2 + Math.PI / 4;
  return [t.x + Math.cos(angle) * spread, TOKEN_REST_Y, t.z + Math.sin(angle) * spread];
}
