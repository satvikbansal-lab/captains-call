import { DELIVERIES, PACE_DELIVERIES, SPIN_DELIVERIES, timingWindows } from './deliveries';
import { angleDiff, fielderNear, FIELD_POSITIONS, repairField } from './field';
import { bowlBall, eligibleBowlers, startOver } from './match';
import { FIELD_FOR } from './presets';
import { mulberry32 } from './rng';
import type { BallRecord, Bowler, DeliveryId, Field, MatchState, ShotInput } from './types';

// Computer-controlled cricketers. The AI never decides a result directly: it
// chooses a shot (direction, lofted or not, defend or leave) and makes a timing
// error drawn from its skill, and the same rules engine that judges the player
// works out what happens. Skill, aggression and weaknesses make players differ.

export interface AiBatter {
  id: string;
  name: string;
  role: string;
  skill: number; // 0..1: how well they time the ball
  aggression: number; // 0..1: how often they go for big shots
  weakVs: DeliveryId[]; // deliveries they struggle with
}

export function gaussian(rng: () => number): number {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function pickFrom(ranges: [number, number][], rng: () => number): number {
  const [lo, hi] = ranges[Math.floor(rng() * ranges.length)];
  return lo + rng() * (hi - lo);
}

/** How much a gap there is around an angle (degrees to the nearest fielder in that ring). */
function gapScore(field: Field, angle: number, lofted: boolean): number {
  let best = 180;
  for (const p of FIELD_POSITIONS) {
    if (!field.includes(p.id)) continue;
    if (lofted ? !p.deep : p.deep) continue;
    best = Math.min(best, angleDiff(p.angle, angle));
  }
  return best;
}

export interface Situation {
  runsNeeded: number | null; // null when batting first
  ballsLeft: number;
  wicketsInHand: number;
  totalBalls: number;
}

/** Intent for this ball: how aggressive the batter is, given the match situation. */
export function intent(b: AiBatter, s: Situation): number {
  let agg = b.aggression;
  const used = 1 - s.ballsLeft / s.totalBalls;
  if (s.runsNeeded === null) agg += used > 0.75 ? 0.28 : used < 0.3 ? 0.08 : 0;
  else {
    const rrr = (s.runsNeeded / Math.max(1, s.ballsLeft)) * 6;
    agg += rrr > 11 ? 0.4 : rrr > 9 ? 0.25 : rrr < 6 ? -0.15 : 0;
  }
  if (s.wicketsInHand <= 2) agg -= 0.15;
  return Math.max(0, Math.min(1, agg));
}

export function aiShot(
  deliveryId: DeliveryId,
  field: Field,
  batter: AiBatter,
  bowlerKmh: number,
  s: Situation,
  rng: () => number,
): ShotInput | null {
  const spec = DELIVERIES[deliveryId];
  const w = timingWindows(bowlerKmh);
  const agg = intent(batter, s);
  if (spec.line === 'wide-off' && rng() < 0.28 * (1 - agg)) return null; // leaves it
  if (spec.isBouncer && rng() < 0.45 * (1 - agg)) return null; // ducks
  const weak = batter.weakVs.includes(deliveryId);

  if (spec.hitsStumps && rng() < 0.42 - agg * 0.38) {
    return { angle: (rng() - 0.5) * 30, lofted: false, defend: true, timingErrMs: gaussian(rng) * w.good * (1.1 - 0.7 * batter.skill) };
  }
  const lofted = spec.loftable ? rng() < 0.07 + agg * 0.36 : rng() < agg * 0.1;
  // Direction: usually the right shot for the ball; better batters find the gaps.
  const r = rng();
  const pickRange = () => (r < 0.62 ? pickFrom(spec.best, rng) : r < 0.86 ? pickFrom(spec.ok, rng) : -150 + rng() * 300);
  let angle = pickRange();
  if (rng() < batter.skill) {
    for (let i = 0; i < 4; i++) {
      const alt = pickRange();
      if (gapScore(field, alt, lofted) > gapScore(field, angle, lofted)) angle = alt;
    }
  }
  let sigma = w.good * (0.95 - 0.6 * batter.skill) * (weak ? 1.55 : 1) * (lofted ? 1.12 : 1);
  let bias = 0;
  if (spec.deceptive === 'slower') bias -= 75 * (1.1 - batter.skill); // fooled into playing early
  if (spec.deceptive === 'swing-away') sigma *= 1.15;
  return { angle, lofted, timingErrMs: bias + gaussian(rng) * sigma };
}

/** A computer bowler's choice of delivery and field, by phase of the innings. */
export function aiBowlPlan(bowler: Bowler, st: MatchState, rng: () => number): { deliveryId: DeliveryId; field: Field } {
  const totalBalls = st.totalOvers * 6;
  const powerplay = st.totalOvers === 20 && st.overNumber <= 6;
  const death = st.overNumber > st.totalOvers - 4 || st.ballsLeft <= 18;
  let weights: [DeliveryId, number][];
  if (bowler.type === 'spin') {
    weights = [['flighted', 0.45], ['googly', 0.3], ['quicker-ball', 0.25]];
  } else if (death) {
    weights = [['yorker', 0.32], ['wide-yorker', 0.24], ['slower-ball', 0.16], ['bouncer', 0.1], ['good-length', 0.1], ['short', 0.08]];
  } else if (powerplay || st.ballsLeft > totalBalls * 0.7) {
    weights = [['good-length', 0.3], ['outswinger', 0.25], ['short', 0.14], ['yorker', 0.1], ['bouncer', 0.1], ['slower-ball', 0.11]];
  } else {
    weights = [['good-length', 0.3], ['slower-ball', 0.2], ['outswinger', 0.15], ['short', 0.13], ['yorker', 0.12], ['bouncer', 0.1]];
  }
  const allowed = bowler.type === 'spin' ? SPIN_DELIVERIES : PACE_DELIVERIES;
  weights = weights.filter(([d]) => allowed.includes(d) && !(DELIVERIES[d].isBouncer && st.bouncersThisOver >= 1));
  const total = weights.reduce((a, [, w]) => a + w, 0);
  let x = rng() * total;
  let deliveryId = weights[0][0];
  for (const [d, wt] of weights) { if ((x -= wt) <= 0) { deliveryId = d; break; } }
  return { deliveryId, field: repairField(FIELD_FOR[deliveryId], st) };
}

/** Picks who bowls the next over: best bowlers at the death, spin in the middle. */
export function aiPickBowler(st: MatchState): string {
  const options = eligibleBowlers(st);
  const death = st.overNumber > st.totalOvers - 4;
  const middle = !death && st.overNumber > 6;
  const score = (b: Bowler) => b.kmh / 10 + (b.enforcer ? (death ? 6 : -2) : 0) + (b.type === 'spin' ? (middle ? 5 : -4) : 0) + b.oversLeft * 0.5;
  return options.sort((a, b) => score(b) - score(a))[0].id;
}

/**
 * Plays one ball between two computer sides (or the player's team when the player
 * isn't involved). Uses the same rules engine as a ball the player faces.
 */
export function simulateBall(
  st: MatchState,
  batters: Record<string, AiBatter>,
  opts: { pickBowler?: (st: MatchState) => string } = {},
): { state: MatchState; record: BallRecord } {
  let s = st;
  if (!s.currentBowlerId) s = startOver(s, (opts.pickBowler ?? aiPickBowler)(s));
  const rng = mulberry32((s.seed ^ Math.imul(s.deliveries + 7, 0x85ebca6b)) >>> 0);
  const bowler = s.bowlers.find((b) => b.id === s.currentBowlerId)!;
  const plan = aiBowlPlan(bowler, s, rng);
  const batter = batters[s.strikerId] ?? { id: s.strikerId, name: s.strikerId, role: 'bat', skill: 0.4, aggression: 0.4, weakVs: [] };
  const situation: Situation = {
    runsNeeded: s.target === null ? null : s.target - s.runs,
    ballsLeft: s.ballsLeft,
    wicketsInHand: s.wicketsInHand,
    totalBalls: s.totalOvers * 6,
  };
  const shot = aiShot(plan.deliveryId, plan.field, batter, bowler.kmh, situation, rng);
  return bowlBall(s, { deliveryId: plan.deliveryId, field: plan.field, shot });
}

export { fielderNear };
