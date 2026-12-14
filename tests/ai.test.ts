import { describe, expect, it } from 'vitest';
import { ruleBasedCoach, type CoachRequest } from '@/lib/ai/fallbackCoach';
import { retrieve } from '@/lib/ai/retrieve';
import { aiUmpire } from '@/lib/ai/umpire';
import { aiCoach } from '@/lib/ai/coach';
import { DELIVERIES } from '@/lib/engine/deliveries';
import { checkField } from '@/lib/engine/field';
import { playHistorySummary } from '@/lib/engine/match';
import { RIVALS } from '@/lib/data/teams';

const base: CoachRequest = {
  rivalId: 'aus', level: 3, needBowler: true, eligibleBowlerIds: ['calder', 'bryce', 'kessler', 'wren'],
  currentBowlerId: null, overNumber: 18, totalOvers: 20, legalBallsThisOver: 0, runsNeeded: 30, ballsLeft: 18,
  wicketsInHand: 3, freeHit: false, bouncersThisOver: 0, lateFinalOverPenalty: false, grudge: 0, ballIndex: 0,
  history: playHistorySummary([]), wantSledge: true,
};

describe('retrieval (RAG)', () => {
  it('finds the fielding restriction rule', () => {
    expect(retrieve('how many fielders outside the circle', 3).map((r) => r.doc.id)).toContain('fielding-restrictions');
  });
  it('finds the duty to report a corrupt approach', () => {
    expect(retrieve('teammate approached to fix must report', 3).map((r) => r.doc.id)).toContain('acu-report');
  });
  it('finds a coach persona', () => {
    expect(retrieve('Australia coach Professor', 1, (d) => d.source === 'persona')[0].doc.id).toBe('persona-aus');
  });
});

describe('rule-based coach', () => {
  it('always returns a legal plan', () => {
    for (let i = 0; i < 30; i++) {
      for (const rivalId of ['sa', 'eng', 'aus'] as const) {
        const ids = RIVALS[rivalId].bowlers.map((b) => b.id);
        const plan = ruleBasedCoach({ ...base, rivalId, eligibleBowlerIds: ids, ballIndex: i, bouncersThisOver: i % 2 });
        const bowler = RIVALS[rivalId].bowlers.find((b) => b.id === plan.bowlerId)!;
        expect(ids).toContain(plan.bowlerId);
        expect(DELIVERIES[plan.deliveryId].bowler).toBe(bowler.type);
        expect(checkField(plan.field, base).ok).toBe(true);
        if (i % 2) expect(DELIVERIES[plan.deliveryId].isBouncer).not.toBe(true);
      }
    }
  });
  it('bowls a yorker at a batter who is late against pace', () => {
    const history = { ...base.history, shotsPlayed: 5, lateAgainstPaceShare: 0.6, lateCount: 3 };
    const plan = ruleBasedCoach({ ...base, needBowler: false, currentBowlerId: 'calder', history });
    expect(plan.deliveryId).toBe('yorker');
  });
});

describe('without an API key', () => {
  it('the AI coach falls back to the rules', async () => {
    const plan = await aiCoach(base);
    expect(plan.source).toBe('rules');
  });
  it('the umpire still explains using the retrieved rule', async () => {
    const r = await aiUmpire({ description: 'Second bouncer of the over', ruleRefs: ['one-bouncer'] });
    expect(r.rule?.id).toBe('one-bouncer');
    expect(r.explanation).toContain('bouncer');
  });
});

import { validSceneLines } from '@/lib/ai/scene';
describe('AI scene validation', () => {
  const allowed = new Set(['narrator', 'kabir', 'raghav']);
  it('accepts well-formed lines from the cast', () => {
    expect(validSceneLines([{ who: 'kabir', text: 'Heads up.' }, { who: 'narrator', text: 'The bus goes quiet.' }], allowed)).toHaveLength(2);
  });
  it('rejects unknown speakers, empty or overlong lines', () => {
    expect(validSceneLines([{ who: 'virat', text: 'Hello' }], allowed)).toBeNull();
    expect(validSceneLines([{ who: 'kabir', text: '' }], allowed)).toBeNull();
    expect(validSceneLines([{ who: 'kabir', text: 'x'.repeat(400) }], allowed)).toBeNull();
    expect(validSceneLines('nope', allowed)).toBeNull();
  });
});
