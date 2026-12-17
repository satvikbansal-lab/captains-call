import { DELIVERIES, shotSuitability, timingWindows } from './deliveries';
import { checkField, fielderNear, POSITION_BY_ID } from './field';
import { rngForDelivery } from './rng';
import type {
  BallRecord, BallResult, Batter, Bowler, DeliveryId, Field, MatchState, ShotInput,
} from './types';

export interface MatchConfig {
  seed: number;
  target: number | null;
  ballsLeft: number;
  wicketsInHand: number;
  startOver: number; // e.g. 19 for "last two overs"
  totalOvers?: number; // 20 (T20) or 1 (Super Over)
  bowlers: Bowler[];
  batters: Batter[]; // first two are at the crease, rest in batting order
  reviews?: number;
}

export function createMatch(c: MatchConfig): MatchState {
  return {
    seed: c.seed,
    target: c.target,
    runs: 0,
    wicketsInHand: c.wicketsInHand,
    ballsLeft: c.ballsLeft,
    overNumber: c.startOver,
    legalBallsThisOver: 0,
    totalOvers: c.totalOvers ?? 20,
    currentBowlerId: null,
    lastOverBowlerId: null,
    bowlers: c.bowlers.map((b) => ({ ...b })),
    bouncersThisOver: 0,
    freeHit: false,
    strikerId: c.batters[0].id,
    nonStrikerId: c.batters[1].id,
    battingQueue: c.batters.slice(2).map((b) => b.id),
    batters: c.batters,
    reviewsLeft: c.reviews ?? 1,
    pendingReview: false,
    lateFinalOverPenalty: false,
    deliveries: 0,
    log: [],
    status: 'live',
  };
}

export function runsNeeded(s: MatchState): number {
  return s.target === null ? 0 : Math.max(0, s.target - s.runs);
}

/** Bowlers who may bowl the next over: overs left in their quota, and not the previous over's bowler. */
export function eligibleBowlers(s: MatchState): Bowler[] {
  return s.bowlers.filter((b) => b.oversLeft > 0 && b.id !== s.lastOverBowlerId);
}

export function startOver(s: MatchState, bowlerId: string): MatchState {
  const ok = eligibleBowlers(s).find((b) => b.id === bowlerId);
  if (!ok) throw new Error(`${bowlerId} cannot bowl this over (quota used, or bowled the previous over)`);
  return { ...s, currentBowlerId: bowlerId, bouncersThisOver: 0, legalBallsThisOver: 0 };
}

export interface BallInput {
  deliveryId: DeliveryId;
  field: Field;
  shot: ShotInput | null; // null = the batter left it / didn't swing
  momentum?: boolean; // Crowd Momentum power-up active
  grudge?: number; // rival grudge: makes the enforcer more erratic
  /** Difficulty and form: wider (>1) or narrower (<1) timing windows. */
  windowScale?: number;
  /** How far fielders reach (1 = normal, <1 = slower fielders, bigger gaps). */
  fieldReach?: number;
  /** Good timing with a lofted shot that suits the ball can also clear the rope. */
  powerSix?: boolean;
}

