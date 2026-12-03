// Zero-dependency bridge between UI/store and 3D scene effects
// (keeps Three.js out of the initial HomeScreen/Lobby bundle when GameScene is lazy-loaded)

export interface BuildBurstEvent {
  tileIndex: number;
  isHotel: boolean;
}

export interface CoinBurstEvent {
  tileIndex: number;
  count: number;
}

export interface ConfettiBurstEvent {
  x: number;
  z: number;
  intensity: 'monopoly' | 'victory';
}

const state = {
  trauma: 0,
  fastForwardSeq: 0,
  bursts: [] as BuildBurstEvent[],
  coinBursts: [] as CoinBurstEvent[],
  confettiBursts: [] as ConfettiBurstEvent[],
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

export function triggerFastForwardHops() {
  state.fastForwardSeq++;
}

export function getFastForwardSeq(): number {
  return state.fastForwardSeq;
}

export function triggerBuildBurst(tileIndex: number, isHotel = false) {
  if (prefersReducedMotion()) return;
  state.bursts.push({ tileIndex, isHotel });
}

export function drainBuildBursts(): BuildBurstEvent[] {
  if (state.bursts.length === 0) return [];
  return state.bursts.splice(0, state.bursts.length);
}

export function triggerCoinBurst(tileIndex: number, count = 18) {
  if (prefersReducedMotion()) return;
  state.coinBursts.push({ tileIndex, count });
}

export function drainCoinBursts(): CoinBurstEvent[] {
  if (state.coinBursts.length === 0) return [];
  return state.coinBursts.splice(0, state.coinBursts.length);
}

export function triggerConfetti3D(x = 0, z = 0, intensity: 'monopoly' | 'victory' = 'monopoly') {
  if (prefersReducedMotion()) return;
  state.confettiBursts.push({ x, z, intensity });
}

export function drainConfettiBursts(): ConfettiBurstEvent[] {
  if (state.confettiBursts.length === 0) return [];
  return state.confettiBursts.splice(0, state.confettiBursts.length);
}
