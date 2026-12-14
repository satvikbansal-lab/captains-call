import type { BowlerType, DeliveryId } from './types';

// Each delivery says which shots suit it. Angles use the same convention as the
// field: 0 = straight, positive = off side, negative = leg side.

type Range = [number, number];

export interface DeliverySpec {
  id: DeliveryId;
  label: string;
  bowler: BowlerType;
  length: 'yorker' | 'full' | 'good' | 'short' | 'bouncer';
  line: 'stumps' | 'off' | 'wide-off' | 'pads';
  /** Multiplier on the bowler's speed (a slower ball is ~0.72). */
  speedFactor: number;
  /** Slower ball / googly: the ball looks normal early, then changes late. */
  deceptive?: 'slower' | 'turn-in' | 'swing-away';
  /** Would it hit the stumps if the batter missed? */
  hitsStumps: boolean;
  /** Pitched outside leg stump: never LBW. */
  pitchedOutsideLeg?: boolean;
  isBouncer?: boolean;
  /** Shot directions that suit this ball best and acceptably. */
  best: Range[];
  ok: Range[];
  /** Can it be hit in the air safely? If false, a lofted shot needs perfect timing. */
  loftable: boolean;
  /** Chance the bowler's execution drifts too wide or too high (a wide if the batter leaves it). */
  wideRisk: number;
  short: string; // one-line description shown to the player after the ball
}

export const DELIVERIES: Record<DeliveryId, DeliverySpec> = {
  yorker: {
    id: 'yorker', label: 'Yorker', bowler: 'pace', length: 'yorker', line: 'stumps', speedFactor: 1,
    hitsStumps: true, best: [[-25, 25]], ok: [[-60, 60]], loftable: false, wideRisk: 0,
    short: 'Full and straight at the base of the stumps',
  },
  'wide-yorker': {
    id: 'wide-yorker', label: 'Wide yorker', bowler: 'pace', length: 'yorker', line: 'wide-off', speedFactor: 1,
    hitsStumps: false, best: [[90, 145]], ok: [[40, 90]], loftable: false, wideRisk: 0.15,
    short: 'Full and wide outside off stump',
  },
  'good-length': {
    id: 'good-length', label: 'Good length', bowler: 'pace', length: 'good', line: 'off', speedFactor: 1,
    hitsStumps: true, best: [[0, 60]], ok: [[-35, 0], [60, 100]], loftable: true, wideRisk: 0.02,
    short: 'Hard length on off stump',
  },
  short: {
    id: 'short', label: 'Short ball', bowler: 'pace', length: 'short', line: 'stumps', speedFactor: 1,
    hitsStumps: false, best: [[-110, -50]], ok: [[-50, -20], [60, 105]], loftable: true, wideRisk: 0.02,
    short: 'Back of a length into the body',
  },
  bouncer: {
    id: 'bouncer', label: 'Bouncer', bowler: 'pace', length: 'bouncer', line: 'stumps', speedFactor: 1,
    hitsStumps: false, isBouncer: true, best: [[-125, -70]], ok: [[-70, -45]], loftable: true, wideRisk: 0.08,
    short: 'Bouncer at the head',
  },
  'slower-ball': {
    id: 'slower-ball', label: 'Slower ball', bowler: 'pace', length: 'good', line: 'off', speedFactor: 0.72,
    deceptive: 'slower', hitsStumps: true, best: [[-60, 5]], ok: [[5, 60]], loftable: true, wideRisk: 0.03,
    short: 'Off-cutter, much slower than it looked',
  },
  flighted: {
    id: 'flighted', label: 'Flighted', bowler: 'spin', length: 'full', line: 'stumps', speedFactor: 1,
    hitsStumps: true, best: [[-70, 20]], ok: [[20, 60]], loftable: true, wideRisk: 0.02,
    short: 'Tossed up, inviting the big shot',
  },
  googly: {
    id: 'googly', label: 'Googly', bowler: 'spin', length: 'good', line: 'stumps', speedFactor: 1,
    deceptive: 'turn-in', hitsStumps: true, best: [[-75, -20]], ok: [[-20, 15]], loftable: true, wideRisk: 0.02,
    short: 'The wrong-un, turning back into the batter',
  },
  outswinger: {
    id: 'outswinger', label: 'Outswinger', bowler: 'pace', length: 'good', line: 'off', speedFactor: 0.97,
    deceptive: 'swing-away', hitsStumps: false, best: [[-10, 30]], ok: [[30, 70]], loftable: false, wideRisk: 0.04,
    short: 'Swinging late away from the bat',
  },
  'quicker-ball': {
    id: 'quicker-ball', label: 'Quicker ball', bowler: 'spin', length: 'full', line: 'pads', speedFactor: 1.15,
    hitsStumps: false, pitchedOutsideLeg: true, best: [[-80, -25]], ok: [[-25, 15]], loftable: false, wideRisk: 0.04,
    short: 'Fired in flat at the pads',
  },
};

export const PACE_DELIVERIES = Object.values(DELIVERIES).filter((d) => d.bowler === 'pace').map((d) => d.id);
export const SPIN_DELIVERIES = Object.values(DELIVERIES).filter((d) => d.bowler === 'spin').map((d) => d.id);

function inRanges(angle: number, ranges: Range[]): boolean {
  return ranges.some(([lo, hi]) => angle >= lo && angle <= hi);
}

export type Suitability = 'best' | 'ok' | 'bad';

export function shotSuitability(spec: DeliverySpec, angle: number, lofted: boolean, perfect: boolean): Suitability {
  let s: Suitability = inRanges(angle, spec.best) ? 'best' : inRanges(angle, spec.ok) ? 'ok' : 'bad';
  // Lofting a ball that can't be lofted only works with perfect timing.
  if (lofted && !spec.loftable && s !== 'bad') s = perfect ? 'ok' : 'bad';
  return s;
}

/** Ball speed in km/h after the delivery's speed factor. */
export function deliverySpeed(bowlerKmh: number, spec: DeliverySpec): number {
  return Math.round(bowlerKmh * spec.speedFactor);
}

/**
 * Timing windows in ms. Faster balls give less time. Crowd Momentum widens them.
 * Based on the speed the batter judges from the run-up (the bowler's normal pace),
 * which is what makes a slower ball dangerous.
 */
export function timingWindows(bowlerKmh: number, momentum = false, windowScale = 1) {
  const scale = Math.pow(140 / bowlerKmh, 0.7) * (momentum ? 1.3 : 1) * windowScale;
  return { perfect: 55 * scale, good: 120 * scale, edge: 185 * scale };
}

/** How long the ball takes from release to bat, in ms, for the animation. */
export function flightTimeMs(bowlerKmh: number, spec: DeliverySpec): number {
  // 20 m pitch; scaled up so a human can react (game time, not real time).
  const real = 20 / ((bowlerKmh * spec.speedFactor) / 3.6);
  return Math.round(real * 1000 * 1.9);
}
