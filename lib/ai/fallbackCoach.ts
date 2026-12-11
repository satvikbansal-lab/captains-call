import { DELIVERIES, PACE_DELIVERIES, SPIN_DELIVERIES } from '@/lib/engine/deliveries';
import { POSITION_BY_ID, repairField } from '@/lib/engine/field';
import type { PlayHistory } from '@/lib/engine/match';
import type { Bowler, DeliveryId, Field, FieldPositionId } from '@/lib/engine/types';
import { RIVALS, type RivalTeam } from '@/lib/data/teams';

// The rule-based rival coach. Used when no API key is set, or when the AI call
// fails or is too slow. It still reads the player's history, so it adapts too.

export interface CoachRequest {
  rivalId: RivalTeam['id'];
  level: number;
  needBowler: boolean;
  eligibleBowlerIds: string[];
  currentBowlerId: string | null;
  overNumber: number;
  totalOvers: number;
  legalBallsThisOver: number;
  runsNeeded: number;
  ballsLeft: number;
  wicketsInHand: number;
  freeHit: boolean;
  bouncersThisOver: number;
  lateFinalOverPenalty: boolean;
  grudge: number;
  ballIndex: number;
  history: PlayHistory;
  wantSledge: boolean;
}

export interface CoachPlan {
  bowlerId: string;
  deliveryId: DeliveryId;
  field: Field;
  reason: string;
  sledge?: string;
  source: 'ai' | 'rules';
  retrieved: string[];
  repaired?: string;
}

const FIELD_FOR: Record<DeliveryId, Field> = {
  yorker: ['long-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man', 'cover', 'point', 'mid-off', 'short-fine'],
  'wide-yorker': ['third-man', 'deep-point', 'deep-cover', 'long-off', 'deep-midwicket', 'short-third', 'point', 'cover', 'mid-on'],
  'good-length': ['long-off', 'long-on', 'deep-midwicket', 'deep-cover', 'third-man', 'point', 'mid-off', 'square-leg', 'short-fine'],
  short: ['deep-square', 'fine-leg', 'deep-midwicket', 'long-on', 'third-man', 'point', 'cover', 'mid-off', 'short-fine'],
  bouncer: ['deep-square', 'fine-leg', 'deep-midwicket', 'long-on', 'third-man', 'point', 'cover', 'mid-off', 'short-fine'],
  'slower-ball': ['long-off', 'long-on', 'deep-midwicket', 'deep-cover', 'deep-square', 'point', 'mid-off', 'mid-on', 'short-fine'],
  flighted: ['long-on', 'long-off', 'deep-midwicket', 'deep-square', 'deep-cover', 'point', 'cover', 'mid-off', 'short-fine'],
  googly: ['deep-midwicket', 'deep-square', 'long-on', 'long-off', 'deep-cover', 'midwicket', 'cover', 'point', 'short-fine'],
  'quicker-ball': ['deep-square', 'deep-midwicket', 'long-on', 'fine-leg', 'deep-cover', 'midwicket', 'cover', 'mid-off', 'point'],
};

const ZONE_DEEP: Record<string, FieldPositionId> = {
  straight: 'long-on', cover: 'deep-cover', point: 'deep-point', 'behind point': 'third-man',
  midwicket: 'deep-midwicket', 'square leg': 'deep-square', 'fine leg': 'fine-leg',
};

function pickBowler(req: CoachRequest, team: RivalTeam): Bowler {
  const eligible = team.bowlers.filter((b) => req.eligibleBowlerIds.includes(b.id));
  const h = req.history;
  const oversLeft = Math.ceil(req.ballsLeft / 6);
  const score = (b: Bowler) => {
    let s = b.kmh / 10;
    if (b.enforcer) s += h.lateAgainstPaceShare > 0.3 ? 6 : 0;
    if (b.enforcer && oversLeft > 1 && req.eligibleBowlerIds.length > 1) s -= 4; // save the best for the last over
    if (b.type === 'spin') s += h.earlyCount > h.lateCount + 1 ? 8 : -3;
    if (req.runsNeeded <= 8 && b.type === 'spin') s -= 4;
    return s;
  };
  return eligible.sort((a, b) => score(b) - score(a))[0];
}

