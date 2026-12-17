import { DELIVERIES } from './deliveries';
import { angleDiff, FIELD_POSITIONS } from './field';
import type { BallRecord, BowlerType, DeliveryId, Field, ShotInput } from './types';

// Simple controls. The player only picks a side (LEFT / straight / RIGHT) and the
// kind of shot (along the ground, LOFT or DEFEND); this file turns that into the
// exact angle the engine needs. In the TV view the off side is on the LEFT.
// Easy: the game finds the gap and rescues a wrong-side choice.
// Normal: aims at the sensible part of the side you chose.
// Pro: exactly where you pointed.

export type Dir = 'left' | 'straight' | 'right';
export type Kind = 'ground' | 'loft' | 'defend';
export type Assist = 'easy' | 'normal' | 'pro';

const SECTOR: Record<Dir, [number, number]> = { left: [20, 140], straight: [-25, 25], right: [-140, -20] };
const PRO_ANGLE: Record<Dir, number> = { left: 50, straight: 0, right: -50 };

type Range = [number, number];
const overlap = (a: Range, b: Range): Range | null => {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
};

/** Degrees to the nearest fielder in the ring the shot travels through. */
export function gapAt(field: Field, angle: number, lofted: boolean): number {
  let best = 180;
  for (const p of FIELD_POSITIONS) {
    if (!field.includes(p.id) || (lofted ? !p.deep : p.deep)) continue;
    best = Math.min(best, angleDiff(p.angle, angle));
  }
  return best;
}

export function bestAngleIn(ranges: Range[], field: Field, lofted: boolean): number | null {
  let pick: number | null = null, score = -1;
  for (const [lo, hi] of ranges) for (let a = lo; a <= hi; a += 5) {
    const g = gapAt(field, a, lofted);
    if (g > score) { score = g; pick = a; }
  }
  return pick;
}

export interface Aim { angle: number; rescued: boolean }

export function aimFor(dir: Dir, kind: Kind, deliveryId: DeliveryId, field: Field, assist: Assist): Aim {
  if (assist === 'pro') return { angle: PRO_ANGLE[dir], rescued: false };
  const spec = DELIVERIES[deliveryId];
  const lofted = kind === 'loft';
  const sector = SECTOR[dir];
  const inSector = (rs: Range[]) => rs.map((r) => overlap(r, sector)).filter(Boolean) as Range[];
  const best = inSector(spec.best), ok = inSector(spec.ok);
  if (assist === 'normal') {
    const r = best[0] ?? ok[0];
    return { angle: r ? Math.round((r[0] + r[1]) / 2) : Math.round((sector[0] + sector[1]) / 2), rescued: false };
  }
  // Easy: aim at the middle of the right area on the side you chose, but step round
  // a fielder standing right there; if that side is wrong for this ball, turn the
  // shot to where it should go.
  const r = best[0] ?? ok[0];
  if (r) {
    const mid = Math.round((r[0] + r[1]) / 2);
    if (gapAt(field, mid, lofted) >= 14) return { angle: mid, rescued: false };
    return { angle: bestAngleIn(best.length ? best : ok, field, lofted) ?? mid, rescued: false };
  }
  const anywhere = bestAngleIn(spec.best, field, lofted);
  return { angle: anywhere ?? 0, rescued: dir !== 'straight' };
}

export function makeShot(dir: Dir, kind: Kind, deliveryId: DeliveryId, field: Field, assist: Assist, timingErrMs: number): { shot: ShotInput; rescued: boolean } {
  const aim = aimFor(dir, kind, deliveryId, field, assist);
  return { shot: { angle: aim.angle, lofted: kind === 'loft', defend: kind === 'defend', timingErrMs }, rescued: aim.rescued };
}

/** The shot the coach would play to this ball (shown when assistance is on). */
export function recommend(deliveryId: DeliveryId, field: Field): { dir: Dir; kind: Kind; text: string } {
  const spec = DELIVERIES[deliveryId];
  const [lo, hi] = spec.best[0];
  const mid = (lo + hi) / 2;
  const dir: Dir = mid > 20 ? 'left' : mid < -20 ? 'right' : 'straight';
  const angle = bestAngleIn(spec.best, field, true) ?? mid;
  const kind: Kind = spec.loftable && gapAt(field, angle, true) > 14 ? 'loft' : spec.length === 'yorker' ? 'defend' : 'ground';
  const side = dir === 'left' ? 'LEFT (off side)' : dir === 'right' ? 'RIGHT (leg side)' : 'STRAIGHT';
  const how = kind === 'loft' ? ' and LOFT it' : kind === 'defend' ? ' and DEFEND (or dig it out)' : ' along the ground';
  return { dir, kind, text: `${spec.label}: go ${side}${how}` };
}

