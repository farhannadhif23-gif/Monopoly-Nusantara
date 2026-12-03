// Zero-dependency bridge between UI/store and 3D scene effects
// (keeps Three.js out of the initial HomeScreen/Lobby bundle when GameScene is lazy-loaded)

export interface BuildBurstEvent {
  tileIndex: number;
  isHotel: boolean;
}

const state = {
  trauma: 0,
  bursts: [] as BuildBurstEvent[],
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function addCameraTrauma(amount: number) {
  if (prefersReducedMotion()) return;
  state.trauma = Math.min(1, state.trauma + Math.max(0, amount));
}

export function getCameraTrauma(): number {
  return state.trauma;
}

export function decayCameraTrauma(dt: number, rate = 1.65) {
  state.trauma = Math.max(0, state.trauma - dt * rate);
}

export function triggerBuildBurst(tileIndex: number, isHotel = false) {
  if (prefersReducedMotion()) return;
  state.bursts.push({ tileIndex, isHotel });
}

export function drainBuildBursts(): BuildBurstEvent[] {
  if (state.bursts.length === 0) return [];
  return state.bursts.splice(0, state.bursts.length);
}