function pickDelivery(req: CoachRequest, team: RivalTeam, bowler: Bowler): { id: DeliveryId; reason: string } {
  const h = req.history;
  const nick = team.coach.nickname;
  const options = bowler.type === 'pace' ? PACE_DELIVERIES : SPIN_DELIVERIES;
  const bouncerOk = req.bouncersThisOver === 0;
  const fav = h.favouriteZones[0];

  if (bowler.type === 'spin') {
    if (h.earlyCount > h.lateCount) return { id: 'googly', reason: 'You are committing early, so the googly turns back into you.' };
    if (fav === 'cover' || fav === 'point') return { id: 'googly', reason: `You favour the off side; the googly cramps you.` };
    return { id: req.ballIndex % 2 ? 'flighted' : 'quicker-ball', reason: 'Mixing flight and pace to break your rhythm.' };
  }
  if (req.freeHit) return { id: 'wide-yorker', reason: 'Free hit: the hardest ball to hit for six is the wide yorker.' };
  if (h.lateAgainstPaceShare > 0.4) return { id: 'yorker', reason: 'You are late against pace. Full and fast at the stumps.' };
  if (h.earlyCount >= h.lateCount + 2) return { id: 'slower-ball', reason: 'You are swinging early. Take the pace off.' };
  if (fav === 'straight') return { id: 'wide-yorker', reason: 'You hit straight; we take that away with width.' };
  if ((fav === 'midwicket' || fav === 'square leg') && bouncerOk) return { id: 'bouncer', reason: 'You love the leg side. Try pulling this at 145.' };

  // Each coach has a style when there is no clear weakness yet.
  const rotations: Record<string, DeliveryId[]> = {
    'Ice Cold': ['wide-yorker', 'good-length', 'yorker', 'wide-yorker', 'slower-ball', 'yorker'],
    'The Showman': ['bouncer', 'slower-ball', 'yorker', 'short', 'slower-ball', 'wide-yorker'],
    'The Professor': ['yorker', 'wide-yorker', 'slower-ball', 'good-length', 'yorker', 'bouncer'],
  };
  let id = rotations[nick][req.ballIndex % 6];
  if (DELIVERIES[id].isBouncer && !bouncerOk) id = 'yorker';
  if (!options.includes(id)) id = options[0];
  return { id, reason: `No clear weakness yet, so stick to the plan: ${DELIVERIES[id].label.toLowerCase()}.` };
}

function pickField(req: CoachRequest, deliveryId: DeliveryId): { field: Field; repaired?: string } {
  let field = [...FIELD_FOR[deliveryId]];
  // Put a deep fielder where the player hits most, if there isn't one there.
  const fav = req.history.favouriteZones[0];
  const want = fav ? ZONE_DEEP[fav] : undefined;
  if (want && !field.includes(want)) {
    const inner = field.findIndex((f) => !POSITION_BY_ID[f].deep && f !== 'short-fine');
    const deepIdx = field.findIndex((f) => POSITION_BY_ID[f].deep && !req.history.favouriteZones.some((z) => ZONE_DEEP[z] === f));
    if (deepIdx >= 0) field[deepIdx] = want;
    else if (inner >= 0) field[inner] = want;
  }
  const state = { overNumber: req.overNumber, totalOvers: req.totalOvers, lateFinalOverPenalty: req.lateFinalOverPenalty };
  const fixed = repairField(field, state);
  const changed = fixed.join() !== field.join();
  field = fixed;
  return { field, repaired: changed ? 'Field adjusted to obey the fielding restrictions.' : undefined };
}

export function ruleBasedCoach(req: CoachRequest): CoachPlan {
  const team = RIVALS[req.rivalId];
  const bowler = req.needBowler || !req.currentBowlerId
    ? pickBowler(req, team)
    : team.bowlers.find((b) => b.id === req.currentBowlerId)!;
  const d = pickDelivery(req, team, bowler);
  const f = pickField(req, d.id);
  const sledge = req.wantSledge && bowler.enforcer ? team.coach.sledges[req.ballIndex % team.coach.sledges.length] : undefined;
  return {
    bowlerId: bowler.id,
    deliveryId: d.id,
    field: f.field,
    reason: d.reason,
    sledge,
    source: 'rules',
    retrieved: [],
    repaired: f.repaired,
  };
}