/** Works out what happens off the bat. Pure skill: no randomness here. */
export function shotOutcome(
  deliveryId: DeliveryId,
  field: Field,
  shot: ShotInput | null,
  bowlerKmh: number,
  momentum = false,
  windowScale = 1,
  opts: { reach?: number; powerSix?: boolean } = {},
): BallResult {
  const R = opts.reach ?? 1;
  const spec = DELIVERIES[deliveryId];
  const w = timingWindows(bowlerKmh, momentum, windowScale);
  const base = { runsOffBat: 0, extras: 0, ruleRefs: [] as string[] };

  const missed = (swung: boolean): BallResult => {
    if (spec.hitsStumps && spec.length === 'yorker') {
      return { ...base, wicket: 'bowled', quality: swung ? 'miss' : 'left', description: 'Bowled! The yorker crashes into the stumps.' };
    }
    if (spec.hitsStumps) {
      return {
        ...base, quality: swung ? 'miss' : 'left',
        lbw: { onFieldOut: true, trackingOut: true, reason: 'Pitched in line, hit in line, hitting the stumps.' },
        description: 'Struck on the pad in front of the stumps. Big appeal!', ruleRefs: ['lbw'],
      };
    }
    if (spec.pitchedOutsideLeg) {
      return {
        ...base, quality: swung ? 'miss' : 'left',
        lbw: { onFieldOut: true, trackingOut: false, reason: 'Pitched outside leg stump, so it cannot be LBW.' },
        description: 'Hit on the pad. They appeal...', ruleRefs: ['lbw'],
      };
    }
    return { ...base, quality: swung ? 'miss' : 'left', description: swung ? 'Swing and a miss. Dot ball.' : 'Left alone. Dot ball.' };
  };

  if (!shot) return missed(false);

  const err = shot.timingErrMs;
  const a = Math.abs(err);
  if (a > w.edge) return missed(true);
  const quality: BallResult['quality'] = a <= w.perfect ? 'perfect' : a <= w.good ? 'good' : 'edge';

  if (shot.defend) {
    // A forward defensive: soft hands, the ball dies in front of the bat.
    if (quality === 'edge') {
      if (err > 0 && (spec.line === 'off' || spec.line === 'wide-off') && spec.bowler === 'pace') {
        return { ...base, quality, wicket: 'caught behind', fielder: 'keeper', description: 'Pushed at it, thin edge... taken by the keeper!' };
      }
      if (err > 0 && spec.hitsStumps && a > (w.good + w.edge) / 2) {
        return { ...base, quality, wicket: 'bowled', description: 'Late on the defence. It sneaks through and hits the stumps!' };
      }
      return { ...base, quality, runsOffBat: 0, description: 'Defended, a little uncertainly. Dot ball.' };
    }
    const gap = !fielderNear(field, shot.angle, { deep: false, within: 20 * R });
    if (quality === 'perfect' && gap) return { ...base, quality, runsOffBat: 1, description: 'Soft hands, dropped into the gap. Quick single.' };
    return { ...base, quality, runsOffBat: 0, description: 'Solid defence. Dot ball.' };
  }

  if (quality === 'edge') {
    const thin = a > (w.good + w.edge) / 2;
    if (err > 0) {
      // Late: an edge. Outside off it flies behind; on the stumps it's an inside edge.
      if (spec.line === 'off' || spec.line === 'wide-off') {
        if (thin && spec.bowler === 'pace') {
          return { ...base, quality, wicket: 'caught behind', fielder: 'keeper', description: 'Thin edge... taken by the keeper!' };
        }
        if (field.includes('slip')) {
          return { ...base, quality, wicket: 'caught', fielder: 'slip', description: 'Edged, and slip takes a sharp catch!' };
        }
        const tm = field.includes('third-man');
        return { ...base, quality, runsOffBat: tm ? 1 : 4, description: tm ? 'Edged down to third man for one.' : 'Thick edge, races away past where slip would be. Four!' };
      }
      if (spec.hitsStumps && thin) {
        return { ...base, quality, wicket: 'bowled', description: 'Inside edge... and onto the stumps! Played on.' };
      }
      const fine = field.includes('short-fine') || field.includes('fine-leg');
      return { ...base, quality, runsOffBat: fine ? 0 : 1, description: fine ? 'Inside edge onto the pad. Dot ball.' : 'Inside edge past the stumps for a single.' };
    }
    // Early: mistimed, off the toe of the bat or a leading edge.
    if (shot.lofted) {
      const catcher = fielderNear(field, shot.angle, { within: 30 * R });
      if (catcher) {
        return { ...base, quality, wicket: 'caught', fielder: catcher, description: `Too early, a leading edge straight to ${POSITION_BY_ID[catcher].label.toLowerCase()}. Caught!` };
      }
      return { ...base, quality, runsOffBat: 1, description: 'Too early, it loops up but lands safely. One run.' };
    }
    return { ...base, quality, runsOffBat: 0, description: 'Through the shot too early. Dot ball.' };
  }

  const suit = shotSuitability(spec, shot.angle, shot.lofted, quality === 'perfect');
  const deepNear = fielderNear(field, shot.angle, { deep: true, within: 18 * R });
  const ringNear = fielderNear(field, shot.angle, { deep: false, within: (quality === 'perfect' ? 12 : 16) * R });

  if (suit === 'bad') {
    if (shot.lofted) {
      const catcher = fielderNear(field, shot.angle, { within: 22 * R });
      if (catcher) {
        return { ...base, quality, wicket: 'caught', fielder: catcher, description: `Wrong shot for that ball. Skied to ${POSITION_BY_ID[catcher].label.toLowerCase()}... caught!` };
      }
      return { ...base, quality, runsOffBat: quality === 'perfect' ? 2 : 1, description: 'Wrong shot for that ball, but it falls in a gap.' };
    }
    return { ...base, quality, runsOffBat: quality === 'perfect' ? 1 : 0, description: quality === 'perfect' ? 'Fought it away for a single.' : 'Played against the line, beaten. Dot ball.' };
  }

  if (shot.lofted) {
    if (quality === 'perfect') return { ...base, quality, runsOffBat: 6, description: 'Timed to perfection. SIX!' };
    if (opts.powerSix && suit === 'best' && !deepNear) return { ...base, quality, runsOffBat: 6, description: 'Good timing and full power. That clears the rope. SIX!' };
    if (deepNear) {
      if (suit === 'best') return { ...base, quality, runsOffBat: 1, description: `Hit well, but ${POSITION_BY_ID[deepNear].label.toLowerCase()} cuts it off on the bounce. One run.` };
      return {
        ...base, quality, wicket: 'caught', fielder: deepNear, ruleRefs: ['boundary-catch'],
        description: `Not quite enough on it. Caught by ${POSITION_BY_ID[deepNear].label.toLowerCase()} inside the rope!`,
      };
    }
    return { ...base, quality, runsOffBat: 4, description: 'Into the gap, one bounce and over the rope. FOUR!' };
  }

  // Along the ground.
  if (quality === 'perfect') {
    if (ringNear) return { ...base, quality, runsOffBat: 1, description: `Crunched, but straight at ${POSITION_BY_ID[ringNear].label.toLowerCase()}. One run.` };
    if (deepNear) return { ...base, quality, runsOffBat: suit === 'best' ? 2 : 1, description: suit === 'best' ? 'Hit hard into the deep. They come back for two.' : 'Into the deep fielder. One run.' };
    return { ...base, quality, runsOffBat: 4, description: 'Pierces the gap. FOUR!' };
  }
  if (ringNear) return { ...base, quality, runsOffBat: 0, description: `Straight to ${POSITION_BY_ID[ringNear].label.toLowerCase()}. Dot ball.` };
  if (deepNear) return { ...base, quality, runsOffBat: 1, description: 'Pushed into the deep for one.' };
  return { ...base, quality, runsOffBat: 2, description: 'Placed into the gap. Two runs.' };
}

