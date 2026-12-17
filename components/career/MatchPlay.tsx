'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCareer } from '@/lib/career/store';
import { buildSetup, battersOf, type MatchSpec } from '@/lib/career/matchSetup';
import { createSession, current, finish, ME, myFigures, nextStep, playerControlsAll, simulateStep, startPlayerOver, startSecondInnings, startSuperOver, toRecord, withState, type Session } from '@/lib/career/session';
import { windowScale } from '@/lib/career/progression';
import { EVENTS } from '@/lib/career/events';
import { teamById, venueById } from '@/lib/career/world';
import type { MatchRecord } from '@/lib/career/types';
import { aiBowlPlan, aiPickBowler, aiShot, simulateBall } from '@/lib/engine/ai';
import { DELIVERIES, timingWindows } from '@/lib/engine/deliveries';
import { repairField } from '@/lib/engine/field';
import { bowlBall, confirmLbw, playHistorySummary, reviewLbw, runsNeeded, startOver, eligibleBowlers } from '@/lib/engine/match';
import { FIELD_FOR } from '@/lib/engine/presets';
import { mulberry32 } from '@/lib/engine/rng';
import { deliveryFor, explain, makeShot, PACE_TYPES, recommend, SPIN_TYPES, suggestBowl, TYPE_LABEL, type BowlType, type Dir, type Kind, type Length, type Line } from '@/lib/engine/controls';
import type { BallRecord, DeliveryId, Field, MatchState, ShotInput } from '@/lib/engine/types';
import type { CoachPlan, CoachRequest } from '@/lib/ai/fallbackCoach';
import { fetchCoachPlan, fetchUmpire } from '@/lib/client/api';
import { batCrack, padThud, roar, say, startAudio, stumpsHit, VOICES } from '@/lib/client/audio';
import type { CricketWorld } from '@/lib/three/world';
import { effectChips } from './EventScene';
import { BowlerBar, Crab, Radar, ScoreBox, ShotControls } from '@/components/beach/BeachHud';

// A full T20 match in the 3D stadium. You bat with four big buttons and HIT, you
// bowl by picking type, line and length, and the other balls are simulated by the
// same rules engine. Every ball is saved, so a refresh resumes mid-over.

type Phase = 'pick-bowler' | 'super' | 'tip-bat' | 'tip-bowl' | 'toss' | 'idle' | 'wait' | 'bat-live' | 'bowl-setup' | 'bowl-live' | 'anim' | 'sim' | 'your-over' | 'review' | 'break' | 'sledge' | 'paused';
type Banner = { text: string; tone: 'gold' | 'red' | 'white' | 'blue' } | null;

interface LiveBall {
  st: MatchState;
  deliveryId: DeliveryId;
  field: Field;
  kmh: number;
  release: number;
  arrival: number;
  w: { perfect: number; good: number; edge: number };
  ws: number;
  done: boolean;
  plan?: CoachPlan;
}

const over = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
const ballsBowled = (st: MatchState) => st.totalOvers * 6 - st.ballsLeft;

function bannerFor(r: BallRecord): Banner {
  const res = r.result;
  if (res.extraType === 'wide') return { text: 'WIDE', tone: 'blue' };
  if (res.extraType === 'no-ball') return { text: 'NO BALL · FREE HIT', tone: 'red' };
  if (res.freeHitSaved) return { text: 'FREE HIT · NOT OUT', tone: 'blue' };
  if (res.wicket) return { text: `OUT · ${res.wicket.toUpperCase()}`, tone: 'red' };
  if (res.lbw?.onFieldOut) return { text: 'HOWZAT! OUT LBW', tone: 'red' };
  if (res.lbw) return { text: 'NOT OUT', tone: 'white' };
  if (res.runsOffBat === 6) return { text: 'SIX!', tone: 'gold' };
  if (res.runsOffBat === 4) return { text: 'FOUR!', tone: 'gold' };
  return null;
}

function ballText(st: MatchState, r: BallRecord, names: Record<string, string>): string {
  const res = r.result;
  const what = res.wicket ? `OUT (${res.wicket})` : res.lbw?.onFieldOut ? 'OUT (lbw)' : res.extraType ? `${res.extraType}${res.runsOffBat ? ` +${res.runsOffBat}` : ''}` : res.runsOffBat === 0 ? 'no run' : res.runsOffBat === 1 ? '1 run' : `${res.runsOffBat} runs`;
  return `${r.over - 1}.${r.legalBallInOver + (res.extraType ? 0 : 1)} ${names[r.bowlerId] ?? r.bowlerId} to ${names[r.strikerId] ?? r.strikerId}: ${what}`;
}

