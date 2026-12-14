import { describe, expect, it } from 'vitest';
import { aimFor, deliveryFor, explain, makeShot, recommend } from '@/lib/engine/controls';
import { FIELD_FOR } from '@/lib/engine/presets';
import { DELIVERIES } from '@/lib/engine/deliveries';

describe('simple controls', () => {
  it('LEFT is the off side (positive angle) and RIGHT the leg side', () => {
    expect(aimFor('left', 'ground', 'good-length', FIELD_FOR['good-length'], 'pro').angle).toBeGreaterThan(0);
    expect(aimFor('right', 'ground', 'good-length', FIELD_FOR['good-length'], 'pro').angle).toBeLessThan(0);
    expect(aimFor('straight', 'ground', 'good-length', FIELD_FOR['good-length'], 'pro').angle).toBe(0);
  });
  it('Easy turns a wrong-side shot to where the ball should go; Pro does not', () => {
    // A bouncer should go to the leg side; pressing LEFT on Easy is rescued.
    const easy = aimFor('left', 'loft', 'bouncer', FIELD_FOR.bouncer, 'easy');
    expect(easy.rescued).toBe(true);
    expect(easy.angle).toBeLessThan(0);
    expect(aimFor('left', 'loft', 'bouncer', FIELD_FOR.bouncer, 'pro').angle).toBeGreaterThan(0);
  });
  it('the recommended shot is a good shot for that delivery', () => {
    for (const d of Object.keys(DELIVERIES) as (keyof typeof DELIVERIES)[]) {
      const r = recommend(d, FIELD_FOR[d]);
      const a = aimFor(r.dir, r.kind, d, FIELD_FOR[d], 'normal').angle;
      const spec = DELIVERIES[d];
      const inBest = spec.best.some(([lo, hi]) => a >= lo && a <= hi) || spec.ok.some(([lo, hi]) => a >= lo && a <= hi);
      expect(inBest, d).toBe(true);
    }
  });
  it('defend makes a defensive shot', () => {
    expect(makeShot('straight', 'defend', 'yorker', FIELD_FOR.yorker, 'easy', 0).shot.defend).toBe(true);
  });
  it('line, length and type map to real deliveries', () => {
    expect(deliveryFor('pace', 'fast', 'stumps', 'full')).toBe('yorker');
    expect(deliveryFor('pace', 'fast', 'off', 'full')).toBe('wide-yorker');
    expect(deliveryFor('pace', 'fast', 'stumps', 'short')).toBe('short');
    expect(deliveryFor('pace', 'swing', 'off', 'good')).toBe('outswinger');
    expect(deliveryFor('spin', 'spin', 'stumps', 'good')).toBe('googly');
    expect(deliveryFor('spin', 'fast', 'leg', 'full')).toBe('quicker-ball');
  });
  it('explains a late miss in plain words', () => {
    const rec = { index: 0, over: 1, legalBallInOver: 0, bowlerId: 'b', strikerId: 's', deliveryId: 'good-length' as const, field: [], freeHit: false,
      shot: { angle: 0, lofted: false, timingErrMs: 300 }, result: { runsOffBat: 0, extras: 0, quality: 'miss' as const, description: '', ruleRefs: [] } };
    expect(explain(rec, 'ground', false)).toMatch(/late/i);
  });
});
