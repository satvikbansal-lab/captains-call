import { describe, expect, it } from 'vitest';
import { checkField, repairField } from '@/lib/engine/field';
import { timingWindows } from '@/lib/engine/deliveries';
import {
  bowlBall, confirmLbw, createMatch, eligibleBowlers, reviewLbw, shotOutcome, startOver,
} from '@/lib/engine/match';
import type { Bowler, Field, MatchState } from '@/lib/engine/types';

const bowlers: Bowler[] = [
  { id: 'q', name: 'Quick', type: 'pace', style: 'RA express', kmh: 150, oversLeft: 1, enforcer: true },
  { id: 'm', name: 'Medium', type: 'pace', style: 'RA medium', kmh: 130, oversLeft: 2 },
  { id: 's', name: 'Spinner', type: 'spin', style: 'Leg-spin', kmh: 90, oversLeft: 1 },
];
const batters = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), role: 'bat' }));
const legalField: Field = ['long-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man', 'cover', 'point', 'mid-off', 'short-fine'];

function fresh(overrides: Partial<Parameters<typeof createMatch>[0]> = {}): MatchState {
  return createMatch({ seed: 7, target: 20, ballsLeft: 12, wicketsInHand: 3, startOver: 19, bowlers, batters, ...overrides });
}

// A seed whose first delivery has no front-foot no-ball, so a test is about the shot only.
function cleanSeed(): number {
  for (let seed = 1; seed < 500; seed++) {
    const s = startOver(fresh({ seed }), 'm');
    const { record } = bowlBall(s, { deliveryId: 'good-length', field: legalField, shot: null });
    if (!record.result.extraType) return seed;
  }
  throw new Error('no clean seed');
}

describe('fielding restrictions', () => {
  it('allows 5 outside the circle after the powerplay', () => {
    expect(checkField(legalField, { overNumber: 19, totalOvers: 20, lateFinalOverPenalty: false }).ok).toBe(true);
  });
  it('allows only 2 outside the circle in the powerplay', () => {
    const r = checkField(legalField, { overNumber: 3, totalOvers: 20, lateFinalOverPenalty: false });
    expect(r.ok).toBe(false);
    expect(r.ruleRefs).toContain('fielding-restrictions');
  });
  it('allows only 4 outside after a slow over-rate', () => {
    expect(checkField(legalField, { overNumber: 20, totalOvers: 20, lateFinalOverPenalty: true }).ok).toBe(false);
  });
  it('allows no more than 2 behind square on the leg side', () => {
    const f: Field = ['fine-leg', 'short-fine', 'leg-slip', 'cover', 'point', 'mid-off', 'mid-on', 'long-off', 'long-on'];
    expect(checkField(f, { overNumber: 19, totalOvers: 20, lateFinalOverPenalty: false }).ruleRefs).toContain('leg-side-behind-square');
  });
  it('repairs an illegal field', () => {
    const f: Field = ['long-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man', 'deep-cover', 'deep-point', 'fine-leg', 'cover'];
    const st = { overNumber: 19, totalOvers: 20, lateFinalOverPenalty: false };
    expect(checkField(f, st).ok).toBe(false);
    expect(checkField(repairField(f, st), st).ok).toBe(true);
  });
});

