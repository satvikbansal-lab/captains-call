import { describe, expect, it } from 'vitest';
import { simulateBall, type AiBatter } from '@/lib/engine/ai';
import { confirmLbw } from '@/lib/engine/match';
import { startSuperOver, createSession, current, ME, myFigures, nextStep, result, simulateStep, startPlayerOver, startSecondInnings, withState, type Session, type SessionSetup } from '@/lib/career/session';
import { squadFor, teamById } from '@/lib/career/world';
import { battingPosition, myOvers } from '@/lib/career/progression';

function setup(mode: 'career' | 'quick', overs: number, batFirst: 'us' | 'them', seed: number): { setup: SessionSetup; batters: Record<string, AiBatter> } {
  const us = teamById('western'), them = teamById('eastern');
  const ourXi = squadFor(us, 1);
  const me: AiBatter = { id: ME, name: 'Test Player', role: 'All-rounder', skill: 0.6, aggression: 0.5, weakVs: [] };
  ourXi.splice(battingPosition('All-rounder') - 1, 1, me);
  const theirXi = squadFor(them, 2);
  const batters = Object.fromEntries([...ourXi, ...theirXi].map((b) => [b.id, b]));
  return {
    batters,
    setup: {
      mode, overs, venueId: 'pune', fixtureId: 't', competition: 'Test', label: 'Test', batFirst, seed,
      us: { team: us, xi: ourXi, bowlers: [...us.bowlers, { id: ME, name: 'Test Player', type: 'pace', style: 'Right-arm fast', kmh: 135, oversLeft: 4 }] },
      them: { team: them, xi: theirXi, bowlers: them.bowlers },
      playerBowls: true, myOvers: myOvers('All-rounder', overs),
    },
  };
}

/** Plays a whole match, with the computer standing in for the player's own balls. */
function playOut(sess: Session, batters: Record<string, AiBatter>) {
  const steps: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) {
    const step = nextStep(sess);
    steps[step] = (steps[step] ?? 0) + 1;
    if (step === 'done') break;
    if (step === 'break') { sess = startSecondInnings(sess); continue; }
    if (step === 'super') { sess = startSuperOver(sess); continue; }
    if (step === 'review') { sess = withState(sess, confirmLbw(current(sess).state)); continue; }
    if (step === 'bowl-start') { sess = startPlayerOver(sess); continue; }
    if (step === 'bat' || step === 'bowl') { const r = simulateBall(current(sess).state, batters); sess = withState(sess, r.state); continue; }
    sess = simulateStep(sess, batters).session;
  }
  return { sess, steps };
}

describe('match session', () => {
  it('plays a full career T20 with the player batting and bowling their own overs', () => {
    const { setup: st, batters } = setup('career', 20, 'us', 42);
    const { sess, steps } = playOut(createSession(st), batters);
    expect(nextStep(sess)).toBe('done');
    expect(sess.innings).toHaveLength(2);
    expect(steps['bowl-start']).toBeGreaterThan(0);
    const r = result(sess);
    expect(['won', 'lost', 'tied']).toContain(r.result);
    const f = myFigures(sess);
    expect(f.bowl?.balls).toBeGreaterThan(0);
    // The player bowled only their planned overs.
    const myOverNumbers = new Set(sess.innings.flatMap((i) => i.state.log.filter((b) => b.bowlerId === ME).map((b) => b.over)));
    for (const o of myOverNumbers) expect([5, 9, 13, 17]).toContain(o);
  });
  it('the chase ends as soon as the target is reached, and the result is consistent', () => {
    for (let seed = 1; seed < 6; seed++) {
      const { setup: st, batters } = setup('career', 20, 'them', seed);
      const { sess } = playOut(createSession(st), batters);
      const [a, b] = sess.innings;
      const r = result(sess);
      if (b.state.status === 'won') expect(b.state.runs).toBeGreaterThanOrEqual(a.state.runs + 1);
      if (r.result === 'won' && sess.innings.length === 2) expect(b.batting === 'us' ? b.state.status === 'won' : b.state.status === 'lost').toBe(true);
    }
  });
  it('in a quick match the player controls every ball and bowlers still rotate by the rules', () => {
    const { setup: st, batters } = setup('quick', 5, 'them', 7);
    const { sess, steps } = playOut(createSession(st), batters);
    expect(steps.sim ?? 0).toBe(0);
    const byOver = new Map<number, string>();
    for (const b of sess.innings[0].state.log) byOver.set(b.over, b.bowlerId);
    const order = Array.from(byOver.values());
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
    expect(new Set(order).size).toBe(order.length); // 5 overs: one over each at most
  });
  it('short career matches still give the player overs and a batting slot near the top', () => {
    expect(myOvers('Bowler', 5)).toEqual([5]);
    expect(myOvers('All-rounder', 10)).toEqual([3, 8]);
    expect(battingPosition('Batter', 5)).toBe(1);
  });
});

import { result as resultOf, superOversPlayed } from '@/lib/career/session';
describe('super over', () => {
  it('a tied chase goes to a Super Over that the player plays, and decides the match', () => {
    let found = false;
    for (let seed = 1; seed < 400 && !found; seed++) {
      const { setup: st, batters } = setup('career', 5, 'us', seed);
      let sess = createSession(st);
      for (let i = 0; i < 400; i++) {
        const step = nextStep(sess);
        if (step === 'done' || step === 'super') break;
        if (step === 'break') { sess = startSecondInnings(sess); continue; }
        if (step === 'review') { sess = withState(sess, confirmLbw(current(sess).state)); continue; }
        if (step === 'bowl-start') { sess = startPlayerOver(sess); continue; }
        if (step === 'bat' || step === 'bowl') { sess = withState(sess, simulateBall(current(sess).state, batters).state); continue; }
        sess = simulateStep(sess, batters).session;
      }
      if (nextStep(sess) !== 'super') continue;
      found = true;
      sess = startSuperOver(sess);
      expect(current(sess).state.totalOvers).toBe(1);
      expect(current(sess).state.wicketsInHand).toBe(2);
      expect(current(sess).batting).toBe('them'); // batted second in the match, so bats first
      const { sess: end } = playOut(sess, batters);
      expect(superOversPlayed(end)).toBeGreaterThanOrEqual(1);
      expect(resultOf(end).margin).toMatch(/Super Over/);
    }
    expect(found).toBe(true);
  });
});
