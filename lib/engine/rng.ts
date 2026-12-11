// Seeded random numbers. Used ONLY for the bowler's execution (a front-foot
// no-ball, a yorker that drifts too wide) and the on-field umpire's call.
// The batter's result never depends on luck: it comes from timing, shot and field.
// Same seed + same inputs = same match, which makes the game testable.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngForDelivery(seed: number, deliveryIndex: number): () => number {
  return mulberry32((seed ^ Math.imul(deliveryIndex + 1, 0x9e3779b1)) >>> 0);
}