export default function MatchPlay({ spec, resume, onExit, onFinished, theme = 'stadium' }: {
  spec: MatchSpec;
  resume?: boolean;
  onExit: () => void;
  onFinished: (record: MatchRecord, before: { reputation: number; confidence: number; money: number }, session: Session) => void;
  theme?: 'stadium' | 'beach';
}) {
  const { career, dispatch, savedMatch, saveMatch } = useCareer();
  const s = career!;
  const [session, setSession] = useState<Session | null>(() => (resume && savedMatch ? savedMatch.session : null));
  const sessRef = useRef(session);
  sessRef.current = session;
  const careerRef = useRef(career);
  careerRef.current = career;
  const [phase, setPhase] = useState<Phase>(session ? 'idle' : 'toss');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const setP = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  const endedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [glFailed, setGlFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CricketWorld | null>(null);
  const live = useRef<LiveBall | null>(null);
  const timers = useRef<number[]>([]);
  const [banner, setBanner] = useState<Banner>(null);
  const [shout, setShout] = useState<{ who: string; text: string } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [rec, setRec] = useState<{ dir: Dir; kind: Kind } | null>(null);
  const [timing, setTiming] = useState<{ release: number; arrival: number; w: LiveBall['w'] } | null>(null);
  const [timingResult, setTimingResult] = useState<{ text: string; colour: string } | null>(null);
  const [dir, setDir] = useState<Dir>('straight');
  const [kind, setKind] = useState<Kind>('ground');
  const [bType, setBType] = useState<BowlType>(s.player.bowlStyle === 'spin' ? 'spin' : 'fast');
  const [bLine, setBLine] = useState<Line>('stumps');
  const [bLength, setBLength] = useState<Length>('good');
  const [ticker, setTicker] = useState<{ text: string; tone: string }[]>([]);
  const [toss, setToss] = useState<{ won: boolean; choice?: 'bat' | 'bowl' } | null>(null);
  const [sledge, setSledge] = useState<{ bowler: string; chosen?: string } | null>(null);
  const [umpire, setUmpire] = useState<string | null>(null);
  const [coachNote, setCoachNote] = useState<{ text: string; source: 'ai' | 'rules' } | null>(null);
  const sledgedRef = useRef(false);
  const beach = theme === 'beach';
  const hasKeyboard = typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;
  const aiBowls = beach && (session?.setup.mode ?? spec.kind) === 'quick'; // vs AI on the beach: the computer bowls for you
  const [fieldNow, setFieldNow] = useState<Field | null>(null);
  const [crab, setCrab] = useState<number | null>(null);
  const [intro, setIntro] = useState(false);
  const skipRef = useRef(false);
  const before = useRef({ reputation: s.reputation, confidence: s.confidence, money: s.money });
  const venue = venueById(spec.venueId);
  const assist = s.settings.assist;
  const difficulty = s.settings.difficulty;

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, Math.max(0, ms))); };
  useEffect(() => () => { timers.current.forEach(clearTimeout); window.speechSynthesis?.cancel(); }, []);

  const batters = useMemo(() => (session ? battersOf(session.setup) : {}), [session?.setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = useMemo(() => {
    if (!session) return {} as Record<string, string>;
    const n: Record<string, string> = {};
    for (const b of [...session.setup.us.xi, ...session.setup.them.xi]) n[b.id] = b.name;
    for (const b of [...session.setup.us.bowlers, ...session.setup.them.bowlers]) n[b.id] = b.name;
    n[ME] = s.player.name;
    return n;
  }, [session?.setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = (id: string) => (names[id] ?? id).split(' ').slice(-1)[0];

  // ---------- 3D world ----------
  useEffect(() => {
    let world: CricketWorld | null = null;
    let ro: ResizeObserver | null = null;
    let dead = false;
    import('@/lib/three/world').then(({ CricketWorld: CW }) => {
      if (dead || !canvasRef.current) return;
      try {
        world = new CW(canvasRef.current, { theme });
      } catch {
        setGlFailed(true);
        setReady(true);
        return;
      }
      worldRef.current = world;
      world.setTimeOfDay(venue.time);
      if (theme === 'beach' && !resume) {
        // A slow fly-over of the ground before the first ball.
        world.setMenu(true);
        setIntro(true);
        window.setTimeout(() => { if (worldRef.current) worldRef.current.setMenu(false); setIntro(false); }, 4200);
      }
      const fit = () => {
        const r = wrapRef.current?.getBoundingClientRect();
        if (r) world?.resize(Math.max(1, r.width), Math.max(1, r.height));
      };
      fit();
      ro = new ResizeObserver(fit);
      if (wrapRef.current) ro.observe(wrapRef.current);
      world.loaded.then(() => { if (!dead) setReady(true); });
    }).catch(() => { setGlFailed(true); setReady(true); });
    return () => { dead = true; ro?.disconnect(); world?.dispose(); worldRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Kits for whoever is batting.
  const inningsNo = session?.innings.length ?? 0;
  const battingSide = session ? current(session).batting : 'us';
  useEffect(() => {
    if (!ready || !session || !worldRef.current) return;
    const us = session.setup.us.team.colours, them = session.setup.them.team.colours;
    const kit = (c: { primary: string; secondary: string }) => ({ shirt: c.primary, trousers: c.secondary, cap: c.primary });
    worldRef.current.setKits(battingSide === 'us' ? kit(us) : kit(them), battingSide === 'us' ? kit(them) : kit(us));
    worldRef.current.setFlightScale(difficulty === 'easy' ? 1.35 : difficulty === 'pro' ? 0.92 : 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, inningsNo, battingSide, difficulty]);

  // ---------- Saving ----------
  const commitSession = useCallback((next: Session) => {
    sessRef.current = next;
    setSession(next);
    saveMatch({ session: next, kind: spec.kind, spec, savedAt: Date.now() });
  }, [saveMatch, spec.kind]);

  // ---------- Toss ----------
  function doToss() {
    startAudio();
    const won = Math.random() < 0.5;
    if (won) setToss({ won });
    else {
      const choice = Math.random() < 0.5 ? 'bat' : 'bowl';
      setToss({ won, choice });
    }
  }
  function startMatch(weBatFirst: boolean) {
    const setup = buildSetup(s, spec, weBatFirst ? 'us' : 'them', Math.floor(Math.random() * 1e9));
    const sess = createSession(setup);
    commitSession(sess);
    setP('idle');
  }

  // Beach Edition: the toss happened on its own screen, so start once the fly-over ends.
  useEffect(() => {
    if (!session && spec.batFirst && ready && !intro && phase === 'toss') startMatch(spec.batFirst === 'us');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, intro, phase, session]);

  // ---------- The driver: what happens next ----------
  useEffect(() => {
    if (!ready || !session || phase !== 'idle') return;
    const step = nextStep(session);
    const st = current(session).state;
    if (step === 'sim') {
      setP('sim');
      later(runSim, skipRef.current ? 0 : 120);
    } else if (step === 'bat') {
      // Sledging (career): the bowler gets personal once you are settled in.
      const faced = st.log.filter((b) => b.strikerId === ME && !b.result.extraType).length;
      if (spec.kind === 'career' && !sledgedRef.current && faced >= 3 && current(session).batting === 'us') {
        sledgedRef.current = true;
        const bowlerName = names[st.currentBowlerId ?? ''] ?? session.setup.them.bowlers[0].name;
        setSledge({ bowler: bowlerName });
        setP('sledge');
        say(`Oi, ${s.player.name.split(' ')[0]}! Enjoy the next ball, it's going at your head.`, { lang: 'en-IN', pitch: 0.8, rate: 1.1 });
        return;
      }
      if (!careerRef.current?.flags.seenBatTip) { setP('tip-bat'); return; }
      setP('wait');
      prepareBatBall();
    } else if ((step === 'bowl-start' || step === 'bowl') && aiBowls && skipRef.current) {
      // "Skip to my batting": play the rest of their innings straight away.
      runSim2();
    } else if (step === 'bowl-start' && aiBowls) {
      commitSession(startPlayerOver(session)); // the AI picks your bowler too
    } else if (step === 'bowl' && aiBowls) {
      setP('bowl-setup');
      bowlNow(undefined, true); // the AI bowls for your side; you watch their batters
    } else if (step === 'bowl-start') {
      skipRef.current = false;
      if (session.setup.mode !== 'career') { setP('pick-bowler'); return; } // you choose who bowls, like a captain
      if (playerControlsAll(session)) { commitSession(startPlayerOver(session)); return; }
      setP('your-over');
    } else if (step === 'bowl') {
      skipRef.current = false;
      if (!careerRef.current?.flags.seenBowlTip) { setP('tip-bowl'); return; }
      setupBowling();
    } else if (step === 'review') {
      setP('review');
    } else if (step === 'break') {
      skipRef.current = false;
      setP('break');
    } else if (step === 'super') {
      skipRef.current = false;
      setP('super');
      roar(1);
      say('It is a tie! We are going to a Super Over!', VOICES.commentator);
    } else if (step === 'done') {
      endMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, session, phase]);

  function pushTicker(st: MatchState, r: BallRecord) {
    const tone = r.result.wicket || r.result.lbw?.onFieldOut ? 'w' : r.result.runsOffBat >= 4 ? 'b' : '';
    setTicker((t) => [{ text: ballText(st, r, names), tone }, ...t].slice(0, 6));
  }

  /** Simulate every ball until it's your turn to bat (or the match ends). */
  function runSim2() {
    let sess = sessRef.current!;
    let guard = 0;
    while (guard++ < 400) {
      const st0 = current(sess).state;
      const step = nextStep(sess);
      if (step === 'bowl-start') { sess = startPlayerOver(sess); continue; }
      if (step !== 'bowl' && step !== 'sim') break;
      const r = simulateBall(st0, batters, { pickBowler: (x) => aiPickBowler(x) });
      sess = withState(sess, r.state.pendingReview ? confirmLbw(r.state) : r.state);
      pushTicker(current(sess).state, r.record);
    }
    skipRef.current = false;
    commitSession(sess);
    setP('idle');
  }

  function runSim() {
    if (phaseRef.current !== 'sim') return;
    let sess = sessRef.current!;
    // Skip: play every simulated ball until it's your turn again.
    let guard = 0;
    do {
      const r = simulateStep(sess, batters);
      sess = r.session;
      if (r.record) pushTicker(current(sess).state, r.record);
      guard++;
    } while (skipRef.current && nextStep(sess) === 'sim' && guard < 400);
    commitSession(sess);
    setP('idle');
  }

  // ---------- Batting ----------
  async function prepareBatBall() {
    const sess = sessRef.current!;
    let st = current(sess).state;
    const team = sess.setup.them.team;
    const myBalls = st.log.filter((b) => b.strikerId === ME);
    const req: CoachRequest = {
      rivalId: team.id,
      level: team.level === 'international' ? 3 : team.level === 'franchise' ? 2 : 1,
      needBowler: !st.currentBowlerId,
      eligibleBowlerIds: eligibleBowlers(st).map((b) => b.id),
      currentBowlerId: st.currentBowlerId,
      overNumber: st.overNumber,
      totalOvers: st.totalOvers,
      legalBallsThisOver: st.legalBallsThisOver,
      runsNeeded: st.target === null ? Math.max(0, Math.round(st.totalOvers * 8.2) - st.runs) : runsNeeded(st),
      firstInnings: st.target === null,
      ballsLeft: st.ballsLeft,
      wicketsInHand: st.wicketsInHand,
      freeHit: st.freeHit,
      bouncersThisOver: st.bouncersThisOver,
      lateFinalOverPenalty: st.lateFinalOverPenalty,
      grudge: careerRef.current?.flags.sledgedBack ? 1 : 0,
      ballIndex: st.deliveries,
      history: playHistorySummary(playerControlsAll(sess) ? st.log : myBalls),
      wantSledge: false,
    };
    const plan = await fetchCoachPlan(req);
    if (phaseRef.current !== 'wait') return;
    if (!st.currentBowlerId) {
      const ok = eligibleBowlers(st).some((b) => b.id === plan.bowlerId);
      st = startOver(st, ok ? plan.bowlerId : eligibleBowlers(st)[0].id);
    }
    setCoachNote({ text: plan.reason, source: plan.source });
    launchBatBall(st, plan.deliveryId, plan.field, assist, plan);
  }

  /** The ball is coming: start the run-up and give the batter the timing bar. */
  function launchBatBall(st: MatchState, deliveryId: DeliveryId, field: Field, showTip: boolean, plan?: CoachPlan, delayMs = 700) {
    const bowler = st.bowlers.find((b) => b.id === st.currentBowlerId)!;
    const world = worldRef.current;
    const c = careerRef.current!;
    const ws = windowScale(c, Boolean(c.flags.rattled));
    const w = timingWindows(bowler.kmh, false, ws);
    world?.settle();
    world?.setBowler(bowler.name);
    world?.setField(field);
    setFieldNow(field);
    const r = showTip ? recommend(deliveryId, field) : null;
    setRec(r ? { dir: r.dir, kind: r.kind } : null);
    setHint(null);
    setWhy(null);
    setUmpire(null);
    setTimingResult(null);
    later(() => {
      if (phaseRef.current !== 'wait') return;
      const t = world ? world.startDelivery(deliveryId, bowler.kmh) : { release: performance.now() + 1500, arrival: performance.now() + 2500 };
      live.current = { st, deliveryId, field, kmh: bowler.kmh, release: t.release, arrival: t.arrival, w, ws, done: false, plan };
      setTiming({ release: t.release, arrival: t.arrival, w });
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setP('bat-live');
      // The hint appears as the ball is released (you can read the delivery from the hand).
      if (r) later(() => { if (live.current && !live.current.done) setHint(r.text); }, t.release - performance.now());
      later(() => resolveBat(null), t.arrival + w.edge + 80 - performance.now());
    }, delayMs);
  }

  function hit() {
    startAudio();
    const b = live.current;
    if (!b || b.done || phaseRef.current !== 'bat-live') return;
    const now = performance.now();
    if (now < b.release - 150) {
      // Too soon: the bowler hasn't let go yet. Say so, so it doesn't feel like the key did nothing.
      setTimingResult({ text: 'WAIT FOR THE BALL', colour: '#ffffff' });
      later(() => setTimingResult((t) => (t?.text === 'WAIT FOR THE BALL' ? null : t)), 700);
      return;
    }
    const { shot, rescued } = makeShot(dir, kind, b.deliveryId, b.field, difficulty, now - b.arrival);
    worldRef.current?.playShot(shot);
    const a = Math.abs(shot.timingErrMs);
    if (a <= b.w.edge) batCrack(a <= b.w.perfect ? 1 : a <= b.w.good ? 0.7 : 0.35, Math.max(0, -shot.timingErrMs));
    const text = a <= b.w.perfect ? 'PERFECT' : a <= b.w.good ? (shot.timingErrMs < 0 ? 'GOOD · EARLY' : 'GOOD · LATE') : shot.timingErrMs < 0 ? 'TOO EARLY' : 'TOO LATE';
    setTimingResult({ text, colour: a <= b.w.perfect ? '#3ddc84' : a <= b.w.good ? '#f5c542' : '#ff5a4f' });
    resolveBat(shot, rescued);
  }

  function resolveBat(shot: ShotInput | null, rescued = false) {
    const b = live.current;
    if (!b || b.done) return;
    b.done = true;
    if (!shot) setTimingResult({ text: 'LEFT ALONE', colour: '#cfd8d3' });
    const { state, record } = bowlBall(b.st, { deliveryId: b.deliveryId, field: b.field, shot, windowScale: b.ws });
    const playedKind: Kind | null = shot ? kind : null;
    animateOutcome(state, record, () => {
      if (assist) setWhy(explain(record, playedKind, rescued));
      // Answering the sledge with the bat.
      const c = careerRef.current;
      if (c?.flags.answerWithBat && record.strikerId === ME && !record.result.extraType) {
        if (record.result.runsOffBat >= 4) {
          dispatch({ type: 'flags', flags: { answerWithBat: false }, effects: { confidence: 4, reputation: 2, rel: { coach: { respect: 3 } } } });
          setShout({ who: 'Commentator', text: 'That is the answer! The bowler has nothing to say now.' });
        } else if (record.result.wicket) dispatch({ type: 'flags', flags: { answerWithBat: false } });
      }
    });
  }

  /** Banner, voices and crowd, the 3D replay, then save the ball. */
  function animateOutcome(state: MatchState, record: BallRecord, after?: () => void) {
    setP('anim');
    // Save the result now, so refreshing during the replay can't undo a wicket.
    saveMatch({ session: withState(sessRef.current!, state), kind: spec.kind, spec, savedAt: Date.now() });
    setTiming(null);
    setHint(null);
    const r = record.result;
    const world = worldRef.current;
    const delay = Math.max(0, (live.current?.arrival ?? performance.now()) - performance.now());
    later(() => {
      const bn = bannerFor(record);
      if (beach && (r.runsOffBat === 4 || r.runsOffBat === 6) && !r.extraType) { setCrab(r.runsOffBat); later(() => setCrab(null), 2600); }
      else setBanner(bn);
    }, delay);
    const bowlerFirst = short(record.bowlerId);
    if (r.extraType === 'wide') later(() => say('Wide ball.', VOICES.umpire), delay + 200);
    else if (r.extraType === 'no-ball') later(() => say('No ball! Free hit.', VOICES.umpire), delay + 200);
    else if (r.lbw) { later(padThud, delay); later(() => { setShout({ who: bowlerFirst, text: 'Howzat?!' }); say('Howzat?!', { lang: 'en-IN', pitch: 1.1, rate: 1.2 }); }, delay + 200); }
    else if (r.wicket === 'bowled') later(() => { stumpsHit(); roar(0.9); }, delay + 150);
    else if (r.wicket) later(() => roar(0.9), delay + 900);
    else if (r.runsOffBat === 6) later(() => roar(1), delay + 600);
    else if (r.runsOffBat === 4) later(() => roar(0.65), delay + 900);
    later(() => say(r.description, VOICES.commentator, { queue: true }), delay + 700);
    if (r.ruleRefs.length || r.extraType || r.freeHitSaved) fetchUmpire(r.description, r.ruleRefs).then((u) => setUmpire(u.explanation ? u.explanation.split('. ').slice(0, 2).join('. ') : null));
    const done = () => {
      pushTicker(state, record);
      const sess = sessRef.current!;
      commitSession(withState(sess, state));
      after?.();
      if (state.currentBowlerId === null && state.status === 'live' && !state.pendingReview) later(() => setBanner({ text: 'END OF OVER', tone: 'white' }), 300);
      later(() => { setBanner(null); setShout(null); setTimingResult(null); live.current = null; if (phaseRef.current === 'anim') setP('idle'); }, 1500);
    };
    if (world && !glFailed) world.playOutcome(record).then(done);
    else later(done, delay + 600);
  }

  // Keyboard: A/D or arrows aim, W loft, S defend, Space hit (or bowl).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (phaseRef.current === 'bowl-setup') {
        if (k === 'a' || k === 'arrowleft') setBLine((l) => (l === 'leg' ? 'stumps' : 'off'));
        else if (k === 'd' || k === 'arrowright') setBLine((l) => (l === 'off' ? 'stumps' : 'leg'));
        else if (k === 'w' || k === 'arrowup') setBLength((l) => (l === 'short' ? 'good' : 'full'));
        else if (k === 's' || k === 'arrowdown') setBLength((l) => (l === 'full' ? 'good' : 'short'));
        else if (k === ' ' || k === 'enter') { e.preventDefault(); bowlNow(); }
        return;
      }
      if (k === 'a' || k === 'arrowleft') { e.preventDefault(); setDir((d) => (beach ? (d === 'right' ? 'straight' : 'left') : d === 'left' ? 'straight' : 'left')); }
      else if (k === 'd' || k === 'arrowright') { e.preventDefault(); setDir((d) => (beach ? (d === 'left' ? 'straight' : 'right') : d === 'right' ? 'straight' : 'right')); }
      else if (k === 'w' || k === 'arrowup') { e.preventDefault(); setKind((x) => (x === 'loft' ? 'ground' : 'loft')); }
      else if (k === 's' || k === 'arrowdown') { e.preventDefault(); setKind((x) => (x === 'defend' ? 'ground' : 'defend')); }
      else if (k === ' ' || e.code === 'Space') { e.preventDefault(); hit(); }
    };
    const onUp = (e: KeyboardEvent) => { if (e.key === ' ' || e.code === 'Space') e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp); };
  });

  // The batter shuffles across the crease with the chosen direction (left / right keys).
  useEffect(() => {
    worldRef.current?.setBatterShift(dir === 'left' ? 1 : dir === 'right' ? -1 : 0);
  }, [dir]);

  // Reset the shot choice after each ball.
  useEffect(() => {
    if (phase === 'wait') { setDir('straight'); setKind('ground'); }
  }, [phase]);

  // ---------- Bowling ----------
  function bowlerNow() {
    const st = current(sessRef.current!).state;
    return st.bowlers.find((b) => b.id === st.currentBowlerId)!;
  }

  function setupBowling() {
    const st = current(sessRef.current!).state;
    const bowler = st.bowlers.find((b) => b.id === st.currentBowlerId)!;
    const striker = batters[st.strikerId];
    const sug = suggestBowl(bowler.type, striker?.weakVs ?? [], st.bouncersThisOver >= 1);
    const types = bowler.type === 'spin' ? SPIN_TYPES : PACE_TYPES;
    if (!types.includes(bType) || (bType === 'bouncer' && st.bouncersThisOver >= 1)) setBType(types[0]);
    if (s.settings.autoBowl || assist) { setBType(sug.type); setBLine(sug.line); setBLength(sug.length); }
    setHint(assist ? `${short(st.strikerId)}: ${sug.text}` : null);
    worldRef.current?.settle();
    worldRef.current?.setBowler(bowler.name);
    setP('bowl-setup');
    if (s.settings.autoBowl) later(() => { if (phaseRef.current === 'bowl-setup') bowlNow(sug); }, 1400);
  }

  function bowlNow(force?: { type: BowlType; line: Line; length: Length }, byAi = false) {
    startAudio();
    if (phaseRef.current !== 'bowl-setup') return;
    const sess = sessRef.current!;
    const st = current(sess).state;
    const bowler = bowlerNow();
    const type = force?.type ?? bType, line = force?.line ?? bLine, length = force?.length ?? bLength;
    const aiPlan = byAi ? aiBowlPlan(bowler, st, mulberry32((st.seed ^ Math.imul(st.deliveries + 3, 0x85ebca6b)) >>> 0)) : null;
    const d = aiPlan ? aiPlan.deliveryId : deliveryFor(bowler.type, type, line, length);
    const field = aiPlan ? aiPlan.field : repairField(FIELD_FOR[d], st);
    if (sess.setup.mode === 'versus') {
      // Two players: the other person bats this ball. No tip, so the delivery stays a surprise.
      setHint(null);
      setP('wait');
      launchBatBall(st, d, field, false, undefined, 300);
      return;
    }
    const batter = batters[st.strikerId] ?? { id: st.strikerId, name: st.strikerId, role: 'bat', skill: 0.4, aggression: 0.4, weakVs: [] };
    const rng = mulberry32((st.seed ^ Math.imul(st.deliveries + 11, 0x9e3779b1)) >>> 0);
    const shot = aiShot(d, field, batter, bowler.kmh, { runsNeeded: st.target === null ? null : st.target - st.runs, ballsLeft: st.ballsLeft, wicketsInHand: st.wicketsInHand, totalBalls: st.totalOvers * 6 }, rng);
    const { state, record } = bowlBall(st, { deliveryId: d, field, shot });
    const world = worldRef.current;
    world?.setField(field);
    setFieldNow(field);
    const t = world ? world.startDelivery(d, bowler.kmh) : { release: performance.now() + 1500, arrival: performance.now() + 2400 };
    live.current = { st, deliveryId: d, field, kmh: bowler.kmh, release: t.release, arrival: t.arrival, w: timingWindows(bowler.kmh), ws: 1, done: true };
    setP('bowl-live');
    setHint(null);
    setWhy(null);
    setUmpire(null);
    const contact = t.arrival + (shot ? shot.timingErrMs : 60);
    if (shot) later(() => world?.playShot(shot), contact - performance.now());
    later(() => animateOutcome(state, record, () => {
      if (!assist) return;
      const res = record.result;
      if (res.wicket || res.lbw?.onFieldOut) setWhy(`Wicket! ${DELIVERIES[d].label} did the job.`);
      else if (res.runsOffBat >= 4) setWhy(DELIVERIES[d].loftable ? `${DELIVERIES[d].label}s are easy to hit in the air. Try a yorker or a slower ball.` : 'Hit for a boundary. Change your line or length.');
      else if (res.extraType === 'no-ball' && d === 'bouncer') setWhy('Only one bouncer is allowed each over. A second one is a no-ball.');
    }), contact - performance.now() + 30);
  }

  // ---------- Reviews, breaks and the end ----------
  function review(take: boolean) {
    const sess = sessRef.current!;
    const st = current(sess).state;
    if (take && st.reviewsLeft > 0) {
      const r = reviewLbw(st);
      setBanner({ text: r.overturned ? 'NOT OUT · OVERTURNED' : 'OUT · DECISION STANDS', tone: r.overturned ? 'blue' : 'red' });
      say(r.overturned ? 'The decision is overturned. Not out!' : 'The decision stands. Out.', VOICES.commentator);
      setWhy(r.reason);
      commitSession(withState(sess, r.state));
    } else {
      commitSession(withState(sess, confirmLbw(st)));
    }
    later(() => { setBanner(null); setP('idle'); }, 1600);
  }

  function endMatch() {
    if (endedRef.current) return;
    endedRef.current = true;
    const sess = finish(sessRef.current!);
    const c = careerRef.current!;
    const record = toRecord(sess, c.day, sess.setup.them.team.id);
    saveMatch(null);
    if (spec.kind === 'career') dispatch({ type: 'match-done', record });
    else if (spec.kind === 'exhibition') dispatch({ type: 'exhibition-done', record });
    onFinished(record, before.current, sess);
  }

  function resolveSledge(choiceId: string) {
    dispatch({ type: 'resolve', eventId: 'sledge', choiceId });
    setSledge((x) => (x ? { ...x, chosen: choiceId } : x));
  }

  // ---------- Render ----------
  const st = session ? current(session).state : null;
  const us = session?.setup.us.team ?? teamById(spec.beach?.ourTeam ?? s.teamId);
  const them = session?.setup.them.team ?? teamById(spec.opponentId);
  const batTeam = battingSide === 'us' ? us : them;
  const bowlerId = st?.currentBowlerId ?? live.current?.st.currentBowlerId ?? st?.lastOverBowlerId ?? null;
  const figs = (id: string) => {
    if (!st) return '';
    let r = 0, b = 0, w = 0;
    for (const x of st.log) if (x.bowlerId === id) { r += x.result.runsOffBat + x.result.extras; if (!x.result.extraType) b++; if (x.result.wicket || x.result.lbw?.onFieldOut) w++; }
    return `${w}-${r} (${over(b)})`;
  };
  const batFig = (id: string) => {
    if (!st) return '';
    let r = 0, b = 0;
    for (const x of st.log) if (x.strikerId === id) { r += x.result.runsOffBat; if (!x.result.extraType) b++; }
    return `${r} (${b})`;
  };
  const thisOver = st ? st.log.filter((x) => x.over === st.overNumber - (st.currentBowlerId ? 0 : 1) && x.bowlerId === (st.currentBowlerId ?? st.lastOverBowlerId)) : [];
  const ctx = st
    ? st.target === null
      ? { text: inningsNo === 1 ? '1st innings' : inningsNo > 2 ? 'Super Over' : '', blue: true }
      : { text: `Need ${Math.max(0, st.target - st.runs)} off ${st.ballsLeft}`, blue: false }
    : null;
  const types = st && bowlerId ? (st.bowlers.find((b) => b.id === bowlerId)?.type === 'spin' ? SPIN_TYPES : PACE_TYPES) : PACE_TYPES;
  const sug = phase === 'bowl-setup' && st ? suggestBowl(st.bowlers.find((b) => b.id === bowlerId)?.type ?? 'pace', batters[st.strikerId]?.weakVs ?? [], st.bouncersThisOver >= 1) : null;
  const deliveryPreview = phase === 'bowl-setup' && st && bowlerId ? DELIVERIES[deliveryFor(st.bowlers.find((b) => b.id === bowlerId)?.type ?? 'pace', bType, bLine, bLength)] : null;
  const ev = EVENTS.sledge;
  const versus0 = spec.kind === 'versus';
  const versus = session?.setup.mode === 'versus';

  return (
    <div className="mx" ref={wrapRef} data-phase={phase} data-step={session ? nextStep(session) : "none"}>
      {!glFailed && <canvas ref={canvasRef} aria-label="3D cricket stadium" />}
      {glFailed && <div className="cc-center" style={{ background: 'radial-gradient(100% 70% at 50% 30%, #145233, #07090b)' }}><p className="dim">3D graphics are not available on this device. The match still works.</p></div>}
      {!ready && <div className="cc-center"><div><div className="cc-spinner" /><p className="dim">Loading players and stadium…</p></div></div>}

      <div className={beach ? 'bx-pause' : 'mx-exit'}><button className="cc-back" style={{ position: 'static' }} onClick={() => { const p = phaseRef.current; if (p === 'paused') setP(session ? 'idle' : 'toss'); else if (p !== 'bat-live' && p !== 'bowl-live') setP('paused'); }}>{phase === 'paused' ? 'Resume' : 'Pause'}</button></div>

      {st && beach && (
        <>
          <ScoreBox short={batTeam.short} colour={batTeam.colours.primary} st={st} wkts={(inningsNo > 2 ? 2 : 10) - st.wicketsInHand} names={names} thisOver={thisOver} />
          <Radar field={fieldNow} />
          {bowlerId && (phase === 'wait' || phase === 'bat-live' || phase === 'bowl-setup' || phase === 'bowl-live') && <BowlerBar bowler={names[bowlerId] ?? ''} batter={names[st.strikerId] ?? ''} />}
          {st.freeHit && <div className="bx-free">FREE HIT</div>}
        </>
      )}
      {crab !== null && <Crab runs={crab} />}
      {aiBowls && st && battingSide === 'them' && (phase === 'bowl-live' || phase === 'anim' || phase === 'bowl-setup') && (
        <button className="bx-skip" onClick={() => { skipRef.current = true; }}>Skip to my batting ›</button>
      )}
      {intro && <div className="bx-intro"><h3>{spec.competition}</h3><h1>{venue.name}</h1><p>{us.nation} v {them.nation}</p></div>}
      {st && !beach && (
        <>
          <div className="scorebug" style={{ ['--team' as string]: batTeam.colours.primary }}>
            <div className="sb-team">{batTeam.short}</div>
            <div className="sb-score">{st.runs}/{(inningsNo > 2 ? 2 : 10) - st.wicketsInHand} <small>{over(ballsBowled(st))}</small></div>
            {ctx?.text && <div className={`sb-ctx ${ctx.blue ? 'blue' : ''}`}>{ctx.text}</div>}
            {st.freeHit && <div className="sb-ctx" style={{ background: 'var(--cc-red)', color: '#fff' }}>FREE HIT</div>}
          </div>
          <div className="mx-side">
            <div className={`line ${st.strikerId === ME ? 'me' : ''}`}>{names[st.strikerId]} * {batFig(st.strikerId)}</div>
            <div className={`line ${st.nonStrikerId === ME ? 'me' : ''}`}>{names[st.nonStrikerId]} {batFig(st.nonStrikerId)}</div>
            {bowlerId && <div className={`line ${bowlerId === ME ? 'me' : ''}`} style={{ borderLeftColor: 'var(--cc-red)' }}>{names[bowlerId]} {figs(bowlerId)}</div>}
            {thisOver.length > 0 && (
              <div className="thisover" aria-label="This over">
                {thisOver.map((x, i) => {
                  const r = x.result;
                  const out = r.wicket || r.lbw?.onFieldOut;
                  return <span key={i} className={out ? 'w' : r.runsOffBat === 6 ? 'b6' : r.runsOffBat === 4 ? 'b4' : ''}>{out ? 'W' : r.extraType === 'wide' ? 'wd' : r.extraType === 'no-ball' ? 'nb' : r.runsOffBat || '•'}</span>;
                })}
              </div>
            )}
          </div>
        </>
      )}

      {banner && <div className={`mx-banner ${banner.tone}`}>{banner.text}</div>}
      {shout && <div className="mx-shout"><b>{shout.who}:</b> “{shout.text}”</div>}
      {hint && (phase === 'bat-live' || phase === 'bowl-setup') && <div className="mx-hint">{phase === 'bat-live' ? 'Tip: ' : ''}{hint}</div>}
      {(why || umpire) && (phase === 'anim' || phase === 'wait' || phase === 'bowl-setup' || phase === 'idle') && (
        <div className="mx-why">{why}{why && umpire ? <br /> : null}{umpire && <span className="dim small">Umpire: {umpire}</span>}</div>
      )}

      {/* Timing bar while the ball is coming */}
      {(phase === 'bat-live' || (phase === 'anim' && timingResult)) && (
        <div className="tbar" data-arrival={timing?.arrival} data-release={timing?.release} data-good={timing?.w.good} data-perfect={timing?.w.perfect}>
          {timingResult && <div className="tbar-result" style={{ color: timingResult.colour }}>{timingResult.text}</div>}
          {timing && <TimingBar {...timing} />}
          {!timingResult && <div className="tbar-labels"><span>EARLY</span><span style={{ color: '#3ddc84' }}>PERFECT</span><span>LATE</span></div>}
        </div>
      )}

      {/* Batting controls: Beach Edition (tap anywhere to play the shot) */}
      {beach && st && (phase === 'wait' || phase === 'bat-live') && (
        <>
          <button className="bx-tap" aria-label="Play the shot (tap anywhere or press Space)" onPointerDown={(e) => { e.preventDefault(); hit(); }} />
          <ShotControls dir={dir} kind={kind} setDir={setDir} setKind={setKind} live={phase === 'bat-live'} rec={rec} />
          {phase === 'bat-live' && <div className="bx-taphint">{hasKeyboard ? 'Press SPACE to hit' : 'Tap the screen to hit'}</div>}
        </>
      )}

      {/* Batting controls */}
      {!beach && st && (phase === 'wait' || phase === 'bat-live' || (phase === 'anim' && battingSide === 'us' && session?.setup && (playerControlsAll(session) || live.current?.st.strikerId === ME))) && (
        <div className="pad">
          <div>
            <div className="pad-left">
              <button className={`pbtn ${dir === 'left' ? 'on' : ''} ${rec?.dir === 'left' && phase === 'bat-live' ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setDir((d) => (d === 'left' ? 'straight' : 'left')); }}>Left<small>off side · A</small></button>
              <button className={`pbtn ${dir === 'right' ? 'on' : ''} ${rec?.dir === 'right' && phase === 'bat-live' ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setDir((d) => (d === 'right' ? 'straight' : 'right')); }}>Right<small>leg side · D</small></button>
              <button className={`pbtn loft ${kind === 'loft' ? 'on' : ''} ${rec?.kind === 'loft' && phase === 'bat-live' ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setKind((k) => (k === 'loft' ? 'ground' : 'loft')); }}>Loft<small>in the air · W</small></button>
              <button className={`pbtn def ${kind === 'defend' ? 'on' : ''} ${rec?.kind === 'defend' && phase === 'bat-live' ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setKind((k) => (k === 'defend' ? 'ground' : 'defend')); }}>Defend<small>block it · S</small></button>
            </div>
            <div className="keys">{dir === 'straight' ? 'Straight' : dir === 'left' ? 'To the left' : 'To the right'} · {kind === 'loft' ? 'in the air' : kind === 'defend' ? 'defensive' : 'along the ground'}</div>
          </div>
          <button className={`hitbtn ${phase === 'bat-live' ? 'live' : ''}`} disabled={phase !== 'bat-live'} onPointerDown={(e) => { e.preventDefault(); hit(); }} aria-label="Hit (Space)">HIT</button>
        </div>
      )}

      {/* Bowling controls */}
      {st && phase === 'bowl-setup' && versus && <div className="mx-hint" style={{ background: 'rgba(0,0,0,0.75)' }}>Player {battingSide === 'us' ? 2 : 1}: choose your ball. Player {battingSide === 'us' ? 1 : 2}, no peeking!</div>}
      {st && phase === 'bowl-setup' && (
        <div className="pad">
          <div className="bowl-sel">
            <div className="bowl-row"><span>TYPE</span>{types.map((t) => {
              const banned = t === 'bouncer' && st.bouncersThisOver >= 1;
              return <button key={t} disabled={banned} title={banned ? 'Only one bouncer each over' : undefined} className={`${bType === t ? 'on' : ''} ${sug?.type === t ? 'rec' : ''}`} onClick={() => setBType(t)}>{banned ? 'Bouncer used' : TYPE_LABEL[t]}</button>;
            })}</div>
            <div className="bowl-row"><span>LINE</span>{(['off', 'stumps', 'leg'] as Line[]).map((l) => <button key={l} className={`${bLine === l ? 'on' : ''} ${sug?.line === l ? 'rec' : ''}`} onClick={() => setBLine(l)}>{l === 'off' ? 'Outside off' : l === 'stumps' ? 'Stumps' : 'Leg'}</button>)}</div>
            <div className="bowl-row"><span>LENGTH</span>{(['full', 'good', 'short'] as Length[]).map((l) => <button key={l} className={`${bLength === l ? 'on' : ''} ${sug?.length === l ? 'rec' : ''}`} onClick={() => setBLength(l)}>{l}</button>)}</div>
            <div className="keys" style={{ textAlign: 'left' }}>
              {deliveryPreview ? `${deliveryPreview.label}: ${deliveryPreview.short}.` : ''} {st.bouncersThisOver >= 1 && deliveryPreview?.id === 'bouncer' ? 'Careful: a 2nd bouncer this over is a no-ball.' : ''} {s.settings.autoBowl ? 'Auto-bowl is on.' : ''}
            </div>
          </div>
          <button className="hitbtn bowl" onClick={() => bowlNow()} aria-label="Bowl (Space)">BOWL</button>
        </div>
      )}

      {/* Simulated balls */}
      {phase === 'sim' || (ticker.length > 0 && st && session && nextStep(session) === 'sim' && phase === 'idle') ? (
        <div className="ticker">
          <div className="ticker-lines">{ticker.slice(0, 4).map((t, i) => <div key={i} className={t.tone}>{t.text}</div>)}</div>
          <button className="cc-btn" onClick={() => { skipRef.current = true; }}>Skip to my turn</button>
        </div>
      ) : null}
      {versus && st && (phase === 'bowl-setup' || phase === 'wait' || phase === 'bat-live') && (
        <div className="vs-turn">
          <span style={{ background: batTeam.colours.primary }}>{battingSide === 'us' ? 'P1' : 'P2'} BAT · {batTeam.short}</span>
          <span style={{ background: (battingSide === 'us' ? them : us).colours.primary }}>{battingSide === 'us' ? 'P2' : 'P1'} BOWL · {(battingSide === 'us' ? them : us).short}</span>
        </div>
      )}
      {!versus && spec.kind !== 'career' && coachNote && battingSide === 'us' && (phase === 'wait' || phase === 'bat-live') && (
        <div className="ai-card">
          <b>AI captain · {them.coach.name}</b> <span className={`cc-tag ${coachNote.source === 'ai' ? 'blue' : ''}`}>{coachNote.source === 'ai' ? 'Claude' : 'offline rules'}</span>
          <p>{coachNote.text}</p>
        </div>
      )}
      {phase === 'wait' && <div className="mx-hint" style={{ background: 'rgba(0,0,0,0.7)' }}>{bowlerId ? names[bowlerId] : 'The bowler'} is running in…</div>}

      {/* Overlays */}
      {phase === 'toss' && !spec.batFirst && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>{spec.competition} · {venue.name}</h3>
            <h1>{us.short} v {them.short}</h1>
            <p className="dim">{spec.label}. {s.settings.overs} overs a side, real T20 rules{spec.final ? '. This is the final.' : '.'}</p>
            {spec.kind === 'career' && Number(s.flags.suspended ?? 0) > 0 && <p className="gold">You are suspended for this match. You watch from the dressing room while your team plays.</p>}
            {!toss && <button className="cc-btn big" disabled={!ready} onClick={doToss}>{ready ? 'Toss the coin' : 'Loading…'}</button>}
            {toss && versus0 && (
              <>
                <h2 className="gold">{toss.won ? `Player 1 (${us.nation})` : `Player 2 (${them.nation})`} won the toss!</h2>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="cc-btn big" onClick={() => startMatch(toss.won)}>Bat first</button>
                  <button className="cc-btn big blue" onClick={() => startMatch(!toss.won)}>Bowl first</button>
                </div>
              </>
            )}
            {toss?.won && !versus0 && (
              <>
                <h2 className="gold">You won the toss!</h2>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="cc-btn big" onClick={() => startMatch(true)}>Bat first</button>
                  <button className="cc-btn big blue" onClick={() => startMatch(false)}>Bowl first</button>
                </div>
              </>
            )}
            {toss && !toss.won && !versus0 && (
              <>
                <h2>{them.nation} won the toss and chose to {toss.choice} first.</h2>
                <button className="cc-btn big" onClick={() => startMatch(toss.choice === 'bowl')}>{toss.choice === 'bowl' ? "Let's bat" : "Let's bowl"}</button>
              </>
            )}
            <HowTo />
          </div>
        </div>
      )}

      {(phase === 'tip-bat' || phase === 'tip-bowl') && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>{phase === 'tip-bat' ? 'Your turn to bat' : 'Your turn to bowl'}</h3>
            {phase === 'tip-bat' ? (
              <>
                <h1>Watch the line, then HIT</h1>
                <p style={{ fontSize: 18 }}>When the bowler lets go, a white marker slides along the bar. Press the big <b className="gold">HIT</b> button when it is in the <b style={{ color: '#3ddc84' }}>green</b>.</p>
                <p>Want to aim? Tap <b>LEFT</b> or <b>RIGHT</b> first. <b>LOFT</b> hits it in the air (sixes, but you can be caught). <b>DEFEND</b> blocks it safely.</p>
                <p className="dim small">Keyboard: A / D to aim, W loft, S defend, Space to hit. The blue tip tells you a good shot for each ball.</p>
              </>
            ) : (
              <>
                <h1>Pick it, then BOWL</h1>
                <p style={{ fontSize: 18 }}>Choose a <b>TYPE</b> (fast, swing, yorker…), a <b>LINE</b> and a <b>LENGTH</b>, then press the big blue <b>BOWL</b> button.</p>
                <p>The gold outlines are what the coach suggests for this batter. Only one bouncer is allowed each over.</p>
                <p className="dim small">Keyboard: A / D line, W / S length, Space to bowl. Turn on Auto-bowl in My Profile to let the game bowl for you.</p>
              </>
            )}
            <button className="cc-btn big" onClick={() => { dispatch({ type: 'flags', flags: phase === 'tip-bat' ? { seenBatTip: true } : { seenBowlTip: true } }); setP('idle'); }}>Got it</button>
          </div>
        </div>
      )}

      {phase === 'your-over' && st && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>Over {st.overNumber}</h3>
            <h1>The captain throws you the ball</h1>
            <p className="dim">{st.target === null ? `${them.nation} are ${st.runs}/${10 - st.wicketsInHand}.` : `${them.nation} need ${st.target - st.runs} from ${st.ballsLeft} balls.`} Pick a type, line and length, then press BOWL.</p>
            <button className="cc-btn big" onClick={() => { commitSession(startPlayerOver(sessRef.current!)); setP('idle'); }}>Take the ball</button>
          </div>
        </div>
      )}

      {phase === 'review' && st && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>LBW appeal</h3>
            <h1>Given out!</h1>
            <p>{st.log[st.log.length - 1]?.result.description}</p>
            <p className="dim small">You have {st.reviewsLeft} review{st.reviewsLeft === 1 ? '' : 's'} left. Ball-tracking checks where the ball pitched and if it would hit the stumps.</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {st.reviewsLeft > 0 && <button className="cc-btn big blue" onClick={() => review(true)}>Review (DRS)</button>}
              <button className="cc-btn big ghost" onClick={() => review(false)}>Walk off</button>
            </div>
          </div>
        </div>
      )}

      {phase === 'pick-bowler' && session && st && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>Over {st.overNumber} of {st.totalOvers}</h3>
            <h2>{versus ? `Player ${battingSide === 'us' ? 2 : 1} (${(battingSide === 'us' ? them : us).nation}), pick your bowler` : 'Pick your bowler'}</h2>
            <p className="dim small">A bowler can bowl at most {Math.max(1, Math.ceil(st.totalOvers / 5))} over{st.totalOvers > 5 ? 's' : ''} and never two in a row.</p>
            <div style={{ display: 'grid', gap: 8 }}>
              {st.bowlers.map((b) => {
                const ok = eligibleBowlers(st).some((e) => e.id === b.id);
                return (
                  <button key={b.id} className="opt" disabled={!ok} style={{ opacity: ok ? 1 : 0.4 }} onClick={() => { commitSession(startPlayerOver(sessRef.current!, b.id)); setP('idle'); }}>
                    {b.name}<small>{b.style} · {b.kmh} km/h · {figs(b.id)}{ok ? '' : b.id === st.lastOverBowlerId ? ' · bowled the last over' : ' · no overs left'}</small>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {phase === 'super' && session && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>Scores level</h3>
            <h1 className="gold">Super Over!</h1>
            <p style={{ fontSize: 18 }}>One over each, two wickets. {current(session).batting === 'us' ? us.nation : them.nation} batted second, so they bat first. You play every ball for your side.</p>
            <button className="cc-btn big" onClick={() => { commitSession(startSuperOver(sessRef.current!)); setTicker([]); setP('idle'); }}>Play the Super Over</button>
          </div>
        </div>
      )}

      {phase === 'break' && session && st && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>{session.innings.length > 2 ? 'Super Over' : 'Innings break'}</h3>
            <h1>{batTeam.short} {st.runs}/{(session.innings.length > 2 ? 2 : 10) - st.wicketsInHand}</h1>
            <p className="dim">{over(ballsBowled(st))} overs. {battingSide === 'us' ? them.nation : us.nation} need {st.runs + 1} to win from {st.totalOvers * 6} balls.</p>
            {(() => { const f = myFigures(session); return f.bat || f.bowl ? <p>You: {f.bat ? `${f.bat.runs}${f.bat.out ? '' : '*'} (${f.bat.balls})` : ''}{f.bowl ? `${f.bat ? ', ' : ''}${f.bowl.wickets}/${f.bowl.runs}` : ''}</p> : null; })()}
            <button className="cc-btn big" onClick={() => { commitSession(startSecondInnings(sessRef.current!)); setTicker([]); setP('idle'); }}>{session.innings.length > 2 ? 'Next half of the Super Over' : 'Start the chase'}</button>
          </div>
        </div>
      )}

      {phase === 'sledge' && sledge && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>Sledging</h3>
            <h2>{sledge.bowler} walks right up to you.</h2>
            <p style={{ fontSize: 18 }}>“Who picked you, {s.player.name.split(' ')[0]}? Enjoy the next ball, it&apos;s going at your head.”</p>
            {!sledge.chosen ? ev.choices.map((c) => (
              <button key={c.id} className="opt" onClick={() => resolveSledge(c.id)}>{c.label}<small>{c.say}</small></button>
            )) : (
              <>
                <p>{ev.choices.find((c) => c.id === sledge.chosen)!.outcome(s)}</p>
                <div className="fx">{effectChips(ev.choices.find((c) => c.id === sledge.chosen)!.effects(s)).map((c, i) => <span key={i} className={c.up ? 'up' : 'down'}>{c.text}</span>)}</div>
                <button className="cc-btn big" onClick={() => { setSledge(null); setP('idle'); }}>Back to the crease</button>
              </>
            )}
          </div>
        </div>
      )}

      {phase === 'paused' && (
        <div className="mx-overlay">
          <div className="mx-card cc-panel">
            <h3>Paused</h3>
            <h1>{session ? `${batTeam.short} ${st?.runs}/${10 - (st?.wicketsInHand ?? 10)}` : 'Match'}</h1>
            <button className="cc-btn big" onClick={() => setP(session ? 'idle' : 'toss')}>Resume</button>
            <button className="cc-btn ghost" onClick={() => { window.speechSynthesis?.cancel(); onExit(); }}>Save and go home</button>
            {session && <button className="cc-btn ghost" onClick={() => { if (window.confirm('Abandon this match? It will not count.')) { saveMatch(null); onExit(); } }}>Abandon match</button>}
            <HowTo />
          </div>
        </div>
      )}
    </div>
  );
}

/** The timing guide: the white marker reaches the green zone when the ball reaches the bat. */
function TimingBar({ release, arrival, w }: { release: number; arrival: number; w: { perfect: number; good: number; edge: number } }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    let raf = 0;
    const tick = () => { setNow(performance.now()); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const span = Math.max(w.edge * 1.5, 420);
  const start = arrival - span;
  const pos = (t: number) => Math.max(0, Math.min(100, ((t - start) / (2 * span)) * 100));
  const needle = now < release ? 0 : pos(now);
  return (
    <div className="tbar-track">
      <span className="tbar-zone good" style={{ left: `${pos(arrival - w.good)}%`, width: `${pos(arrival + w.good) - pos(arrival - w.good)}%` }} />
      <span className="tbar-zone perfect" style={{ left: `${pos(arrival - w.perfect)}%`, width: `${pos(arrival + w.perfect) - pos(arrival - w.perfect)}%` }} />
      <span className="tbar-needle" style={{ left: `${needle}%` }} />
    </div>
  );
}

function HowTo() {
  return (
    <details className="small">
      <summary className="dim" style={{ cursor: 'pointer' }}>How to play</summary>
      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
        <p><b>Batting:</b> choose LEFT or RIGHT (or nothing for straight), LOFT to hit it in the air or DEFEND to block. Press <b>HIT</b> when the white marker is in the green zone.</p>
        <p><b>Keyboard:</b> A / D aim, W loft, S defend, Space to hit. Not pressing anything leaves the ball.</p>
        <p><b>Bowling:</b> pick a TYPE, LINE and LENGTH, then press <b>BOWL</b> (or Space). Gold outlines show what the coach suggests.</p>
        <p><b>Rules:</b> real T20 rules: one bouncer an over, free hit after a no-ball, fielding restrictions, LBW with reviews.</p>
      </div>
    </details>
  );
}