/**
 * Bowls one delivery and returns the new state. The bowler's execution (no-balls,
 * wides) uses a seeded roll; everything off the bat comes from shotOutcome().
 */
export function bowlBall(s: MatchState, input: BallInput): { state: MatchState; record: BallRecord } {
  if (s.status !== 'live') throw new Error('Match is over');
  if (!s.currentBowlerId) throw new Error('Start the over first');
  if (s.pendingReview) throw new Error('Resolve the LBW review first');
  const bowler = s.bowlers.find((b) => b.id === s.currentBowlerId)!;
  const spec = DELIVERIES[input.deliveryId];
  if (spec.bowler !== bowler.type) throw new Error(`${bowler.name} cannot bowl a ${spec.label}`);

  const rng = rngForDelivery(s.seed, s.deliveries);
  const erratic = bowler.enforcer && (input.grudge ?? 0) > 0 ? 1.6 : 1;

  // --- No-ball checks (real T20I rules) ---
  const fieldCheck = checkField(input.field, s);
  let noBallReason: string | undefined;
  const ruleRefs: string[] = [];
  if (!fieldCheck.ok) {
    noBallReason = `Illegal field: ${fieldCheck.problems.join('; ')}`;
    ruleRefs.push(...fieldCheck.ruleRefs);
  } else if (spec.isBouncer && s.bouncersThisOver >= 1) {
    noBallReason = 'Second bouncer of the over';
    ruleRefs.push('one-bouncer');
  } else if (rng() < 0.025 * erratic) {
    noBallReason = 'Overstepped the popping crease';
    ruleRefs.push('front-foot-no-ball');
  }
  const executionOff = rng() < spec.wideRisk * erratic;

  const off = shotOutcome(input.deliveryId, input.field, input.shot, bowler.kmh, input.momentum, input.windowScale ?? 1, { reach: input.fieldReach, powerSix: input.powerSix });
  const result: BallResult = { ...off, ruleRefs: [...ruleRefs, ...off.ruleRefs] };

  // Wide: the ball drifted out of reach (or over head height) and the batter didn't hit it.
  const batterMissed = !input.shot || off.quality === 'miss' || off.quality === 'left';
  const isWide = !noBallReason && executionOff && batterMissed;
  if (isWide) {
    result.extras = 1;
    result.extraType = 'wide';
    result.wicket = undefined;
    result.lbw = undefined;
    result.ruleRefs.push(spec.isBouncer ? 'wide-bouncer' : 'wide');
    result.description = spec.isBouncer ? 'Too high! Called wide above head height. One extra, ball to be bowled again.' : 'Too wide, out of reach. Wide called: one extra, ball to be bowled again.';
  }
  if (noBallReason) {
    result.extras = 1;
    result.extraType = 'no-ball';
    result.noBallReason = noBallReason;
    result.ruleRefs.push('free-hit');
    if (result.wicket || result.lbw?.onFieldOut) {
      result.freeHitSaved = true;
      result.description = `NO-BALL (${noBallReason.toLowerCase()})! ${result.description} But it doesn't count.`;
    } else {
      result.description = `NO-BALL (${noBallReason.toLowerCase()})! ${result.description} Free hit next ball.`;
    }
    result.wicket = undefined;
    result.lbw = undefined;
  }
  // Free hit: the batter can't be out bowled, caught or LBW.
  if (s.freeHit && (result.wicket || result.lbw?.onFieldOut)) {
    result.freeHitSaved = true;
    result.ruleRefs.push('free-hit');
    result.description = `${result.description} But it's a FREE HIT, so not out!`;
    result.wicket = undefined;
    result.lbw = undefined;
  }

  // On-field LBW decision: the umpire usually, but not always, matches ball-tracking.
  if (result.lbw) {
    const umpireRight = rng() < 0.85;
    const onFieldOut = umpireRight ? result.lbw.trackingOut : !result.lbw.trackingOut;
    result.lbw = { ...result.lbw, onFieldOut };
    if (!onFieldOut) result.description += ' Not out, says the umpire.';
    else result.description += ' The finger goes up: OUT, LBW!';
  }

  const record: BallRecord = {
    index: s.deliveries,
    over: s.overNumber,
    legalBallInOver: s.legalBallsThisOver,
    bowlerId: bowler.id,
    strikerId: s.strikerId,
    deliveryId: input.deliveryId,
    field: input.field,
    shot: input.shot,
    freeHit: s.freeHit,
    result,
  };

  let next: MatchState = {
    ...s,
    deliveries: s.deliveries + 1,
    runs: s.runs + result.runsOffBat + result.extras,
    log: [...s.log, record],
    bouncersThisOver: s.bouncersThisOver + (spec.isBouncer && !noBallReason ? 1 : 0),
  };

  const legal = !result.extraType;
  // A free hit carries over if the free-hit ball is itself a wide or no-ball.
  next.freeHit = result.extraType === 'no-ball' ? true : result.extraType === 'wide' ? s.freeHit : false;

  if (result.lbw?.onFieldOut) {
    next.pendingReview = true; // wicket is applied in confirmLbw() or reviewLbw()
  } else if (result.wicket) {
    next = applyWicket(next, s.strikerId);
  } else if (result.runsOffBat % 2 === 1) {
    next = swapStrike(next);
  }

  if (legal) next = completeLegalBall(next);
  return { state: checkResult(next), record };
}

