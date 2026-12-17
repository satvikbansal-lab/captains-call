import { simulateBall, aiPickBowler, type AiBatter } from '@/lib/engine/ai';
import { confirmLbw, createMatch, eligibleBowlers, startOver } from '@/lib/engine/match';
import type { BallRecord, Bowler, MatchState } from '@/lib/engine/types';
import type { MatchRecord } from './types';
import type { Team } from './world';

// A full match between two sides: two innings, the toss, the chase and the result.
// The player plays every ball they are involved in (their own batting, their own
// overs); every other ball is simulated by the same rules engine.

export const ME = 'me';

export interface Side {
  team: Team;
  xi: AiBatter[]; // batting order (includes ME on the player's side)
  bowlers: Bowler[]; // includes ME on the player's side if the player bowls
}

export interface SessionSetup {
  mode: 'career' | 'quick' | 'versus'; // versus: two people on one phone, both sides human
  overs: number;
  venueId: string;
  fixtureId: string;
  competition: string;
  label: string;
  us: Side;
  them: Side;
  playerBowls: boolean;
  myOvers: number[]; // career: which overs the player bowls (empty = every other over in quick mode)
  batFirst: 'us' | 'them';
  seed: number;
}

export interface Innings {
  batting: 'us' | 'them';
  state: MatchState;
}

export interface Session {
  setup: SessionSetup;
  innings: Innings[];
  done: boolean;
}

export type Step = 'bat' | 'bowl-start' | 'bowl' | 'review' | 'sim' | 'break' | 'super' | 'done';

function makeInnings(setup: SessionSetup, batting: 'us' | 'them', target: number | null, seedOffset: number, superOver = false): Innings {
  const bat = batting === 'us' ? setup.us : setup.them;
  const field = batting === 'us' ? setup.them : setup.us;
  const perBowler = superOver ? 1 : Math.max(1, Math.ceil(setup.overs / 5));
  // Super Over: one over, two wickets, three batters (you open if you bat in the top order).
  let order = bat.xi;
  if (superOver) {
    const me = bat.xi.find((b) => b.id === ME && b.role !== 'Bowler');
    order = [...(me ? [me] : []), ...bat.xi.filter((b) => b.id !== ME)].slice(0, 3);
  }
  const state = createMatch({
    seed: setup.seed + seedOffset,
    target,
    ballsLeft: (superOver ? 1 : setup.overs) * 6,
    wicketsInHand: superOver ? 2 : 10,
    startOver: 1,
    totalOvers: superOver ? 1 : setup.overs,
    bowlers: field.bowlers.map((b) => ({ ...b, oversLeft: perBowler })),
    batters: order.map((b) => ({ id: b.id, name: b.name, role: b.role })),
    reviews: superOver ? 0 : 1,
  });
  return { batting, state };
}

/** In a Super Over (and in quick matches) you play every ball for your side. */
export function playerControlsAll(s: Session): boolean {
  return s.setup.mode !== 'career' || s.innings.length > 2;
}

export function superOversPlayed(s: Session): number {
  return Math.floor(Math.max(0, s.innings.length - 2) / 2);
}

/** A tie: the side that batted second bats first in the Super Over. Repeated up to three times. */
export function startSuperOver(s: Session): Session {
  const last = s.innings[s.innings.length - 1];
  const n = superOversPlayed(s);
  return { ...s, innings: [...s.innings, makeInnings(s.setup, last.batting, null, 300 + n * 10, true)] };
}

export function createSession(setup: SessionSetup): Session {
  return { setup, innings: [makeInnings(setup, setup.batFirst, null, 0)], done: false };
}

export function current(s: Session): Innings {
  return s.innings[s.innings.length - 1];
}

function playerBowlsOver(s: Session, st: MatchState): boolean {
  if (playerControlsAll(s)) return true; // quick match: you set every delivery, whoever is bowling
  if (!s.setup.playerBowls) return false;
  if (!eligibleBowlers(st).some((b) => b.id === ME)) return false;
  return s.setup.myOvers.includes(st.overNumber);
}

export function nextStep(s: Session): Step {
  if (s.done) return 'done';
  const inn = current(s);
  const st = inn.state;
  const all = playerControlsAll(s);
  if (s.setup.mode === 'versus' && st.status === 'live' && !st.pendingReview) {
    // Two players: every ball starts with the bowler choosing a delivery; then the batter plays it.
    return st.currentBowlerId ? 'bowl' : 'bowl-start';
  }
  if (s.setup.mode === 'versus' && st.pendingReview) return 'review';
  if (st.pendingReview) return inn.batting === 'us' && (all || st.log[st.log.length - 1]?.strikerId === ME) ? 'review' : 'sim';
  if (st.status !== 'live') {
    if (s.innings.length % 2 === 1) return 'break'; // first innings (of the match or of a Super Over) is over
    if (st.status === 'tied' && superOversPlayed(s) < 3) return 'super';
    return 'done';
  }
  if (inn.batting === 'us') return all || st.strikerId === ME ? 'bat' : 'sim';
  if (!st.currentBowlerId) return playerBowlsOver(s, st) ? 'bowl-start' : 'sim';
  return st.currentBowlerId === ME || all ? 'bowl' : 'sim';
}

/** Computer bowler choice for whichever side is fielding (never picks the player). */
function pickBowlerNotMe(st: MatchState): string {
  const others = { ...st, bowlers: st.bowlers.filter((b) => b.id !== ME) };
  return eligibleBowlers(others).length ? aiPickBowler(others) : aiPickBowler(st);
}