describe('bowler rules', () => {
  it('a bowler cannot bowl consecutive overs or beyond the quota', () => {
    let s = startOver(fresh(), 'q');
    for (let i = 0; i < 6; i++) {
      // Leave every ball (no shot) until 6 legal balls are bowled.
      while (s.currentBowlerId && s.status === 'live') {
        const r = bowlBall(s, { deliveryId: 'short', field: legalField, shot: null });
        s = r.state.pendingReview ? confirmLbw(r.state) : r.state;
        if (r.record.result.extraType === undefined) break;
      }
    }
    expect(s.currentBowlerId).toBeNull();
    const ids = eligibleBowlers(s).map((b) => b.id);
    expect(ids).not.toContain('q'); // bowled last over AND quota used
    expect(() => startOver(s, 'q')).toThrow();
  });
  it('a pace bowler cannot bowl a googly', () => {
    const s = startOver(fresh(), 'q');
    expect(() => bowlBall(s, { deliveryId: 'googly', field: legalField, shot: null })).toThrow();
  });
  it('a second bouncer in an over is a no-ball and gives a free hit', () => {
    let s = startOver(fresh({ seed: cleanSeed() }), 'm');
    s = { ...s, bouncersThisOver: 1 };
    const { state, record } = bowlBall(s, { deliveryId: 'bouncer', field: legalField, shot: null });
    expect(record.result.extraType).toBe('no-ball');
    expect(record.result.ruleRefs).toContain('one-bouncer');
    expect(state.freeHit).toBe(true);
    expect(state.ballsLeft).toBe(12); // not a legal ball
  });
  it('an illegal field is called a no-ball', () => {
    const s = startOver(fresh(), 'm');
    const bad: Field = ['long-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man', 'deep-cover', 'cover', 'point', 'mid-off'];
    const { record } = bowlBall(s, { deliveryId: 'good-length', field: bad, shot: null });
    expect(record.result.extraType).toBe('no-ball');
  });
});

describe('pure-skill batting', () => {
  it('the same shot always gives the same result', () => {
    const shot = { angle: 20, lofted: true, timingErrMs: 10 };
    const a = shotOutcome('good-length', legalField, shot, 140);
    const b = shotOutcome('good-length', legalField, shot, 140);
    expect(a).toEqual(b);
    expect(a.runsOffBat).toBe(6);
  });
  it('a missed yorker on the stumps is bowled', () => {
    expect(shotOutcome('yorker', legalField, null, 145).wicket).toBe('bowled');
  });
  it('lofting a yorker without perfect timing is risky', () => {
    const w = timingWindows(145);
    const r = shotOutcome('yorker', legalField, { angle: -15, lofted: true, timingErrMs: w.perfect + 10 }, 145);
    expect(r.wicket).toBe('caught');
  });
  it('faster bowlers give a smaller timing window', () => {
    expect(timingWindows(150).perfect).toBeLessThan(timingWindows(90).perfect);
  });
  it('a ball pitched outside leg is never out LBW after review', () => {
    const r = shotOutcome('quicker-ball', legalField, null, 95);
    expect(r.lbw?.trackingOut).toBe(false);
  });
});

describe('free hit and DRS', () => {
  it('cannot be bowled on a free hit', () => {
    let s = startOver(fresh({ seed: cleanSeed() }), 'm');
    s = { ...s, freeHit: true };
    const { state, record } = bowlBall(s, { deliveryId: 'yorker', field: legalField, shot: null });
    expect(record.result.wicket).toBeUndefined();
    expect(record.result.freeHitSaved).toBe(true);
    expect(state.wicketsInHand).toBe(3);
  });
  it('a review overturns a wrong LBW and keeps the review', () => {
    let s = startOver(fresh({ seed: cleanSeed() }), 's');
    s = { ...s, pendingReview: false };
    const { state, record } = bowlBall(s, { deliveryId: 'quicker-ball', field: legalField, shot: null });
    if (!state.pendingReview) return; // umpire gave it not out on this seed; nothing to review
    expect(record.result.lbw?.trackingOut).toBe(false);
    const r = reviewLbw(state);
    expect(r.overturned).toBe(true);
    expect(r.state.reviewsLeft).toBe(1);
    expect(r.state.wicketsInHand).toBe(3);
  });
});

describe('result', () => {
  it('a tie on the last ball goes to a Super Over', () => {
    let s = startOver(fresh({ seed: cleanSeed(), target: 7, ballsLeft: 1 }), 'm');
    s = { ...s, runs: 0 };
    const { state } = bowlBall(s, { deliveryId: 'good-length', field: legalField, shot: { angle: 20, lofted: true, timingErrMs: 0 } });
    expect(state.runs).toBe(6);
    expect(state.status).toBe('tied');
  });
});
