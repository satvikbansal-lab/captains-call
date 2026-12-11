import type { Field, FieldPositionId, MatchState } from './types';

// Angles: 0 = straight down the ground past the bowler, positive = off side,
// negative = leg side, ±180 = behind the keeper. All batters are right-handed.

export interface FieldPositionSpec {
  id: FieldPositionId;
  label: string;
  angle: number;
  deep: boolean; // outside the 30-yard circle
}

export const FIELD_POSITIONS: FieldPositionSpec[] = [
  { id: 'slip', label: 'Slip', angle: 160, deep: false },
  { id: 'short-third', label: 'Short third', angle: 135, deep: false },
  { id: 'point', label: 'Point', angle: 95, deep: false },
  { id: 'cover', label: 'Cover', angle: 55, deep: false },
  { id: 'mid-off', label: 'Mid-off', angle: 18, deep: false },
  { id: 'mid-on', label: 'Mid-on', angle: -18, deep: false },
  { id: 'midwicket', label: 'Midwicket', angle: -55, deep: false },
  { id: 'square-leg', label: 'Square leg', angle: -85, deep: false },
  { id: 'short-fine', label: 'Short fine leg', angle: -135, deep: false },
  { id: 'leg-slip', label: 'Leg slip', angle: -160, deep: false },
  { id: 'third-man', label: 'Third man', angle: 140, deep: true },
  { id: 'deep-point', label: 'Deep point', angle: 95, deep: true },
  { id: 'deep-cover', label: 'Deep cover', angle: 55, deep: true },
  { id: 'long-off', label: 'Long-off', angle: 15, deep: true },
  { id: 'long-on', label: 'Long-on', angle: -15, deep: true },
  { id: 'deep-midwicket', label: 'Deep midwicket', angle: -50, deep: true },
  { id: 'deep-square', label: 'Deep square leg', angle: -85, deep: true },
  { id: 'fine-leg', label: 'Fine leg', angle: -145, deep: true },
];

export const POSITION_BY_ID = Object.fromEntries(
  FIELD_POSITIONS.map((p) => [p.id, p]),
) as Record<FieldPositionId, FieldPositionSpec>;

/** Leg-side positions behind square (the Law limits these to two fielders). */
export const BEHIND_SQUARE_LEG: FieldPositionId[] = ['short-fine', 'leg-slip', 'fine-leg'];

export function isPowerplayOver(overNumber: number, totalOvers: number): boolean {
  return totalOvers === 20 && overNumber <= 6;
}

/**
 * ICC men's T20I fielding restrictions: at most 2 fielders outside the circle in
 * the powerplay (overs 1-6), at most 5 after it, and one fewer if the fielding
 * side was late starting its final over.
 */
export function maxOutsideFielders(state: Pick<MatchState, 'overNumber' | 'totalOvers' | 'lateFinalOverPenalty'>): number {
  if (isPowerplayOver(state.overNumber, state.totalOvers)) return 2;
  return state.lateFinalOverPenalty ? 4 : 5;
}

export interface FieldCheck {
  ok: boolean;
  problems: string[];
  ruleRefs: string[];
}

export function checkField(
  field: Field,
  state: Pick<MatchState, 'overNumber' | 'totalOvers' | 'lateFinalOverPenalty'>,
): FieldCheck {
  const problems: string[] = [];
  const ruleRefs: string[] = [];
  if (field.length !== 9) problems.push(`needs 9 fielders, has ${field.length}`);
  if (new Set(field).size !== field.length) problems.push('two fielders in the same position');
  const unknown = field.filter((f) => !POSITION_BY_ID[f]);
  if (unknown.length) problems.push(`unknown positions: ${unknown.join(', ')}`);

  const outside = field.filter((f) => POSITION_BY_ID[f]?.deep).length;
  const max = maxOutsideFielders(state);
  if (outside > max) {
    problems.push(`${outside} fielders outside the circle (maximum ${max})`);
    ruleRefs.push(state.lateFinalOverPenalty ? 'slow-over-rate' : 'fielding-restrictions');
  }
  const behind = field.filter((f) => BEHIND_SQUARE_LEG.includes(f)).length;
  if (behind > 2) {
    problems.push(`${behind} fielders behind square on the leg side (maximum 2)`);
    ruleRefs.push('leg-side-behind-square');
  }
  return { ok: problems.length === 0, problems, ruleRefs };
}

/** Moves fielders until the field is legal. Used to repair an AI coach's field. */
export function repairField(
  field: Field,
  state: Pick<MatchState, 'overNumber' | 'totalOvers' | 'lateFinalOverPenalty'>,
): Field {
  const valid = Array.from(new Set(field.filter((f) => POSITION_BY_ID[f])));
  const fallbackOrder: FieldPositionId[] = [
    'mid-off', 'mid-on', 'cover', 'midwicket', 'point', 'square-leg', 'short-third', 'slip', 'short-fine',
  ];
  // Too many behind square on the leg side: bring the extras in front of square.
  const behind = valid.filter((f) => BEHIND_SQUARE_LEG.includes(f));
  while (behind.length > 2) {
    const drop = behind.pop()!;
    valid.splice(valid.indexOf(drop), 1);
  }
  // Too many outside the circle: bring the deep fielders in, last ones first.
  const max = maxOutsideFielders(state);
  const deep = valid.filter((f) => POSITION_BY_ID[f].deep);
  while (deep.length > max) {
    const drop = deep.pop()!;
    valid.splice(valid.indexOf(drop), 1);
  }
  // Fill any gaps with inner-ring fielders.
  for (const f of fallbackOrder) {
    if (valid.length >= 9) break;
    if (valid.includes(f)) continue;
    if (BEHIND_SQUARE_LEG.includes(f) && valid.filter((v) => BEHIND_SQUARE_LEG.includes(v)).length >= 2) continue;
    valid.push(f);
  }
  return valid.slice(0, 9);
}

export function angleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

/** The fielder closest to a shot's direction, if within the given number of degrees. */
export function fielderNear(
  field: Field,
  angle: number,
  opts: { deep?: boolean; within: number },
): FieldPositionId | null {
  let best: FieldPositionId | null = null;
  let bestD = Infinity;
  for (const id of field) {
    const p = POSITION_BY_ID[id];
    if (!p) continue;
    if (opts.deep !== undefined && p.deep !== opts.deep) continue;
    const d = angleDiff(p.angle, angle);
    if (d <= opts.within && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
}