function swapStrike(s: MatchState): MatchState {
  return { ...s, strikerId: s.nonStrikerId, nonStrikerId: s.strikerId };
}

/** Removes the dismissed batter and brings in the next one at the same end. */
function applyWicket(s: MatchState, outId: string): MatchState {
  const wicketsInHand = s.wicketsInHand - 1;
  const [nextIn, ...rest] = s.battingQueue;
  if (!nextIn) return { ...s, wicketsInHand, battingQueue: rest };
  return s.strikerId === outId
    ? { ...s, wicketsInHand, strikerId: nextIn, battingQueue: rest }
    : { ...s, wicketsInHand, nonStrikerId: nextIn, battingQueue: rest };
}

function completeLegalBall(s: MatchState): MatchState {
  let next: MatchState = { ...s, ballsLeft: s.ballsLeft - 1, legalBallsThisOver: s.legalBallsThisOver + 1 };
  if (next.legalBallsThisOver === 6) {
    next = {
      ...swapStrike(next),
      bowlers: next.bowlers.map((b) => (b.id === next.currentBowlerId ? { ...b, oversLeft: b.oversLeft - 1 } : b)),
      lastOverBowlerId: next.currentBowlerId,
      currentBowlerId: null,
      overNumber: next.overNumber + 1,
      legalBallsThisOver: 0,
      bouncersThisOver: 0,
    };
  }
  return next;
}

function checkResult(s: MatchState): MatchState {
  if (s.pendingReview) return s;
  if (s.target === null) {
    // Batting first: the innings simply ends.
    return s.wicketsInHand <= 0 || s.ballsLeft <= 0 ? { ...s, status: 'complete' } : s;
  }
  if (s.runs >= s.target) return { ...s, status: 'won' };
  if (s.wicketsInHand <= 0) return { ...s, status: 'lost' };
  if (s.ballsLeft <= 0) return { ...s, status: s.runs === s.target - 1 ? 'tied' : 'lost' };
  return s;
}

