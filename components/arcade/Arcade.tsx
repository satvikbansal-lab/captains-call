'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TEAMS, squadFor } from '@/lib/career/world';
import { DELIVERIES, flightTimeMs, timingWindows } from '@/lib/engine/deliveries';
import { FIELD_POSITIONS } from '@/lib/engine/field';
import { bowlBall, confirmLbw, createMatch, eligibleBowlers, playHistorySummary, runsNeeded, startOver } from '@/lib/engine/match';
import { aimFor, recommend, type Dir, type Kind } from '@/lib/engine/controls';
import type { BallRecord, DeliveryId, Field, MatchState, ShotInput } from '@/lib/engine/types';
import type { CoachPlan, CoachRequest } from '@/lib/ai/fallbackCoach';
import { fetchCoachPlan } from '@/lib/client/api';
import { batCrack, roar, startAudio, stumpsHit } from '@/lib/client/audio';

// Captain's Call: Beach Blast. A fast 2D arcade cricket game, built for a laptop
// keyboard. You chase a target against five beach sides. The bowling side is run
// by an AI captain (Claude, with a rule-based fallback) that plans every ball from
// how you have been batting. Runs, wickets and the rules come from the tested
// engine in lib/engine; this file draws it and handles your keys.

// ---------------------------------------------------------------- levels

interface Level { n: number; team: string; target: number; balls: number; wickets: number; pace: number; scale: number; slow: number; assist: 'easy' | 'normal' | 'pro'; blurb: string }
const LEVELS: Level[] = [
  { n: 1, team: 'gulls', target: 18, balls: 12, wickets: 3, pace: 0.86, scale: 1.55, slow: 1.25, assist: 'easy', blurb: 'Warm-up on the sand. Friendly bowlers, slow balls.' },
  { n: 2, team: 'surfers', target: 24, balls: 12, wickets: 3, pace: 0.92, scale: 1.35, slow: 1.12, assist: 'easy', blurb: 'They bang it in short. Watch for the yorker.' },
  { n: 3, team: 'crabs', target: 30, balls: 18, wickets: 3, pace: 0.96, scale: 1.28, slow: 1.05, assist: 'normal', blurb: 'Tricky variations and spin. Never the same ball twice.' },
  { n: 4, team: 'sharks', target: 36, balls: 18, wickets: 3, pace: 1.0, scale: 1.15, slow: 1, assist: 'normal', blurb: 'The AI captain studies your shots and takes them away.' },
  { n: 5, team: 'sharks', target: 17, balls: 6, wickets: 2, pace: 1.06, scale: 0.95, slow: 1, assist: 'normal', blurb: 'SUPER OVER. Six balls, two wickets, 17 to win.' },
];
const SAVE = 'captains-call-arcade-v1';
interface Progress { stars: number[]; best: number[] }
function loadProgress(): Progress {
  try { const r = localStorage.getItem(SAVE); if (r) return JSON.parse(r) as Progress; } catch { /* ignore */ }
  return { stars: [0, 0, 0, 0, 0], best: [0, 0, 0, 0, 0] };
}
function saveProgress(p: Progress) { try { localStorage.setItem(SAVE, JSON.stringify(p)); } catch { /* ignore */ } }

// ---------------------------------------------------------------- app

type Screen = { name: 'title' } | { name: 'levels' } | { name: 'howto' } | { name: 'game'; level: number } | { name: 'result'; level: number; won: boolean; runs: number; wkts: number; balls: number; stars: number; line: string };