/** One plain sentence on why a ball went wrong (or right), for the assistance system. */
export function explain(rec: BallRecord, kind: Kind | null, rescued: boolean): string | null {
  const r = rec.result;
  const spec = DELIVERIES[rec.deliveryId];
  if (r.extraType) return null;
  if (rescued && !r.wicket) return 'Assist turned your shot to the right side for that ball.';
  if (!kind) return spec.hitsStumps ? 'You left a ball that was hitting the stumps. Swing at straight balls!' : null;
  if (r.quality === 'miss') return rec.shot && rec.shot.timingErrMs < 0 ? 'Too early: wait until the marker reaches the yellow zone.' : 'Too late: press HIT a little sooner.';
  if (r.quality === 'edge') return rec.shot && rec.shot.timingErrMs < 0 ? 'A bit early, so you got a leading edge.' : 'A bit late, so it took the edge.';
  if (r.wicket === 'caught' && kind === 'loft') return spec.loftable ? 'A fielder was waiting there. Loft into the gaps between the dots.' : `You can't loft a ${spec.label.toLowerCase()} unless your timing is perfect. Keep it on the ground.`;
  if (r.runsOffBat === 0 && r.quality === 'good') return 'Good timing, but straight to a fielder. Try the other side.';
  if (r.quality === 'perfect' && r.runsOffBat >= 4) return 'Perfect timing!';
  return null;
}

// ---------- Bowling ----------

export type BowlType = 'fast' | 'swing' | 'spin' | 'yorker' | 'bouncer' | 'slower';
export type Line = 'off' | 'stumps' | 'leg';
export type Length = 'full' | 'good' | 'short';

export const PACE_TYPES: BowlType[] = ['fast', 'swing', 'yorker', 'bouncer', 'slower'];
export const SPIN_TYPES: BowlType[] = ['spin', 'slower', 'fast'];

export const TYPE_LABEL: Record<BowlType, string> = { fast: 'Fast', swing: 'Swing', spin: 'Spin', yorker: 'Yorker', bouncer: 'Bouncer', slower: 'Slower' };

/** Line, length and type → the delivery the engine bowls. */
export function deliveryFor(bowler: BowlerType, type: BowlType, line: Line, length: Length): DeliveryId {
  if (bowler === 'spin') {
    if (type === 'fast') return 'quicker-ball';
    if (type === 'slower' || length === 'full') return 'flighted';
    return line === 'leg' ? 'quicker-ball' : 'googly';
  }
  switch (type) {
    case 'yorker': return line === 'off' ? 'wide-yorker' : 'yorker';
    case 'bouncer': return 'bouncer';
    case 'slower': return 'slower-ball';
    case 'swing': return 'outswinger';
    case 'spin': return 'slower-ball';
    case 'fast':
    default:
      if (length === 'full') return line === 'off' ? 'wide-yorker' : 'yorker';
      if (length === 'short') return 'short';
      return 'good-length';
  }
}

/** What to bowl to this batter (assistance), based on their weakness and the field. */
export function suggestBowl(bowler: BowlerType, weakVs: DeliveryId[], bouncerUsed: boolean): { type: BowlType; line: Line; length: Length; text: string } {
  const opts: [BowlType, Line, Length][] = bowler === 'spin'
    ? [['spin', 'stumps', 'good'], ['slower', 'stumps', 'full'], ['fast', 'leg', 'full']]
    : [['yorker', 'stumps', 'full'], ['swing', 'off', 'good'], ['bouncer', 'stumps', 'short'], ['slower', 'off', 'good'], ['fast', 'off', 'good']];
  for (const o of opts) {
    const d = deliveryFor(bowler, ...o);
    if (weakVs.includes(d) && !(bouncerUsed && d === 'bouncer')) return { type: o[0], line: o[1], length: o[2], text: `They struggle against the ${DELIVERIES[d].label.toLowerCase()}.` };
  }
  const [t, l, len] = opts[0];
  return { type: t, line: l, length: len, text: bowler === 'spin' ? 'Attack the stumps.' : 'A yorker on the stumps is hard to hit.' };
}

/**
 * Free aiming (arcade): you point at a part of the ground and the shot goes there.
 * Pro: exactly there. Normal: if that's close to a sensible place for this ball,
 * it is pulled onto it. Easy: pulled from further away, and it steps round a
 * fielder standing right in the way.
 */
export function aimAt(angle: number, kind: Kind, deliveryId: DeliveryId, field: Field, assist: Assist): number {
  if (assist === 'pro') return angle;
  const spec = DELIVERIES[deliveryId];
  const lofted = kind === 'loft';
  const ranges = [...spec.best, ...spec.ok];
  let a = angle;
  if (!ranges.some(([lo, hi]) => angle >= lo && angle <= hi)) {
    let best: number | null = null, bd = Infinity;
    for (const [lo, hi] of ranges) { const c = Math.max(lo, Math.min(hi, angle)); const d = Math.abs(c - angle); if (d < bd) { bd = d; best = c; } }
    if (best !== null && bd <= (assist === 'easy' ? 40 : 22)) a = best;
  }
  if (assist === 'easy' && gapAt(field, a, lofted) < 8) {
    let pick = a, score = -1;
    for (let d = -20; d <= 20; d += 5) { const g = gapAt(field, a + d, lofted); if (g > score) { score = g; pick = a + d; } }
    a = pick;
  }
  return a;
}
