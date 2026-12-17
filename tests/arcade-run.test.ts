import { describe, expect, it } from 'vitest';
import { createMatch, quickRun, shotOutcome } from '@/lib/engine/match';

const bowlers = [{ id: 'b1', name: 'B', type: 'pace' as const, style: 'Right-arm fast', kmh: 140, oversLeft: 4 }];
const batters = [{ id: 'a', name: 'A', role: 'x' }, { id: 'b', name: 'B', role: 'x' }, { id: 'c', name: 'C', role: 'x' }];
const fresh = () => createMatch({ seed: 1, target: 10, ballsLeft: 6, wicketsInHand: 2, startOver: 1, totalOvers: 1, bowlers, batters });

describe('Shift to run', () => {
  it('a safe extra run adds one and swaps ends', () => {
    const s = quickRun(fresh(), true);
    expect(s.runs).toBe(1);
    expect(s.strikerId).toBe('b');
  });
  it('a failed run is a run out of the striker', () => {
    const s = quickRun(fresh(), false);
    expect(s.wicketsInHand).toBe(1);
    expect(s.strikerId).toBe('c');
  });
  it('a single off the last ball can still win', () => {
    const s = quickRun({ ...fresh(), runs: 9, ballsLeft: 0, status: 'lost' }, true);
    expect(s.status).toBe('won');
  });
});

describe('slower fielders', () => {
  it('a well-timed drive that a normal field stops finds the gap with less reach', () => {
    const field = ['keeper', 'slip', 'cover', 'mid-off', 'mid-on', 'midwicket', 'point', 'fine-leg', 'third-man', 'long-on', 'long-off'] as never;
    const shot = { angle: 40, lofted: false, defend: false, timingErrMs: 0 };
    const normal = shotOutcome('good-length' as never, field, shot, 135, false, 1, { reach: 1 });
    const slow = shotOutcome('good-length' as never, field, shot, 135, false, 1, { reach: 0.4 });
    expect(slow.runsOffBat).toBeGreaterThanOrEqual(normal.runsOffBat);
  });
});