/** The batter accepts the LBW decision without reviewing. */
export function confirmLbw(s: MatchState): MatchState {
  if (!s.pendingReview) return s;
  const out = s.log[s.log.length - 1].strikerId;
  return checkResult(applyWicket({ ...s, pendingReview: false }, out));
}

/**
 * The batter reviews the LBW. Ball-tracking decides. An unsuccessful review is lost;
 * a successful one is kept.
 */
export function reviewLbw(s: MatchState): { state: MatchState; overturned: boolean; reason: string } {
  if (!s.pendingReview || s.reviewsLeft <= 0) throw new Error('No review available');
  const last = s.log[s.log.length - 1];
  const lbw = last.result.lbw!;
  if (!lbw.trackingOut) {
    const log = s.log.slice(0, -1).concat({
      ...last,
      result: { ...last.result, lbw: { ...lbw, onFieldOut: false }, description: `${last.result.description} REVIEWED: overturned, not out!` },
    });
    return { state: checkResult({ ...s, pendingReview: false, log }), overturned: true, reason: lbw.reason };
  }
  return {
    state: checkResult(applyWicket({ ...s, pendingReview: false, reviewsLeft: s.reviewsLeft - 1 }, last.strikerId)),
    overturned: false,
    reason: lbw.reason,
  };
}

export function batterName(s: MatchState, id: string): string {
  return s.batters.find((b) => b.id === id)?.name ?? id;
}

export function bowlerById(s: MatchState, id: string | null): Bowler | undefined {
  return s.bowlers.find((b) => b.id === id);
}

/** Summary of the player's habits, sent to the AI coach (part of the "play history" retrieval). */
export function playHistorySummary(log: BallRecord[]) {
  const shots = log.filter((r) => r.shot);
  const zones: Record<string, number> = {};
  let early = 0, late = 0, lofted = 0, latePace = 0, paceBalls = 0;
  for (const r of shots) {
    const a = r.shot!.angle;
    const zone = a > 110 ? 'behind point' : a > 70 ? 'point' : a > 25 ? 'cover' : a >= -25 ? 'straight' : a >= -70 ? 'midwicket' : a >= -110 ? 'square leg' : 'fine leg';
    zones[zone] = (zones[zone] ?? 0) + 1;
    if (r.shot!.timingErrMs < -60) early++;
    if (r.shot!.timingErrMs > 60) late++;
    if (r.shot!.lofted) lofted++;
    if (DELIVERIES[r.deliveryId].bowler === 'pace') {
      paceBalls++;
      if (r.shot!.timingErrMs > 60) latePace++;
    }
  }
  const favourite = Object.entries(zones).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([z]) => z);
  return {
    shotsPlayed: shots.length,
    favouriteZones: favourite,
    zoneCounts: zones,
    loftedShare: shots.length ? lofted / shots.length : 0,
    earlyCount: early,
    lateCount: late,
    lateAgainstPaceShare: paceBalls ? latePace / paceBalls : 0,
    lastShots: shots.slice(-3).map((r) => ({ delivery: r.deliveryId, angle: Math.round(r.shot!.angle), lofted: r.shot!.lofted, timing: Math.round(r.shot!.timingErrMs), outcome: r.result.description })),
  };
}

export type PlayHistory = ReturnType<typeof playHistorySummary>;

/**
 * The batters push for an extra run after the ball (arcade "Shift to run").
 * Safe: one more run and they swap ends. Not safe: the striker is run out.
 */
export function quickRun(s: MatchState, safe: boolean): MatchState {
  // Allowed after the last ball too: a single off the final delivery can still win it.
  if (s.status === 'won' || s.wicketsInHand <= 0 || s.pendingReview) return s;
  s = { ...s, status: 'live' };
  if (safe) return checkResult({ ...swapStrike(s), runs: s.runs + 1 });
  return checkResult(applyWicket(s, s.strikerId));
}

/**
 * Arcade running: the batters take `delta` more (or fewer) runs than the shot was
 * worth. An odd change swaps the ends. Used when you choose how many to run.
 */
export function adjustRuns(s: MatchState, delta: number): MatchState {
  if (!delta || s.wicketsInHand <= 0 || s.pendingReview) return s;
  let n: MatchState = { ...s, runs: Math.max(0, s.runs + delta), status: 'live' };
  if (Math.abs(delta) % 2 === 1) n = swapStrike(n);
  return checkResult(n);
}