export function simulateStep(s: Session, batters: Record<string, AiBatter>): { session: Session; record: BallRecord | null } {
  const inn = current(s);
  let st = inn.state;
  if (st.pendingReview) {
    st = confirmLbw(st);
    return { session: withState(s, st), record: null };
  }
  const r = simulateBall(st, batters, { pickBowler: pickBowlerNotMe });
  st = r.state.pendingReview && !(inn.batting === 'us' && r.record.strikerId === ME) ? confirmLbw(r.state) : r.state;
  return { session: withState(s, st), record: r.record };
}

export function withState(s: Session, state: MatchState): Session {
  const innings = s.innings.slice();
  innings[innings.length - 1] = { ...current(s), state };
  return { ...s, innings };
}

/** Starts an over the player controls: their own over in a career match, or the next bowler's in a quick match. */
export function startPlayerOver(s: Session, bowlerId?: string): Session {
  if (bowlerId) return withState(s, startOver(current(s).state, bowlerId));
  const st = current(s).state;
  const meCanBowl = eligibleBowlers(st).some((b) => b.id === ME);
  const id = s.setup.mode !== 'career' ? pickBowlerNotMe(st) : s.innings.length > 2 && !meCanBowl ? pickBowlerNotMe(st) : ME;
  return withState(s, startOver(st, id));
}

/** The chase: of the match, or the second half of a Super Over. */
export function startSecondInnings(s: Session): Session {
  const first = s.innings[s.innings.length - 1];
  const chasing = first.batting === 'us' ? 'them' : 'us';
  const isSuper = s.innings.length > 2;
  return { ...s, innings: [...s.innings, makeInnings(s.setup, chasing, first.state.runs + 1, 101 + s.innings.length, isSuper)] };
}

export function finish(s: Session): Session {
  return { ...s, done: true };
}

export interface Result {
  result: 'won' | 'lost' | 'tied';
  margin: string;
  ourScore: string;
  theirScore: string;
}

const score = (st: MatchState, overs: number) => {
  const balls = overs * 6 - st.ballsLeft;
  return `${st.runs}/${10 - st.wicketsInHand} (${Math.floor(balls / 6)}.${balls % 6})`;
};

export function result(s: Session): Result {
  const [a, b] = s.innings;
  const ours = a.batting === 'us' ? a.state : b.state;
  const theirs = a.batting === 'us' ? b.state : a.state;
  const ourScore = score(ours, s.setup.overs), theirScore = score(theirs, s.setup.overs);
  if (s.innings.length > 2 && s.innings.length % 2 === 0) {
    const so1 = s.innings[s.innings.length - 2], so2 = s.innings[s.innings.length - 1];
    if (so2.state.status === 'tied') return { result: 'tied', margin: 'Tied, even after the Super Over', ourScore, theirScore };
    const weWon = (so2.state.status === 'won') === (so2.batting === 'us');
    void so1;
    return { result: weWon ? 'won' : 'lost', margin: 'in the Super Over', ourScore, theirScore };
  }
  const chase = b.state;
  if (chase.status === 'tied') return { result: 'tied', margin: 'Match tied', ourScore, theirScore };
  const chaserWon = chase.status === 'won';
  const weChased = b.batting === 'us';
  const won = chaserWon === weChased;
  const margin = chaserWon ? `by ${chase.wicketsInHand} wicket${chase.wicketsInHand === 1 ? '' : 's'}` : `by ${a.state.runs - chase.runs} run${a.state.runs - chase.runs === 1 ? '' : 's'}`;
  return { result: won ? 'won' : 'lost', margin, ourScore, theirScore };
}

/** The player's own figures, from the ball-by-ball logs. */
export function myFigures(s: Session) {
  let runs = 0, balls = 0, fours = 0, sixes = 0, out = false, how: string | undefined;
  let bBalls = 0, bRuns = 0, wk = 0, batted = false, perfects = 0;
  for (const inn of s.innings.slice(0, 2)) { // Super Over runs don't count in career figures
    for (const r of inn.state.log) {
      if (inn.batting === 'us' && r.strikerId === ME) {
        batted = true;
        runs += r.result.runsOffBat;
        if (!r.result.extraType) balls++;
        if (r.result.runsOffBat === 4) fours++;
        if (r.result.runsOffBat === 6) sixes++;
        if (r.result.quality === 'perfect') perfects++;
        if (r.result.wicket || r.result.lbw?.onFieldOut) { out = true; how = r.result.wicket ?? 'lbw'; }
      }
      if (inn.batting === 'them' && r.bowlerId === ME) {
        bRuns += r.result.runsOffBat + r.result.extras;
        if (!r.result.extraType) bBalls++;
        if (r.result.wicket || r.result.lbw?.onFieldOut) wk++;
      }
    }
  }
  return { bat: batted ? { runs, balls, fours, sixes, out, how } : null, bowl: bBalls ? { balls: bBalls, runs: bRuns, wickets: wk } : null, perfects };
}

export function toRecord(s: Session, day: number, opponentId: string): MatchRecord {
  const r = result(s);
  const f = myFigures(s);
  const impact = (f.bat?.runs ?? 0) + (f.bowl?.wickets ?? 0) * 20 - (f.bowl ? f.bowl.runs / 4 : 0);
  return {
    fixtureId: s.setup.fixtureId,
    day,
    competition: s.setup.competition,
    opponent: opponentId,
    venue: s.setup.venueId,
    result: r.result,
    margin: r.margin,
    ourScore: r.ourScore,
    theirScore: r.theirScore,
    bat: f.bat,
    bowl: f.bowl,
    motm: r.result === 'won' && impact >= 35,
  };
}
