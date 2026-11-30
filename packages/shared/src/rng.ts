export interface RngResult<T> {
  value: T;
  nextSeed: number;
}

/** Deterministic Mulberry32 step returning [0, 1) and next integer seed */
export function nextRandom(seed: number): RngResult<number> {
  const nextSeed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(nextSeed ^ (nextSeed >>> 15), 1 | nextSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed };
}

export function nextInt(seed: number, minInclusive: number, maxInclusive: number): RngResult<number> {
  const { value, nextSeed } = nextRandom(seed);
  const range = maxInclusive - minInclusive + 1;
  return { value: minInclusive + Math.floor(value * range), nextSeed };
}

export function shuffleArray<T>(items: readonly T[], seed: number): RngResult<T[]> {
  const arr = [...items];
  let currentSeed = seed;
  for (let i = arr.length - 1; i > 0; i--) {
    const r = nextInt(currentSeed, 0, i);
    currentSeed = r.nextSeed;
    const tmp = arr[i];
    arr[i] = arr[r.value];
    arr[r.value] = tmp;
  }
  return { value: arr, nextSeed: currentSeed };
}