export default function Arcade() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [prog, setProg] = useState<Progress>({ stars: [0, 0, 0, 0, 0], best: [0, 0, 0, 0, 0] });
  useEffect(() => { setProg(loadProgress()); }, []);

  // Enter starts from the title screen.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      if (screen.name === 'title') setScreen({ name: 'levels' });
      else if (screen.name === 'result') setScreen(screen.won && screen.level < 5 ? { name: 'game', level: screen.level + 1 } : { name: 'game', level: screen.level });
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [screen]);

  if (screen.name === 'game') {
    return <Game key={`${screen.level}-${Date.now()}`} level={LEVELS[screen.level - 1]} onQuit={() => setScreen({ name: 'levels' })} onEnd={(r) => {
      const p = { stars: [...prog.stars], best: [...prog.best] };
      const i = screen.level - 1;
      p.stars[i] = Math.max(p.stars[i], r.stars);
      p.best[i] = Math.max(p.best[i], r.runs);
      setProg(p); saveProgress(p);
      setScreen({ name: 'result', level: screen.level, ...r });
    }} />;
  }

  const unlocked = (n: number) => n === 1 || prog.stars[n - 2] > 0;
  return (
    <div className="ar">
      <div className="ar-bg" aria-hidden><i className="sky" /><i className="sun" /><i className="sea" /><i className="sand" /><i className="wave" /></div>
      {screen.name === 'title' && (
        <div className="ar-center">
          <div className="ar-logo"><span>CAPTAIN&apos;S CALL</span><b>BEACH BLAST</b></div>
          <p className="ar-tag">Smash sixes on the sand. Outsmart the AI captain.</p>
          <button className="ar-btn big" onClick={() => { startAudio(); setScreen({ name: 'levels' }); }}>PLAY <small>Enter</small></button>
          <button className="ar-btn" onClick={() => setScreen({ name: 'howto' })}>HOW TO PLAY</button>
          <div className="ar-keys"><kbd>Space</kbd> hit <kbd>←</kbd><kbd>→</kbd> move &amp; aim <kbd>↑</kbd> power <kbd>↓</kbd> block</div>
        </div>
      )}
      {screen.name === 'howto' && (
        <div className="ar-center">
          <div className="ar-panel">
            <h2>How to play</h2>
            <p>Chase the target before you run out of balls or wickets. Beat a level to unlock the next. Five levels, the last one is a Super Over.</p>
            <ul>
              <li><kbd>Space</kbd> <b>Hit</b> the ball. Press as the ball reaches the bat. The yellow spot shows where it will bounce.</li>
              <li><kbd>←</kbd> <kbd>→</kbd> <b>Move</b> the batsman across the crease. That is also where you hit: left side, straight or right side.</li>
              <li><kbd>↑</kbd> <b>Power</b> on / off: hit it in the air for six (you can be caught).</li>
              <li><kbd>↓</kbd> <b>Block</b> on / off: safe, but no runs.</li>
              <li><kbd>Esc</kbd> pause. Mouse works too: click to hit.</li>
            </ul>
            <p><b>The AI captain</b> bowls at you. Before every ball it looks at where you hit, whether you are early or late, and picks the delivery and the field to get you out. Its plan shows at the top of the screen.</p>
            <button className="ar-btn" onClick={() => setScreen({ name: 'title' })}>BACK</button>
          </div>
        </div>
      )}
      {screen.name === 'levels' && (
        <div className="ar-center">
          <h2 className="ar-h">Choose a level</h2>
          <div className="ar-levels">
            {LEVELS.map((l) => {
              const t = TEAMS[l.team];
              const open = unlocked(l.n);
              return (
                <button key={l.n} className={`ar-level ${open ? '' : 'locked'}`} disabled={!open} onClick={() => { startAudio(); setScreen({ name: 'game', level: l.n }); }} style={{ ['--tc' as string]: t.colours.primary }}>
                  <span className="num">{l.n === 5 ? 'SO' : l.n}</span>
                  <b>{l.n === 5 ? 'Super Over' : `v ${t.nation}`}</b>
                  <span className="need">{l.target} to win · {l.balls} balls · {l.wickets} wkts</span>
                  <small>{open ? l.blurb : 'Win the level before to unlock'}</small>
                  <span className="stars">{[1, 2, 3].map((s) => <i key={s} className={prog.stars[l.n - 1] >= s ? 'on' : ''}>★</i>)}</span>
                  {prog.best[l.n - 1] > 0 && <span className="best">Best {prog.best[l.n - 1]}</span>}
                </button>
              );
            })}
          </div>
          <button className="ar-btn" onClick={() => setScreen({ name: 'title' })}>BACK</button>
        </div>
      )}
      {screen.name === 'result' && (
        <div className="ar-center">
          <div className="ar-panel result">
            <h1 className={screen.won ? 'win' : 'lose'}>{screen.won ? 'YOU WIN!' : 'OUT OF LUCK'}</h1>
            <div className="ar-stars">{[1, 2, 3].map((s) => <i key={s} className={screen.stars >= s ? 'on' : ''}>★</i>)}</div>
            <p className="big">{screen.runs}/{screen.wkts} from {screen.balls} balls</p>
            <p>{screen.line}</p>
            <div className="row">
              {screen.won && screen.level < 5 && <button className="ar-btn big" onClick={() => setScreen({ name: 'game', level: screen.level + 1 })}>NEXT LEVEL <small>Enter</small></button>}
              {(!screen.won || screen.level === 5) && <button className="ar-btn big" onClick={() => setScreen({ name: 'game', level: screen.level })}>PLAY AGAIN <small>Enter</small></button>}
              <button className="ar-btn" onClick={() => setScreen({ name: 'levels' })}>LEVELS</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- game

type Phase = 'plan' | 'runup' | 'flight' | 'shot' | 'field' | 'between' | 'done';

interface Ball {
  deliveryId: DeliveryId;
  field: Field;
  kmh: number;
  t0: number;       // run-up start
  release: number;
  arrival: number;
  len: number;      // metres from the batter where it bounces
  hBat: number;     // height when it reaches the bat
  line: number;     // sideways (+ = off side, screen right)
  pressed: number | null;
  shot: ShotInput | null;
  record: BallRecord | null;
  next: MatchState | null;
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; c: string; s: number }

const C = 12;     // camera distance behind the batter's crease (m)
const CAM_H = 3.2;
const RUNUP = 1250;

function lengthOf(d: DeliveryId): { len: number; h: number } {
  switch (DELIVERIES[d].length) {
    case 'yorker': return { len: 0.4, h: 0.12 };
    case 'full': return { len: 2.6, h: 0.45 };
    case 'good': return { len: 5.5, h: 0.85 };
    case 'short': return { len: 8.5, h: 1.25 };
    default: return { len: 10.5, h: 1.85 };
  }
}
function lineOf(d: DeliveryId): number {
  switch (DELIVERIES[d].line) {
    case 'off': return 0.22;
    case 'wide-off': return 0.62;
    case 'pads': return -0.22;
    default: return 0.02;
  }
}

function Game({ level, onQuit, onEnd }: { level: Level; onQuit: () => void; onEnd: (r: { won: boolean; runs: number; wkts: number; balls: number; stars: number; line: string }) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const team = TEAMS[level.team];
  const us = TEAMS[level.team === 'surfers' ? 'gulls' : 'surfers'];
  const [hud, setHud] = useState({ runs: 0, wkts: 0, balls: 0, need: level.target, left: level.balls, striker: '', bowler: '', freeHit: false, power: false, block: false, dir: 'straight' as Dir });
  const [ai, setAi] = useState<{ text: string; source: 'ai' | 'rules' } | null>(null);
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: string; id: number } | null>(null);
  const [comment, setComment] = useState('Here we go! Press Space as the ball reaches you.');
  const [tip, setTip] = useState<string | null>(null);

  const G = useRef({
    st: null as MatchState | null,
    phase: 'plan' as Phase,
    phaseAt: 0,
    ball: null as Ball | null,
    plan: null as Promise<CoachPlan> | null,
    dir: 'straight' as Dir,
    kind: 'ground' as Kind,
    shift: 0,         // batter position, animated toward dir
    swingAt: 0,
    swingDir: 'straight' as Dir,
    fieldAnim: null as null | { start: number; dur: number; angle: number; dist: number; height: number; caught: boolean; runs: number; fielder?: { x: number; y: number } },
    stumpsAt: 0,
    shake: 0,
    slowmo: 0,
    particles: [] as Particle[],
    names: {} as Record<string, string>,
    paused: false,
    ended: false,
    myLog: [] as BallRecord[],
  });

  const flash = useCallback((text: string, tone: string) => setToast({ text, tone, id: Math.random() }), []);

  // ---- set up the match
  useEffect(() => {
    const xi = squadFor(us, 31);
    const bowlers = team.bowlers.map((b) => ({ ...b, kmh: Math.round(b.kmh * level.pace), oversLeft: 9 }));
    const st = createMatch({ seed: Math.floor(Math.random() * 1e9), target: level.target, ballsLeft: level.balls, wicketsInHand: level.wickets, startOver: 1, totalOvers: Math.ceil(level.balls / 6), bowlers, batters: xi.map((b) => ({ id: b.id, name: b.name, role: b.role })) });
    const g = G.current;
    (window as unknown as { __arcade?: unknown }).__arcade = g; // read-only hook for automated play-tests
    g.st = st;
    for (const b of xi) g.names[b.id] = b.name;
    for (const b of bowlers) g.names[b.id] = b.name;
    g.phase = 'plan';
    g.phaseAt = performance.now() + 900;
    g.plan = requestPlan(st);
    syncHud();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function requestPlan(st: MatchState): Promise<CoachPlan> {
    const req: CoachRequest = {
      rivalId: team.id, level: Math.min(3, level.n), needBowler: !st.currentBowlerId, eligibleBowlerIds: eligibleBowlers(st).map((b) => b.id),
      currentBowlerId: st.currentBowlerId, overNumber: st.overNumber, totalOvers: st.totalOvers, legalBallsThisOver: st.legalBallsThisOver,
      runsNeeded: runsNeeded(st), ballsLeft: st.ballsLeft, wicketsInHand: st.wicketsInHand, freeHit: st.freeHit, bouncersThisOver: st.bouncersThisOver,
      lateFinalOverPenalty: st.lateFinalOverPenalty, grudge: 0, ballIndex: st.deliveries, history: playHistorySummary(G.current.myLog), wantSledge: false,
    };
    return fetchCoachPlan(req);
  }

  function syncHud() {
    const g = G.current, st = g.st!;
    const balls = level.balls - st.ballsLeft;
    setHud({ runs: st.runs, wkts: level.wickets - st.wicketsInHand, balls, need: Math.max(0, level.target - st.runs), left: st.ballsLeft, striker: g.names[st.strikerId] ?? '', bowler: g.names[st.currentBowlerId ?? st.lastOverBowlerId ?? ''] ?? '', freeHit: st.freeHit, power: g.kind === 'loft', block: g.kind === 'defend', dir: g.dir });
  }

  // ---- input
  const hit = useCallback(() => {
    const g = G.current;
    const b = g.ball;
    if (g.paused || !b || b.pressed !== null) return;
    const now = performance.now();
    if (g.phase === 'runup' || (g.phase === 'flight' && now < b.release + 120)) { flash('WAIT FOR IT', 'white'); return; }
    if (g.phase !== 'flight') return;
    b.pressed = now;
    resolve(now - b.arrival);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const g = G.current;
      const k = e.key;
      if (k === ' ' || e.code === 'Space') { e.preventDefault(); startAudio(); hit(); return; }
      if (k === 'Escape' || k === 'p' || k === 'P') { g.paused = !g.paused; setPaused(g.paused); return; }
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); g.dir = g.dir === 'right' ? 'straight' : 'left'; syncHud(); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); g.dir = g.dir === 'left' ? 'straight' : 'right'; syncHud(); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); g.kind = g.kind === 'loft' ? 'ground' : 'loft'; syncHud(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); g.kind = g.kind === 'defend' ? 'ground' : 'defend'; syncHud(); }
    };
    const up = (e: KeyboardEvent) => { if (e.key === ' ' || e.code === 'Space') e.preventDefault(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit]);

  // ---- the engine decides what happened
  function resolve(errMs: number | null) {
    const g = G.current, b = g.ball!, st = g.st!;
    const shot: ShotInput | null = errMs === null ? null : (() => {
      const aim = aimFor(g.dir, g.kind, b.deliveryId, b.field, level.assist);
      return { angle: aim.angle, lofted: g.kind === 'loft', defend: g.kind === 'defend', timingErrMs: errMs };
    })();
    let { state, record } = bowlBall(st, { deliveryId: b.deliveryId, field: b.field, shot, windowScale: level.scale });
    if (state.pendingReview) state = confirmLbw(state);
    b.shot = shot; b.record = record; b.next = state;
    g.myLog.push(record);
    const r = record.result;
    const now = performance.now();
    if (shot) {
      g.swingAt = now; g.swingDir = g.dir;
      const a = Math.abs(shot.timingErrMs);
      const w = timingWindows(b.kmh, false, level.scale);
      if (r.quality !== 'miss') batCrack(a <= w.perfect ? 1 : a <= w.good ? 0.7 : 0.35);
      if (a <= w.perfect) flash('PERFECT', 'green'); else if (a <= w.good) flash(shot.timingErrMs < 0 ? 'GOOD · EARLY' : 'GOOD · LATE', 'gold'); else flash(shot.timingErrMs < 0 ? 'TOO EARLY' : 'TOO LATE', 'red');
    }
    const contact = shot && r.quality !== 'miss' && !r.extraType;
    g.phase = 'shot';
    g.phaseAt = now;
    if (contact && !(r.wicket === 'bowled' || r.wicket === 'lbw')) {
      // After the swing, cut to the top-down field to follow the ball.
      const caught = r.wicket === 'caught';
      const runs = r.runsOffBat;
      const angle = shot!.angle + (r.quality === 'edge' ? (Math.random() < 0.5 ? 60 : -60) : (Math.random() - 0.5) * 10);
      const dist = caught ? 0 : runs >= 6 ? 1.22 : runs === 4 ? 1.03 : runs === 3 ? 0.86 : runs === 2 ? 0.72 : runs === 1 ? 0.55 : 0.32;
      const height = runs >= 6 || caught || shot!.lofted ? 1 : 0.15;
      g.fieldAnim = { start: now + 380, dur: runs >= 6 ? 1900 : caught ? 1500 : 1500, angle, dist, height, caught, runs, fielder: caught && r.fielder ? fielderXY(r.fielder) : undefined };
      if (runs >= 6) g.slowmo = now + 380;
    } else if (r.wicket === 'bowled') {
      g.stumpsAt = b.arrival; g.shake = now + 500;
    }
    setComment(r.description);
    // what next
    const wait = contact && g.fieldAnim ? 380 + g.fieldAnim.dur + 500 : 1500;
    setTimeout(() => afterBall(), wait);
  }

  function fielderXY(id: string): { x: number; y: number } {
    if (id === 'keeper') return { x: 0, y: 0.12 };
    const p = FIELD_POSITIONS.find((f) => f.id === id);
    if (!p) return { x: 0.3, y: -0.5 };
    const r = p.deep ? 0.9 : 0.42;
    const a = (p.angle * Math.PI) / 180;
    return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
  }

  function afterBall() {
    const g = G.current;
    if (g.ended) return;
    const b = g.ball!;
    const r = b.record!.result;
    g.st = b.next!;
    g.fieldAnim = null;
    const st = g.st;
    if (r.wicket || r.lbw?.onFieldOut) { flash(r.wicket === 'caught' ? 'CAUGHT!' : r.wicket === 'bowled' ? 'BOWLED!' : 'OUT!', 'red'); roar(0.8); g.shake = performance.now() + 400; }
    else if (r.runsOffBat === 6) { flash('SIX!', 'six'); roar(1); burst(g, '#ffd23f'); }
    else if (r.runsOffBat === 4) { flash('FOUR!', 'four'); roar(0.7); burst(g, '#2bd4ff'); }
    else if (r.extraType === 'wide') flash('WIDE +1', 'white');
    else if (r.extraType === 'no-ball') flash('NO BALL · FREE HIT', 'white');
    g.kind = g.kind === 'defend' ? 'ground' : g.kind; // block resets after each ball; power stays until you turn it off
    syncHud();
    if (st.status !== 'live') {
      g.ended = true;
      g.phase = 'done';
      const won = st.status === 'won';
      const balls = level.balls - st.ballsLeft;
      const wk = level.wickets - st.wicketsInHand;
      const stars = !won ? 0 : st.wicketsInHand >= level.wickets - 0 && st.ballsLeft >= 2 ? 3 : st.wicketsInHand >= 2 || st.ballsLeft >= 3 ? 2 : 1;
      const line = won ? `You chased ${level.target} with ${st.ballsLeft} ball${st.ballsLeft === 1 ? '' : 's'} to spare.` : st.wicketsInHand <= 0 ? `All out. You needed ${level.target - st.runs} more.` : `Out of balls. You needed ${level.target - st.runs} more.`;
      if (won) { roar(1); burst(g, '#ffd23f'); burst(g, '#ff6b6b'); }
      setTimeout(() => onEnd({ won, runs: st.runs, wkts: wk, balls, stars, line }), 1700);
      return;
    }
    g.phase = 'between';
    g.phaseAt = performance.now() + 500;
    g.plan = requestPlan(st);
  }

  function burst(g: typeof G.current, c: string) {
    const cv = canvasRef.current; if (!cv) return;
    for (let i = 0; i < 70; i++) g.particles.push({ x: cv.clientWidth / 2, y: cv.clientHeight * 0.35, vx: (Math.random() - 0.5) * 900, vy: -Math.random() * 700 - 150, life: 1.6, c: i % 3 ? c : '#ffffff', s: 3 + Math.random() * 5 });
  }

  async function startBall() {
    const g = G.current;
    let st = g.st!;
    g.phase = 'plan';
    const plan = await (g.plan ?? requestPlan(st));
    if (g.ended) return;
    st = g.st!;
    if (!st.currentBowlerId) {
      const ok = eligibleBowlers(st).some((b) => b.id === plan.bowlerId);
      st = startOver(st, ok ? plan.bowlerId : eligibleBowlers(st)[0].id);
      g.st = st;
    }
    const bowler = st.bowlers.find((b) => b.id === st.currentBowlerId)!;
    const flight = flightTimeMs(bowler.kmh, DELIVERIES[plan.deliveryId]) * level.slow;
    const now = performance.now();
    const { len, h } = lengthOf(plan.deliveryId);
    g.ball = { deliveryId: plan.deliveryId, field: plan.field, kmh: bowler.kmh, t0: now, release: now + RUNUP, arrival: now + RUNUP + flight, len, hBat: h, line: lineOf(plan.deliveryId) + (Math.random() - 0.5) * 0.08, pressed: null, shot: null, record: null, next: null };
    g.phase = 'runup';
    g.phaseAt = now;
    setAi({ text: plan.reason, source: plan.source });
    const rec = level.assist === 'easy' ? recommend(plan.deliveryId, plan.field) : null;
    setTip(rec ? rec.text.replace('LEFT (off side)', 'RIGHT →').replace('RIGHT (leg side)', 'LEFT ←').replace('LOFT it', 'POWER ↑') : null);
    syncHud();
  }

  // ---- main loop: update + draw
  useEffect(() => {
    const cv = canvasRef.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let last = performance.now();
    let pausedAt = 0;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.floor(cv.clientWidth * dpr);
      cv.height = Math.floor(cv.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener('resize', fit);
    const deco = makeDeco();

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const g = G.current;
      let now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Pause freezes every timer by shifting them forward.
      if (g.paused) { if (!pausedAt) pausedAt = now; return; }
      if (pausedAt) {
        const d = now - pausedAt; pausedAt = 0;
        if (g.ball) { g.ball.t0 += d; g.ball.release += d; g.ball.arrival += d; }
        g.phaseAt += d;
        if (g.fieldAnim) g.fieldAnim.start += d;
      }
      // Phase changes
      if (g.phase === 'plan' && g.st && !g.ball && now > g.phaseAt) { g.phaseAt = Infinity; void startBall(); }
      if (g.phase === 'between' && now > g.phaseAt) { g.ball = null; g.phaseAt = Infinity; void startBall(); }
      const b = g.ball;
      if (b && g.phase === 'runup' && now >= b.release) g.phase = 'flight';
      if (b && g.phase === 'flight' && b.pressed === null) {
        const w = timingWindows(b.kmh, false, level.scale);
        if (now > b.arrival + w.edge + 60) { b.pressed = -1; resolve(null); }
      }
      // batter shuffles toward the chosen side
      const tgt = g.dir === 'left' ? -0.42 : g.dir === 'right' ? 0.42 : 0;
      g.shift += (tgt - g.shift) * Math.min(1, dt * 12);
      // slow motion for sixes
      if (g.slowmo && now > g.slowmo + 700) g.slowmo = 0;

      const W = cv.clientWidth, H = cv.clientHeight;
      ctx.save();
      if (g.shake > now) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);
      const inField = g.fieldAnim && now >= g.fieldAnim.start;
      if (inField) drawField(ctx, W, H, g, now);
      else drawPitchView(ctx, W, H, g, now, deco);
      // particles
      for (const p of g.particles) {
        p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.c;
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }
      ctx.globalAlpha = 1;
      g.particles = g.particles.filter((p) => p.life > 0);
      ctx.restore();
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); G.current.ended = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- drawing: behind-the-batter view
  function drawPitchView(ctx: CanvasRenderingContext2D, W: number, H: number, g: typeof G.current, now: number, deco: Deco) {
    const hz = H * 0.3, yNear = H * 0.8;
    const f = ((yNear - hz) * C) / CAM_H;
    const P = (x: number, dz: number, y = 0) => ({ x: W / 2 + (f * x) / dz, y: hz + (f * (CAM_H - y)) / dz, s: f / dz });
    // sky
    let gr = ctx.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, '#2f86d6'); gr.addColorStop(1, '#bfe6fb');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, hz + 1);
    // sun + clouds
    ctx.fillStyle = 'rgba(255,248,210,0.9)'; ctx.beginPath(); ctx.arc(W * 0.82, hz * 0.32, H * 0.05, 0, 7); ctx.fill();
    for (const c of deco.clouds) { const x = ((c.x * W + now * c.v) % (W + 300)) - 150; cloud(ctx, x, c.y * hz, c.s * H); }
    // sea, beach
    const ySea = P(0, 120).y, ySand = P(0, 72).y;
    gr = ctx.createLinearGradient(0, hz, 0, ySea);
    gr.addColorStop(0, '#0f6e9e'); gr.addColorStop(1, '#22b0c8');
    ctx.fillStyle = gr; ctx.fillRect(0, hz, W, ySea - hz + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 6; i++) { const x = ((i * 0.19 + now / 9000) % 1.1) * W - 40; ctx.fillRect(x, ySea - 3 - (i % 2) * 3, 60, 2); }
    // boat
    const bx = ((now / 60) % (W + 200)) - 100;
    ctx.fillStyle = '#d9452b'; ctx.fillRect(bx, hz + 4, 26, 6);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(bx + 12, hz + 4); ctx.lineTo(bx + 12, hz - 16); ctx.lineTo(bx + 24, hz + 2); ctx.fill();
    ctx.fillStyle = '#efd9a6'; ctx.fillRect(0, ySea, W, ySand - ySea + 1);
    // beach life: umbrellas, palms, people
    for (const u of deco.beach) {
      const p = P(u.x, u.z);
      if (u.kind === 'palm') palm(ctx, p.x, p.y, p.s);
      else if (u.kind === 'umb') umbrella(ctx, p.x, p.y, p.s, u.c);
      else person(ctx, p.x, p.y, p.s * 0.9, u.c, Math.sin(now / 300 + u.x) > 0.7);
    }
    // grass with mowing stripes
    for (let z = 72; z > 0; z -= 4) {
      const a = P(0, z + C - 5 > 0.5 ? z : 0.5).y, bb = P(0, Math.max(0.6, z - 4)).y;
      ctx.fillStyle = (Math.floor(z / 4) % 2) ? '#79b443' : '#86c04d';
      ctx.fillRect(0, a, W, bb - a + 1);
    }
    // boundary rope + flags
    const yr = P(0, 66).y;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, yr - 1, W, 2.5);
    for (const fl of deco.flags) { const p = P(fl, 66.5); flag(ctx, p.x, p.y, p.s, now); }
    // pitch (dirt) and creases
    const p1 = P(-1.6, C + 22), p2 = P(1.6, C + 22), p3 = P(1.6, C - 1.2), p4 = P(-1.6, C - 1.2);
    gr = ctx.createLinearGradient(0, p1.y, 0, p4.y);
    gr.addColorStop(0, '#d8c08a'); gr.addColorStop(1, '#c9a96e');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2;
    for (const dz of [C + 20.12, C + 18.9, C, C - 1.22]) { const a = P(-1.4, dz), bb = P(1.4, dz); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(bb.x, bb.y); ctx.stroke(); }
    // fielders in front of the batter
    const b = g.ball;
    const field = b?.field ?? [];
    const figs: { x: number; dz: number; kind: string }[] = [];
    for (const id of field) {
      const pos = FIELD_POSITIONS.find((x) => x.id === id); if (!pos) continue;
      const r = pos.deep ? 58 : 24;
      const a = (pos.angle * Math.PI) / 180;
      const dz = C + Math.cos(a) * r, x = Math.sin(a) * r;
      if (dz > 2) figs.push({ x, dz, kind: 'f' });
    }
    figs.push({ x: 1.6, dz: C + 21.5, kind: 'ump' });
    figs.sort((a, c) => c.dz - a.dz);
    // far stumps
    stumps(ctx, P(0, C + 20.12), false, 0);
    // the bowler
    let bowlerDz = C + 21.5, arm = 0, bob = 0;
    if (b) {
      const t = now - b.t0;
      if (g.phase === 'runup') { bowlerDz = C + 34 - (t / RUNUP) * 12.5; bob = Math.abs(Math.sin(t / 70)) * 0.12; arm = t > RUNUP - 260 ? (t - (RUNUP - 260)) / 260 : 0; }
      else { bowlerDz = C + 21.2 - Math.min(2, (now - b.release) / 400); arm = 1 + Math.min(1, (now - b.release) / 200); }
    } else bowlerDz = C + 34;
    for (const fg of figs) {
      const p = P(fg.x, fg.dz);
      if (fg.kind === 'ump') person(ctx, p.x, p.y, p.s, '#f2f2f2', false, '#222');
      else person(ctx, p.x, p.y, p.s, team.colours.primary, false, team.colours.secondary);
    }
    const bp = P(0.45, bowlerDz, 0);
    bowlerFig(ctx, bp.x, bp.y - bob * bp.s, bp.s, team.colours.primary, team.colours.secondary, arm);
    // bounce spot (yellow) while the bowler runs in and the ball is in the air
    if (b && (g.phase === 'runup' || g.phase === 'flight')) {
      const sp = P(b.line, C + b.len);
      ctx.fillStyle = 'rgba(255,230,0,0.9)';
      ctx.beginPath(); ctx.ellipse(sp.x, sp.y, 0.22 * sp.s, 0.08 * sp.s, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(160,120,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // ball
    let ballPos: { x: number; y: number; s: number } | null = null, shadow: { x: number; y: number; s: number } | null = null;
    if (b && (g.phase === 'flight' || (g.phase === 'shot' && (!g.fieldAnim || now < g.fieldAnim.start)))) {
      const T = b.arrival - b.release;
      let u = (now - b.release) / T; // 0 at release, 1 at the bat
      const rel = { x: 0.45, dz: C + 19.5, y: 2.2 };
      const bounceDz = C + b.len;
      const totalD = rel.dz - (C + 0.2);
      const u1 = (rel.dz - bounceDz) / totalD;
      const contact = b.shot && b.record && b.record.result.quality !== 'miss' && !b.record.result.extraType;
      let x, dz, y;
      if (g.phase === 'shot' && contact && b.pressed && now > b.pressed) {
        // Off the bat: it flies away from us in the direction of the shot.
        const k = (now - b.pressed) / 380;
        const a = ((b.shot?.angle ?? 0) * Math.PI) / 180;
        const p0 = P(b.line, C + 0.4, b.hBat), p1 = P(b.line + Math.sin(a) * 9 * k, C + 0.4 + Math.cos(a) * 14 * k + 0.5, b.hBat + (b.shot?.lofted ? 5 : 1.2) * k);
        ballPos = Math.cos(a) > 0.1 ? p1 : { x: p0.x + Math.sin(a) * 300 * k, y: p0.y - 60 * k, s: p0.s };
        shadow = null;
        u = -1;
      }
      if (u === -1) { /* already placed */ } else if (u < u1) { const k = u / u1; dz = rel.dz + (bounceDz - rel.dz) * k; x = rel.x + (b.line - rel.x) * k; y = rel.y * (1 - k) - 0.6 * k * (1 - k); y = Math.max(0, rel.y * (1 - k) * (1 - k * 0.4)); }
      else { const k = (u - u1) / (1 - u1); dz = bounceDz + (C + 0.2 - bounceDz) * k; x = b.line; y = b.hBat * Math.sin(Math.min(1, k) * Math.PI / 2) * (k > 1 ? 1 : 1); }
      if (u !== -1) {
        if (u > 1.05 && dz! < C - 1.2) dz = C - 1.2;
        ballPos = P(x!, Math.max(0.8, dz!), y!); shadow = P(x!, Math.max(0.8, dz!), 0);
      }
    }
    // near stumps (behind the batter)
    const stumpsHitT = g.stumpsAt && now > g.stumpsAt ? (now - g.stumpsAt) / 600 : 0;
    stumps(ctx, P(0, C - 1.22), true, stumpsHitT);
    if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, 0.07 * shadow.s, 0.025 * shadow.s, 0, 0, 7); ctx.fill(); }
    // batter (back view), shuffles with ← →
    const bat = P(-0.5 + g.shift, C + 0.2);
    const swingT = g.swingAt ? (now - g.swingAt) / 260 : -1;
    batterFig(ctx, bat.x, bat.y, bat.s, us.colours.primary, us.colours.secondary, swingT, g.swingDir, g.kind);
    if (ballPos) {
      ctx.fillStyle = '#f2f53a'; ctx.strokeStyle = '#7a7a10'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ballPos.x, ballPos.y, Math.max(3, 0.05 * ballPos.s), 0, 7); ctx.fill(); ctx.stroke();
    }
    // timing guide under the batter
    if (b && (g.phase === 'flight' || g.phase === 'runup') && level.assist !== 'pro') timingBar(ctx, W, H, b, now, level);
  }

  // ---- drawing: top-down field when the ball is hit
  function drawField(ctx: CanvasRenderingContext2D, W: number, H: number, g: typeof G.current, now: number) {
    const fa = g.fieldAnim!;
    const slow = g.slowmo && now < g.slowmo + 700 ? 0.45 : 1;
    const u = Math.min(1, ((now - fa.start) * slow) / fa.dur);
    ctx.fillStyle = '#efd9a6'; ctx.fillRect(0, 0, W, H);
    let gr = ctx.createLinearGradient(0, 0, 0, H * 0.12);
    gr.addColorStop(0, '#0f6e9e'); gr.addColorStop(1, '#22b0c8');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H * 0.1);
    const R = Math.min(W * 0.4, H * 0.44), cx = W / 2, cy = H * 0.56;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    for (let i = -10; i < 10; i++) { ctx.fillStyle = i % 2 ? '#79b443' : '#86c04d'; ctx.fillRect(cx - R, cy + i * R * 0.1, 2 * R, R * 0.1); }
    ctx.restore();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R * 0.45, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    const pw = R * 0.05, ph = R * 0.32;
    ctx.fillStyle = '#d2b67c'; ctx.fillRect(cx - pw / 2, cy - ph / 2, pw, ph);
    const bx = cx, by = cy + ph / 2 - 4;
    // fielders
    const field = g.ball?.field ?? [];
    const ballXY = (k: number) => {
      const a = (fa.angle * Math.PI) / 180;
      const target = fa.caught && fa.fielder ? { x: bx + fa.fielder.x * R, y: by + fa.fielder.y * R } : { x: bx + Math.sin(a) * fa.dist * R, y: by - Math.cos(a) * fa.dist * R };
      return { x: bx + (target.x - bx) * k, y: by + (target.y - by) * k };
    };
    const ballNow = ballXY(fa.runs >= 4 || fa.caught ? u : 1 - (1 - u) * (1 - u));
    for (const id of field) {
      const p = fielderXY(id);
      let x = bx + p.x * R, y = by + p.y * R;
      // the nearest fielder runs to the ball
      const d = Math.hypot(ballNow.x - x, ballNow.y - y);
      if (d < R * 0.5 && !(fa.runs >= 4)) { const k = Math.min(1, u * 1.2); x += (ballNow.x - x) * k * 0.9; y += (ballNow.y - y) * k * 0.9; }
      topFig(ctx, x, y, R * 0.035, team.colours.primary);
    }
    topFig(ctx, bx, by + 6, R * 0.03, '#f2f2f2'); // keeper-ish / umpire marker
    // batters running for 1-3
    if (fa.runs > 0 && fa.runs < 4) {
      const legs = fa.runs, k = Math.min(legs, u * legs * 1.1);
      const leg = Math.floor(k), frac = k - leg;
      const off = (leg % 2 === 0 ? frac : 1 - frac) * (ph - 8);
      topFig(ctx, cx - pw, by - off, R * 0.03, us.colours.primary);
      topFig(ctx, cx + pw, cy - ph / 2 + 4 + off, R * 0.03, us.colours.primary);
    } else { topFig(ctx, cx - pw, by, R * 0.03, us.colours.primary); topFig(ctx, cx + pw, cy - ph / 2 + 4, R * 0.03, us.colours.primary); }
    // ball with its shadow and height
    const hgt = fa.height * Math.sin(u * Math.PI) * R * 0.25;
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(ballNow.x, ballNow.y, 6, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f2f53a'; ctx.strokeStyle = '#6a6a10';
    ctx.beginPath(); ctx.arc(ballNow.x, ballNow.y - hgt, 5 + hgt / R * 14, 0, 7); ctx.fill(); ctx.stroke();
    if (u > 0.98 && fa.runs >= 4 && !fa.caught) { ctx.font = `900 ${Math.round(H * 0.12)}px "Arial Black", Arial`; ctx.textAlign = 'center'; ctx.fillStyle = fa.runs >= 6 ? '#ffd23f' : '#2bd4ff'; ctx.strokeStyle = '#0d2b3e'; ctx.lineWidth = 6; ctx.strokeText(fa.runs >= 6 ? 'SIX!' : 'FOUR!', W / 2, H * 0.3); ctx.fillText(fa.runs >= 6 ? 'SIX!' : 'FOUR!', W / 2, H * 0.3); }
  }

  // ---- render
  return (
    <div className="ar game" onPointerDown={(e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      // Mouse / touch: click the left, middle or right of the screen to hit that way.
      const g = G.current;
      const x = e.clientX / window.innerWidth;
      g.dir = x < 0.36 ? 'left' : x > 0.64 ? 'right' : 'straight';
      startAudio();
      hit();
    }}>
      <canvas ref={canvasRef} className="ar-canvas" />
      <div className="ar-hud">
        <div className="ar-score">
          <div className="team" style={{ background: us.colours.primary }}>{us.short}</div>
          <div className="runs">{hud.runs}<small>/{hud.wkts}</small></div>
          <div className="need"><b>{hud.need}</b> needed from <b>{hud.left}</b> ball{hud.left === 1 ? '' : 's'}</div>
          <div className="lives">{Array.from({ length: level.wickets }, (_, i) => <i key={i} className={i < level.wickets - hud.wkts ? 'on' : ''} />)}</div>
        </div>
        <div className="ar-level-tag">Level {level.n} · v {team.nation}</div>
        {ai && (
          <div className="ar-ai">
            <div className="who"><span className="face" style={{ background: team.colours.primary }}>{team.coach.name.replace(/[^A-Z]/g, '').slice(0, 2)}</span><b>AI captain · {team.coach.name}</b><em className={ai.source}>{ai.source === 'ai' ? 'Claude' : 'offline rules'}</em></div>
            <p>{ai.text}</p>
          </div>
        )}
      </div>
      <div className="ar-bottom">
        <div className="ar-batter"><b>{hud.striker}</b> facing <b>{hud.bowler}</b>{hud.freeHit && <span className="fh">FREE HIT</span>}</div>
        <div className="ar-mode">
          <span className={hud.dir === 'left' ? 'on' : ''}>← LEFT</span>
          <span className={hud.dir === 'straight' ? 'on' : ''}>STRAIGHT</span>
          <span className={hud.dir === 'right' ? 'on' : ''}>RIGHT →</span>
          <button className={`pw ${hud.power ? 'on' : ''}`} onClick={() => { G.current.kind = G.current.kind === 'loft' ? 'ground' : 'loft'; syncHud(); }}>↑ POWER {hud.power ? 'ON' : 'OFF'}</button>
          <button className={`pw ${hud.block ? 'on blk' : ''}`} onClick={() => { G.current.kind = G.current.kind === 'defend' ? 'ground' : 'defend'; syncHud(); }}>↓ BLOCK</button>
        </div>
        <div className="ar-comment">{tip ? <><b>Tip:</b> {tip}</> : comment}</div>
      </div>
      {toast && <div key={toast.id} className={`ar-toast ${toast.tone}`}>{toast.text}</div>}
      <button className="ar-pause" onClick={() => { G.current.paused = !G.current.paused; setPaused(G.current.paused); }} aria-label="Pause (Esc)">II</button>
      {paused && (
        <div className="ar-over"><div className="ar-panel">
          <h2>Paused</h2>
          <button className="ar-btn big" onClick={() => { G.current.paused = false; setPaused(false); }}>RESUME <small>Esc</small></button>
          <button className="ar-btn" onClick={onQuit}>QUIT TO LEVELS</button>
        </div></div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- art (all drawn in code)

interface Deco { clouds: { x: number; y: number; s: number; v: number }[]; beach: { kind: 'palm' | 'umb' | 'person'; x: number; z: number; c: string }[]; flags: number[] }
function makeDeco(): Deco {
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const cols = ['#ff6b6b', '#ffd166', '#06d6a0', '#118ab2', '#f78c6b', '#9b5de5', '#ffffff'];
  const beach: Deco['beach'] = [];
  for (let i = 0; i < 12; i++) beach.push({ kind: 'palm', x: (rnd() - 0.5) * 220, z: 76 + rnd() * 30, c: '' });
  for (let i = 0; i < 16; i++) beach.push({ kind: 'umb', x: (rnd() - 0.5) * 160, z: 69 + rnd() * 6, c: cols[i % cols.length] });
  for (let i = 0; i < 40; i++) beach.push({ kind: 'person', x: (rnd() - 0.5) * 150, z: 67.5 + rnd() * 5, c: cols[Math.floor(rnd() * cols.length)] });
  beach.sort((a, b) => b.z - a.z);
  return {
    clouds: Array.from({ length: 5 }, () => ({ x: rnd(), y: 0.2 + rnd() * 0.5, s: 0.03 + rnd() * 0.03, v: 0.004 + rnd() * 0.006 })),
    beach,
    flags: [-60, -42, -26, -12, 12, 26, 42, 60],
  };
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [dx, dy, r] of [[0, 0, 1], [0.9, 0.2, 0.8], [-0.9, 0.25, 0.75], [0.3, -0.45, 0.7]]) { ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 7); ctx.fill(); }
}
function palm(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const h = 9 * s;
  ctx.strokeStyle = '#8a6a43'; ctx.lineWidth = Math.max(1.5, 0.35 * s);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 0.8 * s, y - h * 0.5, x + 0.3 * s, y - h); ctx.stroke();
  ctx.strokeStyle = '#2f8a3a'; ctx.lineWidth = Math.max(1.5, 0.4 * s);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(x + 0.3 * s, y - h); ctx.quadraticCurveTo(x + 0.3 * s + Math.cos(a) * 2 * s, y - h - 1.2 * s, x + 0.3 * s + Math.cos(a) * 3.2 * s, y - h + 1.4 * s); ctx.stroke(); }
}
function umbrella(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, c: string) {
  ctx.strokeStyle = '#eee'; ctx.lineWidth = Math.max(1, 0.08 * s);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 2.2 * s); ctx.stroke();
  ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - 1.4 * s, y - 1.9 * s); ctx.quadraticCurveTo(x, y - 3.1 * s, x + 1.4 * s, y - 1.9 * s); ctx.fill();
}
function person(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, cheer: boolean, legs = '#2b3a55') {
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(x, y, 0.35 * s, 0.1 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = legs; ctx.fillRect(x - 0.18 * s, y - 0.85 * s, 0.14 * s, 0.85 * s); ctx.fillRect(x + 0.04 * s, y - 0.85 * s, 0.14 * s, 0.85 * s);
  ctx.fillStyle = shirt; roundRect(ctx, x - 0.25 * s, y - 1.5 * s, 0.5 * s, 0.7 * s, 0.1 * s);
  if (cheer) { ctx.strokeStyle = shirt; ctx.lineWidth = Math.max(1, 0.1 * s); ctx.beginPath(); ctx.moveTo(x - 0.2 * s, y - 1.4 * s); ctx.lineTo(x - 0.35 * s, y - 1.9 * s); ctx.moveTo(x + 0.2 * s, y - 1.4 * s); ctx.lineTo(x + 0.35 * s, y - 1.9 * s); ctx.stroke(); }
  ctx.fillStyle = '#c68642'; ctx.beginPath(); ctx.arc(x, y - 1.68 * s, 0.17 * s, 0, 7); ctx.fill();
}
function flag(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, now: number) {
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = Math.max(1, 0.06 * s); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 3.5 * s); ctx.stroke();
  const w = Math.sin(now / 200 + x) * 0.15 * s;
  ctx.fillStyle = '#ffd400'; ctx.beginPath(); ctx.moveTo(x, y - 3.5 * s); ctx.lineTo(x + 1.3 * s, y - 3.2 * s + w); ctx.lineTo(x, y - 2.8 * s); ctx.fill();
}
function stumps(ctx: CanvasRenderingContext2D, p: { x: number; y: number; s: number }, near: boolean, hitT: number) {
  const h = 0.71 * p.s, gap = 0.11 * p.s, w = Math.max(1.5, 0.04 * p.s);
  ctx.fillStyle = '#f1e2bf'; ctx.strokeStyle = '#a07a40'; ctx.lineWidth = 0.5;
  for (let i = -1; i <= 1; i++) {
    ctx.save();
    ctx.translate(p.x + i * gap, p.y);
    if (hitT > 0) ctx.rotate(i * Math.min(0.9, hitT) * 0.6 + Math.min(0.5, hitT) * 0.3);
    ctx.fillRect(-w / 2, -h, w, h);
    ctx.restore();
  }
  if (hitT > 0 && near) {
    ctx.fillStyle = '#f1e2bf';
    for (let i = 0; i < 2; i++) ctx.fillRect(p.x - gap + i * gap * 1.2 + hitT * (i ? 60 : -60), p.y - h - hitT * 120 + hitT * hitT * 160, gap * 0.9, w * 0.8);
  } else { ctx.fillStyle = '#f1e2bf'; ctx.fillRect(p.x - gap, p.y - h - w * 0.4, gap * 2, w * 0.6); }
}
function bowlerFig(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, trousers: string, arm: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(x, y, 0.4 * s, 0.12 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = trousers; ctx.fillRect(x - 0.2 * s, y - 0.95 * s, 0.17 * s, 0.95 * s); ctx.fillRect(x + 0.03 * s, y - 0.95 * s, 0.17 * s, 0.95 * s);
  ctx.fillStyle = shirt; roundRect(ctx, x - 0.28 * s, y - 1.65 * s, 0.56 * s, 0.75 * s, 0.12 * s);
  // bowling arm windmills over the top
  const a = -Math.PI / 2 + Math.min(2, arm) * Math.PI;
  ctx.strokeStyle = shirt; ctx.lineWidth = Math.max(2, 0.13 * s); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 0.22 * s, y - 1.55 * s); ctx.lineTo(x + 0.22 * s + Math.cos(a) * 0.7 * s, y - 1.55 * s + Math.sin(a) * 0.7 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 0.22 * s, y - 1.55 * s); ctx.lineTo(x - 0.45 * s, y - 1.0 * s); ctx.stroke();
  ctx.fillStyle = '#8d5524'; ctx.beginPath(); ctx.arc(x, y - 1.85 * s, 0.19 * s, 0, 7); ctx.fill();
  ctx.fillStyle = shirt; ctx.beginPath(); ctx.arc(x, y - 1.92 * s, 0.19 * s, Math.PI, 0); ctx.fill();
}
function batterFig(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, trousers: string, swingT: number, dir: Dir, kind: Kind) {
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(x, y, 0.45 * s, 0.13 * s, 0, 0, 7); ctx.fill();
  // legs with pads
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(x - 0.24 * s, y - 0.55 * s, 0.18 * s, 0.55 * s); ctx.fillRect(x + 0.06 * s, y - 0.55 * s, 0.18 * s, 0.55 * s);
  ctx.fillStyle = trousers; ctx.fillRect(x - 0.24 * s, y - 0.95 * s, 0.48 * s, 0.42 * s);
  ctx.fillStyle = shirt; roundRect(ctx, x - 0.3 * s, y - 1.62 * s, 0.6 * s, 0.72 * s, 0.14 * s);
  // number on the back
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `900 ${Math.round(0.28 * s)}px Arial`; ctx.textAlign = 'center'; ctx.fillText('7', x, y - 1.18 * s);
  // helmet
  ctx.fillStyle = '#1b2a4a'; ctx.beginPath(); ctx.arc(x, y - 1.82 * s, 0.21 * s, 0, 7); ctx.fill();
  // the bat: resting behind the leg, swinging through on a shot
  let ang: number;
  const side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  if (swingT < 0 || swingT > 1.6) ang = 1.95; // bat down by the back foot, toe on the ground
  else if (kind === 'defend') ang = 1.95 - Math.min(1, swingT) * 0.5;
  else { const k = Math.min(1, swingT); ang = 1.95 - k * (kind === 'loft' ? 4.0 : 3.2) - side * k * 0.6; }
  const hx = x + 0.2 * s, hy = y - 1.1 * s, L = 0.9 * s;
  ctx.strokeStyle = '#d9b46b'; ctx.lineWidth = Math.max(3, 0.13 * s); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(ang) * L * -0.3, hy - Math.sin(ang) * L * -0.3); ctx.stroke();
  ctx.lineWidth = Math.max(5, 0.2 * s); ctx.strokeStyle = '#e9c983';
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(ang) * L, hy + Math.sin(ang) * L); ctx.stroke();
  ctx.strokeStyle = shirt; ctx.lineWidth = Math.max(2, 0.12 * s);
  ctx.beginPath(); ctx.moveTo(x - 0.22 * s, y - 1.5 * s); ctx.lineTo(hx, hy); ctx.moveTo(x + 0.22 * s, y - 1.5 * s); ctx.lineTo(hx, hy); ctx.stroke();
}
function topFig(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) {
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, r, r * 0.6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.fillStyle = '#c68642'; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 7); ctx.fill();
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.fill();
}
function timingBar(ctx: CanvasRenderingContext2D, W: number, H: number, b: Ball, now: number, level: Level) {
  const w = timingWindows(b.kmh, false, level.scale);
  const span = Math.max(w.edge * 1.6, 450);
  const bw = Math.min(360, W * 0.32), bh = 12, x0 = W / 2 - bw / 2, y0 = H * 0.865;
  const pos = (t: number) => x0 + Math.max(0, Math.min(1, (t - (b.arrival - span)) / (2 * span))) * bw;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(ctx, x0 - 3, y0 - 3, bw + 6, bh + 6, 8);
  ctx.fillStyle = 'rgba(255,210,63,0.7)'; ctx.fillRect(pos(b.arrival - w.good), y0, pos(b.arrival + w.good) - pos(b.arrival - w.good), bh);
  ctx.fillStyle = '#3ddc84'; ctx.fillRect(pos(b.arrival - w.perfect), y0, pos(b.arrival + w.perfect) - pos(b.arrival - w.perfect), bh);
  if (now >= b.release) { ctx.fillStyle = '#fff'; ctx.fillRect(pos(now) - 2, y0 - 5, 4, bh + 10); }
}
