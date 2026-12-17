'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TEAMS, squadFor } from '@/lib/career/world';
import { DELIVERIES, flightTimeMs, timingWindows } from '@/lib/engine/deliveries';
import { FIELD_POSITIONS } from '@/lib/engine/field';
import { adjustRuns, bowlBall, confirmLbw, createMatch, eligibleBowlers, playHistorySummary, quickRun, runsNeeded, startOver } from '@/lib/engine/match';
import { recommend, type Dir, type Kind, aimAt, bestAngleIn } from '@/lib/engine/controls';
import { simulateBall } from '@/lib/engine/ai';
import type { BallRecord, DeliveryId, Field, MatchState, ShotInput } from '@/lib/engine/types';
import type { CoachPlan, CoachRequest } from '@/lib/ai/fallbackCoach';
import { fetchCoachPlan } from '@/lib/client/api';
import { batCrack, roar, startAudio, stumpsHit } from '@/lib/client/audio';

// Captain's Call: Beach Blast. A fast 2D arcade cricket game, built for a laptop
// keyboard. You chase a target against five beach sides. The bowling side is run
// by an AI captain (Claude, with a rule-based fallback) that plans every ball from
// how you have been batting. Runs, wickets and the rules come from the tested
// engine in lib/engine; this file draws it and handles your keys.

// ---------------------------------------------------------------- World Cup

/** One match to play: you chase `target` with your team (`mine`) against `team`. */
interface Level { n: number; team: string; mine?: string; title?: string; target: number; balls: number; wickets: number; pace: number; scale: number; slow: number; assist: 'easy' | 'normal' | 'pro'; reach?: number; blurb: string }

const NATIONS = ['india', 'aus', 'eng', 'sa', 'nz', 'pak', 'sl', 'wi', 'ban', 'afg'];

/** Playing kits, matched to each team's recent T20 World Cup shirt. */
type Pattern = 'stripes' | 'slashes' | 'palms' | 'front' | 'fern' | 'sash' | 'plain';
interface Kit { shirt: string; trousers: string; accent: string; pattern: Pattern; note: string }
const KITS: Record<string, Kit> = {
  india: { shirt: '#1747b8', trousers: '#0e2a6b', accent: '#ff8a1f', pattern: 'stripes', note: 'Deep blue with darker stripes and orange side panels' },
  aus: { shirt: '#00843d', trousers: '#0b4d2a', accent: '#ffcd00', pattern: 'sash', note: 'Mostly green with gold' },
  eng: { shirt: '#d4202f', trousers: '#13224a', accent: '#13224a', pattern: 'plain', note: 'Red and navy' },
  sa: { shirt: '#f2c230', trousers: '#00563f', accent: '#00563f', pattern: 'plain', note: 'Light gold with green' },
  nz: { shirt: '#161616', trousers: '#161616', accent: '#2ec4b6', pattern: 'fern', note: 'Black with coloured ferns' },
  pak: { shirt: '#7cc95a', trousers: '#0b5d2a', accent: '#0b5d2a', pattern: 'slashes', note: 'Light green with dark green slashes' },
  sl: { shirt: '#12307a', trousers: '#12307a', accent: '#ffd400', pattern: 'front', note: 'Dark blue with a bright yellow front' },
  wi: { shirt: '#7a1f3d', trousers: '#4a1024', accent: '#ffc72c', pattern: 'palms', note: 'Maroon with yellow palm trees' },
  ban: { shirt: '#2ea55a', trousers: '#0b4d2e', accent: '#e4002b', pattern: 'sash', note: 'Light green with dark green and red' },
  afg: { shirt: '#1f5fd1', trousers: '#10306b', accent: '#d32011', pattern: 'sash', note: 'Blue with red' },
};
const kitOf = (id: string): Kit => KITS[id] ?? { shirt: TEAMS[id].colours.primary, trousers: TEAMS[id].colours.secondary, accent: TEAMS[id].colours.secondary, pattern: 'plain', note: '' };

/** You: your name and shirt number go on your opening batter, and your stats are kept. */
interface Profile { name: string; number: number; matches: number; wins: number; runs: number; fours: number; sixes: number; best: number; titles: number }
const PROFILE_KEY = 'captains-call-profile-v1';
function loadProfile(): Profile {
  try { const r = localStorage.getItem(PROFILE_KEY); if (r) return { ...defaultProfile(), ...(JSON.parse(r) as Profile) }; } catch { /* ignore */ }
  return defaultProfile();
}
function defaultProfile(): Profile { return { name: '', number: 7, matches: 0, wins: 0, runs: 0, fours: 0, sixes: 0, best: 0, titles: 0 }; }
function saveProfile(p: Profile) { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
let PROFILE: Profile = defaultProfile(); // read by the game when it builds your XI
const STRENGTH: Record<string, number> = { india: 1.0, aus: 1.0, eng: 0.98, sa: 0.98, pak: 0.99, nz: 0.97, sl: 0.94, wi: 0.95, afg: 0.95, ban: 0.92 };
type Diff = 'easy' | 'normal' | 'pro';
const DIFF: Record<Diff, { scale: number; slow: number; assist: Diff; reach: number }> = {
  easy: { scale: 1.5, slow: 1.2, assist: 'easy', reach: 1 },
  normal: { scale: 1.15, slow: 1.05, assist: 'normal', reach: 1 },
  pro: { scale: 0.92, slow: 1, assist: 'pro', reach: 1 },
};
/** Where you can aim. Angle: 0 = straight back past the bowler, + = off side (screen right). */
const ZONES: { a: number; n: string }[] = [
  { a: -135, n: 'FINE LEG' }, { a: -90, n: 'SQUARE LEG' }, { a: -55, n: 'MIDWICKET' }, { a: -22, n: 'LONG ON' },
  { a: 0, n: 'STRAIGHT' }, { a: 22, n: 'LONG OFF' }, { a: 55, n: 'COVER' }, { a: 90, n: 'POINT' }, { a: 135, n: 'THIRD MAN' },
];
const STRAIGHT = 4;
const IN_LINE_BONUS = 1.18; // timing window when the batter has moved into line with the ball
/** True when the batter stands where the ball is coming (left/right arrows to move). */
const inLine = (shift: number, line: number) => Math.abs(shift - (line - 0.02)) < 0.2;
const zoneNear = (a: number) => ZONES.reduce((bi, z, i) => (Math.abs(z.a - a) < Math.abs(ZONES[bi].a - a) ? i : bi), 0);
const sideOf = (a: number): Dir => (a < -10 ? 'left' : a > 10 ? 'right' : 'straight');
const RUN_MS = 650; // one run between the wickets

/**
 * How far each fielder has moved toward the ball (0..1) at time u of the shot.
 * rank 0 = the nearest fielder: sprints to it. rank 1 backs up. Everyone else takes a few steps.
 */
function chaseK(rank: number, u: number, boundary: boolean): number {
  if (rank === 0) return Math.min(1, u * 1.25) * (boundary ? 0.8 : 0.96);
  if (rank === 1) return Math.min(1, u * 1.1) * (boundary ? 0.35 : 0.55);
  return Math.min(1, u * 1.5) * 0.12;
}
/** Wickets each side: 5 in a 5-over game, 10 in a 10-over game. */
const wicketsFor = (overs: number) => (overs >= 10 ? 10 : 5);
/** Real rule: a bowler bowls at most a fifth of the overs. */
const maxOversEach = (overs: number) => Math.max(1, Math.ceil(overs / 5));

interface Result { a: string; b: string; winner: string; score: string }
interface Tour {
  mine: string; diff: Diff; overs: number;
  group: string[];          // your group of four (you first)
  results: Result[];        // every finished game, yours and the others
  round: number;            // 0..2 group games, 3 semi, 4 final
  stage: 'group' | 'semi' | 'final' | 'champion' | 'out';
  knockout: { semi?: string; final?: string };
  next?: { opp: string; target: number; oppScore: string };
}
const TOUR_KEY = 'captains-call-worldcup-v1';
function loadTour(): Tour | null { try { const r = localStorage.getItem(TOUR_KEY); return r ? (JSON.parse(r) as Tour) : null; } catch { return null; } }
function saveTour(t: Tour | null) { try { if (t) localStorage.setItem(TOUR_KEY, JSON.stringify(t)); else localStorage.removeItem(TOUR_KEY); } catch { /* ignore */ } }

/** The opponent bats first: a quick simulation with the real engine gives your target. */
function firstInnings(batting: string, bowling: string, overs: number): { runs: number; wkts: number; score: string } {
  const bat = squadFor(TEAMS[batting], 57);
  const bowlers = TEAMS[bowling].bowlers.map((b) => ({ ...b, oversLeft: maxOversEach(overs) }));
  const WKTS = wicketsFor(overs);
  let st = createMatch({ seed: Math.floor(Math.random() * 1e9), target: null, ballsLeft: overs * 6, wicketsInHand: WKTS, startOver: 1, totalOvers: overs, bowlers, batters: bat.map((b) => ({ id: b.id, name: b.name, role: b.role })) });
  const map = Object.fromEntries(bat.map((b) => [b.id, { ...b, skill: b.skill * STRENGTH[batting] }]));
  for (let i = 0; i < 400 && st.status === 'live'; i++) {
    const r = simulateBall(st, map);
    st = r.state.pendingReview ? confirmLbw(r.state) : r.state;
  }
  const balls = overs * 6 - st.ballsLeft;
  return { runs: st.runs, wkts: WKTS - st.wicketsInHand, score: `${st.runs}/${WKTS - st.wicketsInHand} (${Math.floor(balls / 6)}.${balls % 6} ov)` };
}

/** A game between two computer sides: the stronger side is more likely to win. */
function simGame(a: string, b: string): Result {
  const pa = STRENGTH[a] / (STRENGTH[a] + STRENGTH[b]);
  const winner = Math.random() < 0.5 + (pa - 0.5) * 3 ? a : b;
  const loser = winner === a ? b : a;
  const r1 = 14 + Math.floor(Math.random() * 14);
  return { a, b, winner, score: `${TEAMS[winner].short} won by ${1 + Math.floor(Math.random() * 3)} wkts v ${TEAMS[loser].short} (${r1})` };
}

function table(t: Tour) {
  return t.group.map((id) => {
    const games = t.results.filter((r) => (r.a === id || r.b === id) && t.group.includes(r.a) && t.group.includes(r.b));
    const won = games.filter((r) => r.winner === id).length;
    return { id, p: games.length, w: won, l: games.length - won, pts: won * 2 };
  }).sort((x, y) => y.pts - x.pts || STRENGTH[y.id] - STRENGTH[x.id]);
}

function newTour(mine: string, diff: Diff, overs: number): Tour {
  const others = NATIONS.filter((n) => n !== mine).sort(() => Math.random() - 0.5);
  return { mine, diff, overs, group: [mine, ...others.slice(0, 3)], results: [], round: 0, stage: 'group', knockout: {} };
}

function nextOpponent(t: Tour): string | null {
  if (t.stage === 'group') return t.group[1 + t.round] ?? null;
  if (t.stage === 'semi') return t.knockout.semi ?? null;
  if (t.stage === 'final') return t.knockout.final ?? null;
  return null;
}

function Jersey({ id, size = 56, number }: { id: string; size?: number; number?: number }) {
  const k = kitOf(id);
  const clip = `j-${id}-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs><clipPath id={clip}><path d="M20 6 L32 12 L44 6 L60 16 L54 28 L48 25 L48 58 L16 58 L16 25 L10 28 L4 16 Z" /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill={k.shirt} />
        {k.pattern === 'stripes' && [22, 28, 34, 40].map((x) => <rect key={x} x={x} y="0" width="2.5" height="64" fill="rgba(0,0,0,0.18)" />)}
        {k.pattern === 'stripes' && <><rect x="0" y="0" width="17" height="64" fill={k.accent} opacity="0.9" /><rect x="47" y="0" width="17" height="64" fill={k.accent} opacity="0.9" /></>}
        {k.pattern === 'slashes' && [0, 12, 24, 36].map((o) => <path key={o} d={`M${o - 10} 64 L${o + 14} 10 L${o + 20} 10 L${o - 4} 64 Z`} fill={k.accent} opacity="0.75" />)}
        {k.pattern === 'front' && <rect x="18" y="12" width="28" height="30" fill={k.accent} />}
        {k.pattern === 'sash' && <path d="M4 24 L60 4 L60 14 L4 34 Z" fill={k.accent} opacity="0.9" />}
        {k.pattern === 'palms' && [18, 44].map((x) => <g key={x} fill={k.accent}><rect x={x - 1} y="28" width="2" height="22" /><path d={`M${x} 28 q-10 -2 -12 6 q8 -6 12 -6 q-6 -8 -12 -6 q8 0 12 6 q4 -8 12 -6 q-8 0 -12 6 q10 -2 12 6 q-6 -8 -12 -6`} /></g>)}
        {k.pattern === 'fern' && <path d="M32 54 C30 40 26 30 20 22 M32 54 C34 40 38 30 44 22" stroke={k.accent} strokeWidth="2.5" fill="none" />}
        <rect x="16" y="50" width="32" height="8" fill={k.trousers} opacity="0.8" />
      </g>
      <path d="M20 6 L32 12 L44 6 L60 16 L54 28 L48 25 L48 58 L16 58 L16 25 L10 28 L4 16 Z" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M26 8 Q32 16 38 8" fill="none" stroke={k.accent} strokeWidth="3" />
      <text x="32" y="42" textAnchor="middle" fontSize={number ? 18 : 13} fontWeight="900" fontFamily="Arial Black, Arial" fill="#fff" stroke="rgba(0,0,0,0.45)" strokeWidth="0.8">{number ?? TEAMS[id].short}</text>
    </svg>
  );
}

// ---------------------------------------------------------------- app

type Screen =
  | { name: 'title' }
  | { name: 'howto' }
  | { name: 'pick'; mode: 'cup' | 'quick' }
  | { name: 'hub' }
  | { name: 'prematch'; level: Level; oppScore: string; quick?: boolean }
  | { name: 'game'; level: Level; quick?: boolean }
  | { name: 'result'; level: Level; quick?: boolean; won: boolean; runs: number; wkts: number; balls: number; line: string };

export default function Arcade() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [tour, setTour] = useState<Tour | null>(null);
  const [pick, setPick] = useState<{ mine: string; opp: string; diff: Diff; overs: number }>({ mine: 'india', opp: 'aus', diff: 'easy', overs: 5 });
  const [profile, setProfile] = useState<Profile>(defaultProfile());
  const [lastMe, setLastMe] = useState<EndResult['me'] | null>(null);
  useEffect(() => {
    const t = loadTour(); if (t && t.overs !== 5 && t.overs !== 10) t.overs = 5; setTour(t);
    const p = loadProfile(); PROFILE = p; setProfile(p);
  }, []);
  const updateProfile = (p: Profile) => { PROFILE = p; setProfile(p); saveProfile(p); };
  const updateTour = (t: Tour | null) => { setTour(t); saveTour(t); };

  const levelFor = (mine: string, opp: string, diff: Diff, overs: number, target: number, title: string): Level => ({
    n: 3, team: opp, mine, title, target, balls: overs * 6, wickets: wicketsFor(overs), pace: STRENGTH[opp], blurb: '', ...DIFF[diff],
  });

  /** Set up your next tournament match: the opponent bats first. */
  const prepareNext = (t: Tour) => {
    const opp = nextOpponent(t);
    if (!opp) return;
    const fi = firstInnings(opp, t.mine, t.overs);
    const title = t.stage === 'group' ? `World Cup · Group match ${t.round + 1}` : t.stage === 'semi' ? 'World Cup · Semi-final' : 'World Cup · FINAL';
    setScreen({ name: 'prematch', level: levelFor(t.mine, opp, t.diff, t.overs, fi.runs + 1, title), oppScore: fi.score });
  };

  const finishCupMatch = (won: boolean, line: string) => {
    if (!tour) return;
    const t: Tour = JSON.parse(JSON.stringify(tour));
    const opp = nextOpponent(t)!;
    t.results.push({ a: t.mine, b: opp, winner: won ? t.mine : opp, score: line });
    if (t.stage === 'group') {
      // The other two teams in the group play each other this round too.
      const rest = t.group.filter((g) => g !== t.mine && g !== opp);
      if (rest.length === 2) t.results.push(simGame(rest[0], rest[1]));
      t.round++;
      if (t.round >= 3) {
        const top = table(t).slice(0, 2).map((r) => r.id);
        if (top.includes(t.mine)) {
          t.stage = 'semi';
          const outside = NATIONS.filter((n) => !t.group.includes(n)).sort((x, y) => STRENGTH[y] - STRENGTH[x] + (Math.random() - 0.5) * 0.08);
          t.knockout.semi = outside[0];
          t.knockout.final = outside[1];
        } else t.stage = 'out';
      }
    } else if (t.stage === 'semi') t.stage = won ? 'final' : 'out';
    else if (t.stage === 'final') t.stage = won ? 'champion' : 'out';
    updateTour(t);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      if (screen.name === 'title') setScreen({ name: 'pick', mode: 'cup' });
      else if (screen.name === 'prematch') setScreen({ name: 'game', level: screen.level, quick: screen.quick });
      else if (screen.name === 'result') setScreen(screen.quick ? { name: 'title' } : { name: 'hub' });
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [screen]);

  if (screen.name === 'game') {
    return <Game key={`${screen.level.team}-${screen.level.target}-${Date.now()}`} level={screen.level} onQuit={() => setScreen(screen.quick ? { name: 'title' } : { name: 'hub' })} onEnd={(r) => {
      if (!screen.quick) finishCupMatch(r.won, `${r.runs}/${r.wkts} chasing ${screen.level.target}`);
      const champ = !screen.quick && r.won && tour?.stage === 'final';
      updateProfile({ ...PROFILE, matches: PROFILE.matches + 1, wins: PROFILE.wins + (r.won ? 1 : 0), runs: PROFILE.runs + r.runs, fours: PROFILE.fours + r.fours, sixes: PROFILE.sixes + r.sixes, best: Math.max(PROFILE.best, r.me.runs), titles: PROFILE.titles + (champ ? 1 : 0) });
      setLastMe(r.me);
      setScreen({ name: 'result', level: screen.level, quick: screen.quick, won: r.won, runs: r.runs, wkts: r.wkts, balls: r.balls, line: r.line });
    }} />;
  }

  return (
    <div className="ar">
      <div className="ar-bg" aria-hidden><i className="sky" /><i className="sun" /><i className="sea" /><i className="sand" /><i className="wave" /></div>

      {screen.name === 'title' && (
        <div className="ar-center">
          <div className="ar-logo"><span>CAPTAIN&apos;S CALL</span><b>BEACH BLAST</b></div>
          <p className="ar-tag">World Cup cricket on the sand. Outsmart the AI captain.</p>
          {tour && tour.stage !== 'champion' && tour.stage !== 'out' && <button className="ar-btn big" onClick={() => { startAudio(); setScreen({ name: 'hub' }); }}>CONTINUE WORLD CUP</button>}
          <button className={`ar-btn ${tour && tour.stage !== 'champion' && tour.stage !== 'out' ? '' : 'big'}`} onClick={() => { startAudio(); setScreen({ name: 'pick', mode: 'cup' }); }}>NEW WORLD CUP <small>Enter</small></button>
          <button className="ar-btn" onClick={() => { startAudio(); setScreen({ name: 'pick', mode: 'quick' }); }}>QUICK MATCH</button>
          <button className="ar-btn" onClick={() => setScreen({ name: 'howto' })}>HOW TO PLAY</button>
          {profile.matches > 0 && (
            <div className="ar-career">
              <Jersey id={pick.mine} size={44} number={profile.number} />
              <div><b>{profile.name || 'Your career'}</b><span>{profile.matches} played · {profile.wins} won · {profile.runs} runs · {profile.sixes} sixes · best {profile.best}{profile.titles ? ` · 🏆 ×${profile.titles}` : ''}</span></div>
            </div>
          )}
          <div className="ar-keys">🖱 aim <kbd>Space</kbd> hit <kbd>←</kbd><kbd>→</kbd> move <kbd>↑</kbd> power <kbd>↓</kbd> block <kbd>Shift</kbd> run</div>
        </div>
      )}

      {screen.name === 'howto' && (
        <div className="ar-center">
          <div className="ar-panel">
            <h2>How to play</h2>
            <p>Pick your country and a 5-over or 10-over match. In each match the other team bats first, then you chase their score (5 wickets in a 5-over game, 10 in a 10-over game).</p>
            <p><b>World Cup:</b> 3 group matches, the top two go to the semi-final, then the final.</p>
            <ul>
              <li><kbd>Space</kbd> <b>Hit</b> the ball. Press as the ball reaches the bat. The yellow spot shows where it will bounce.</li>
              <li><b>Aim with the mouse</b> (or trackpad): point where you want to hit it, anywhere from fine leg round to third man. The yellow arrow on the grass and on the mini map follows your pointer. No mouse? <kbd>A</kbd> <kbd>D</kbd> turn the aim.</li>
              <li><kbd>←</kbd> <kbd>→</kbd> <b>Move</b> the batsman across the crease. Get in line with the ball (the bounce spot) and the green timing zone gets bigger: you&apos;ll see IN LINE ✓.</li>
              <li><kbd>↑</kbd> <b>Power</b> on / off: hit it in the air for six (you can be caught).</li>
              <li><kbd>↓</kbd> <b>Block</b> on / off: safe, but no runs.</li>
              <li><kbd>Shift</kbd> <b>Run</b>: one press = one run. No press, no run. Press twice for two, and so on. Run more than the shot is worth and you can be run out. The batters running show in a small window on the side.</li>
              <li><b>Timing meter</b> on the right: the marker drops from TOO EARLY to TOO LATE as the ball comes. Hit in the green for full power. With POWER on, green (and often gold) timing goes for SIX.</li>
              <li><kbd>Esc</kbd> pause. Mouse works too: click to hit.</li>
            </ul>
            <p><b>The AI captain</b> bowls at you. Before every ball it looks at where you hit, whether you are early or late, and picks the delivery and the field to get you out. Its plan shows at the top right.</p>
            <p className="ar-small">Real countries and jersey colours. Player names are spoof spellings; the AI captains are made up.</p>
            <button className="ar-btn" onClick={() => setScreen({ name: 'title' })}>BACK</button>
          </div>
        </div>
      )}

      {screen.name === 'pick' && (
        <div className="ar-center">
          <h2 className="ar-h">{screen.mode === 'cup' ? 'Choose your country' : 'Quick match: choose your country'}</h2>
          <div className="ar-teams">
            {NATIONS.map((id) => (
              <button key={id} className={`ar-team ${pick.mine === id ? 'on' : ''}`} onClick={() => setPick({ ...pick, mine: id, opp: pick.opp === id ? NATIONS.find((n) => n !== id)! : pick.opp })}>
                <Jersey id={id} /><b>{TEAMS[id].nation}</b>
              </button>
            ))}
          </div>
          <p className="ar-kit"><span className="sw" style={{ background: kitOf(pick.mine).shirt }} /><span className="sw" style={{ background: kitOf(pick.mine).accent }} /><span className="sw" style={{ background: kitOf(pick.mine).trousers }} />{TEAMS[pick.mine].nation} kit: {kitOf(pick.mine).note}</p>
          <div className="ar-me">
            <Jersey id={pick.mine} size={64} number={profile.number} />
            <label>Your name (on your shirt, opening the batting)
              <input maxLength={12} value={profile.name} placeholder="e.g. SATVIK" onChange={(e) => updateProfile({ ...profile, name: e.target.value.replace(/[^\p{L} .'-]/gu, '') })} onKeyDown={(e) => e.stopPropagation()} />
            </label>
            <label>Shirt number
              <input type="number" min={0} max={99} value={profile.number} onChange={(e) => updateProfile({ ...profile, number: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })} onKeyDown={(e) => e.stopPropagation()} />
            </label>
          </div>
          {screen.mode === 'quick' && (
            <>
              <h3 className="ar-sub">Opponent</h3>
              <div className="ar-chips">{NATIONS.filter((n) => n !== pick.mine).map((id) => <button key={id} className={`ar-chip ${pick.opp === id ? 'on' : ''}`} style={{ ['--tc' as string]: kitOf(id).shirt }} onClick={() => setPick({ ...pick, opp: id })}>{TEAMS[id].short}</button>)}</div>
            </>
          )}
          <div className="ar-opts">
            <span>Difficulty</span>{(['easy', 'normal', 'pro'] as Diff[]).map((d) => <button key={d} className={`ar-chip ${pick.diff === d ? 'on' : ''}`} onClick={() => setPick({ ...pick, diff: d })}>{d.toUpperCase()}</button>)}
            <span style={{ marginLeft: 18 }}>Overs</span>{[5, 10].map((o) => <button key={o} className={`ar-chip ${pick.overs === o ? 'on' : ''}`} onClick={() => setPick({ ...pick, overs: o })}>{o} OVERS</button>)}
          </div>
          <div className="row" style={{ display: 'flex', gap: 12 }}>
            <button className="ar-btn" onClick={() => setScreen({ name: 'title' })}>BACK</button>
            <button className="ar-btn big" onClick={() => {
              if (screen.mode === 'cup') { const t = newTour(pick.mine, pick.diff, pick.overs); updateTour(t); setScreen({ name: 'hub' }); }
              else { const fi = firstInnings(pick.opp, pick.mine, pick.overs); setScreen({ name: 'prematch', quick: true, oppScore: fi.score, level: levelFor(pick.mine, pick.opp, pick.diff, pick.overs, fi.runs + 1, 'Quick match') }); }
            }}>{screen.mode === 'cup' ? 'START WORLD CUP' : 'PLAY'}</button>
          </div>
        </div>
      )}

      {screen.name === 'hub' && tour && (
        <div className="ar-center">
          <div className="ar-hubhead"><Jersey id={tour.mine} size={64} /><div><h2 className="ar-h" style={{ margin: 0 }}>{TEAMS[tour.mine].nation}</h2><span className="ar-small">World Cup · {tour.overs} overs · {tour.diff}</span></div></div>
          <div className="ar-hub">
            <div className="ar-panel">
              <h2>Group table</h2>
              <table className="ar-table"><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th></tr></thead>
                <tbody>{table(tour).map((r, i) => <tr key={r.id} className={r.id === tour.mine ? 'me' : ''}><td><span className="dot" style={{ background: kitOf(r.id).shirt }} />{i + 1}. {TEAMS[r.id].nation}</td><td>{r.p}</td><td>{r.w}</td><td>{r.l}</td><td><b>{r.pts}</b></td></tr>)}</tbody>
              </table>
              <p className="ar-small">Top two go through to the semi-finals.</p>
            </div>
            <div className="ar-panel">
              <h2>{tour.stage === 'champion' ? 'World Champions!' : tour.stage === 'out' ? 'Knocked out' : 'Next match'}</h2>
              {tour.stage === 'champion' && <><svg className="ar-trophy" viewBox="0 0 64 64" aria-hidden><path d="M18 8h28v10c0 10-6 18-14 18S18 28 18 18z" fill="#ffd23f" stroke="#c98a00" strokeWidth="2" /><path d="M18 12H8c0 8 4 12 10 12M46 12h10c0 8-4 12-10 12" fill="none" stroke="#ffd23f" strokeWidth="4" /><rect x="28" y="36" width="8" height="10" fill="#e0a800" /><rect x="20" y="46" width="24" height="8" rx="2" fill="#8a5a1a" /></svg><p>{TEAMS[tour.mine].nation} won the World Cup!</p></>}
              {tour.stage === 'out' && <p>{TEAMS[tour.mine].nation} are out of the World Cup. Try again, maybe on a different difficulty.</p>}
              {nextOpponent(tour) && (tour.stage === 'group' || tour.stage === 'semi' || tour.stage === 'final') && (
                <>
                  <div className="ar-vs"><Jersey id={tour.mine} /><b>v</b><Jersey id={nextOpponent(tour)!} /></div>
                  <p className="big">{tour.stage === 'group' ? `Group match ${tour.round + 1} of 3` : tour.stage === 'semi' ? 'SEMI-FINAL' : 'FINAL'}: {TEAMS[tour.mine].short} v {TEAMS[nextOpponent(tour)!].nation}</p>
                  <button className="ar-btn big" onClick={() => { startAudio(); prepareNext(tour); }}>PLAY MATCH</button>
                </>
              )}
              <h3 className="ar-sub" style={{ marginTop: 6 }}>Results</h3>
              <ul className="ar-results">
                {tour.results.length === 0 && <li className="ar-small">No games played yet.</li>}
                {tour.results.slice().reverse().map((r, i) => <li key={i} className={r.a === tour.mine || r.b === tour.mine ? (r.winner === tour.mine ? 'won' : 'lost') : ''}><b>{TEAMS[r.winner].short}</b> beat {TEAMS[r.winner === r.a ? r.b : r.a].short}{r.a === tour.mine || r.b === tour.mine ? ` · ${r.score}` : ''}</li>)}
              </ul>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="ar-btn" onClick={() => setScreen({ name: 'title' })}>MENU</button>
            {(tour.stage === 'champion' || tour.stage === 'out') && <button className="ar-btn big" onClick={() => setScreen({ name: 'pick', mode: 'cup' })}>NEW WORLD CUP</button>}
          </div>
        </div>
      )}

      {screen.name === 'prematch' && (
        <div className="ar-center">
          <div className="ar-panel result">
            <span className="ar-small">{screen.level.title}</span>
            <div className="ar-vs"><Jersey id={screen.level.mine!} size={72} /><b>v</b><Jersey id={screen.level.team} size={72} /></div>
            <p className="big">{TEAMS[screen.level.team].nation} batted first: {screen.oppScore}</p>
            <h1 className="win" style={{ fontSize: 44 }}>Chase {screen.level.target}</h1>
            <p>{screen.level.target} runs from {screen.level.balls} balls ({screen.level.balls / 6} overs), {screen.level.wickets} wickets. Their AI captain {TEAMS[screen.level.team].coach.name} is bowling.</p>
            <button className="ar-btn big" onClick={() => { startAudio(); setScreen({ name: 'game', level: screen.level, quick: screen.quick }); }}>START CHASE <small>Enter</small></button>
          </div>
        </div>
      )}

      {screen.name === 'result' && (
        <div className="ar-center">
          <div className="ar-panel result">
            <h1 className={screen.won ? 'win' : 'lose'}>{screen.won ? `${TEAMS[screen.level.mine!].short} WIN!` : `${TEAMS[screen.level.team].short} WIN`}</h1>
            <p className="big">{screen.runs}/{screen.wkts} from {screen.balls} balls (target {screen.level.target})</p>
            <p>{screen.line}</p>
            {lastMe && profile.name && <p className="ar-myinn"><Jersey id={screen.level.mine!} size={36} number={profile.number} /> <b>{profile.name}</b> {lastMe.runs}{lastMe.out ? '' : '*'} ({lastMe.balls}) · {lastMe.fours}×4 · {lastMe.sixes}×6</p>}
            {!screen.quick && tour && <p className="ar-small">{tour.stage === 'champion' ? 'You are World Champions!' : tour.stage === 'out' ? 'Your World Cup is over.' : tour.stage === 'group' ? `Group match ${tour.round} of 3 done.` : tour.stage === 'semi' ? 'Through to the semi-final!' : 'Into the FINAL!'}</p>}
            <div className="row">
              <button className="ar-btn big" onClick={() => setScreen(screen.quick ? { name: 'title' } : { name: 'hub' })}>{screen.quick ? 'MENU' : 'CONTINUE'} <small>Enter</small></button>
              {screen.quick && <button className="ar-btn" onClick={() => { const fi = firstInnings(screen.level.team, screen.level.mine!, screen.level.balls / 6); setScreen({ name: 'prematch', quick: true, oppScore: fi.score, level: { ...screen.level, target: fi.runs + 1 } }); }}>PLAY AGAIN</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- game

interface EndResult { won: boolean; runs: number; wkts: number; balls: number; stars: number; line: string; fours: number; sixes: number; me: { runs: number; balls: number; fours: number; sixes: number; out: boolean } }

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

function Game({ level, onQuit, onEnd }: { level: Level; onQuit: () => void; onEnd: (r: EndResult) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const team = TEAMS[level.team];
  const us = TEAMS[level.mine ?? (level.team === 'surfers' ? 'gulls' : 'surfers')];
  const [hud, setHud] = useState({ runs: 0, wkts: 0, balls: 0, need: level.target, left: level.balls, striker: '', bowler: '', freeHit: false, power: false, block: false, aim: 0, inLine: false });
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
    aim: 0,           // where you're aiming, degrees: 0 straight, + off side (screen right)
    move: 0,          // arrow held: -1 / 0 / 1
    batPt: { x: 0, y: 0 }, // batter on screen, for mouse aiming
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
    me: { runs: 0, balls: 0, fours: 0, sixes: 0, out: false },
    fours: 0,
    sixes: 0,
    milestones: new Set<number>(),
    // running: each Shift press = one run. safe = how many the shot was worth.
    run: { ok: false, safe: 0, presses: [] as number[], outOn: null as number | null },
  });
  const [runPrompt, setRunPrompt] = useState(-1); // -1: can't run; otherwise runs called so far

  const flash = useCallback((text: string, tone: string) => setToast({ text, tone, id: Math.random() }), []);

  // ---- set up the match
  useEffect(() => {
    const xi = squadFor(us, 31);
    if (PROFILE.name) xi[0] = { ...xi[0], name: PROFILE.name };
    const bowlers = team.bowlers.map((b) => ({ ...b, kmh: Math.round(b.kmh * level.pace), oversLeft: Math.max(1, Math.ceil(level.balls / 30)) }));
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
    setHud({ runs: st.runs, wkts: level.wickets - st.wicketsInHand, balls, need: Math.max(0, level.target - st.runs), left: st.ballsLeft, striker: g.names[st.strikerId] ?? '', bowler: g.names[st.currentBowlerId ?? st.lastOverBowlerId ?? ''] ?? '', freeHit: st.freeHit, power: g.kind === 'loft', block: g.kind === 'defend', aim: Math.round(g.aim), inLine: !!g.ball && inLine(g.shift, g.ball.line) });
  }

  // ---- input
  const callRun = useCallback(() => {
    const g = G.current, R = g.run;
    if (g.paused || !R.ok || R.outOn !== null || R.presses.length >= Math.min(4, R.safe + 2)) return;
    R.presses.push(performance.now());
    const n = R.presses.length;
    if (n > R.safe) {
      // one more than the shot was worth: risky. Two more: almost certain run out.
      const risk = n === R.safe + 1 ? ([0.3, 0.2, 0.3, 0.45][R.safe] ?? 0.4) * (level.assist === 'easy' ? 0.5 : level.assist === 'normal' ? 0.8 : 1) : 0.85;
      if (Math.random() < risk) R.outOn = n;
      flash(n === 1 ? 'QUICK SINGLE?' : `RISKY ${n}!`, 'red');
    } else flash(n === 1 ? 'RUN 1' : `RUN ${n}`, 'gold');
    setRunPrompt(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flash]);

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
      if (k === 'Shift') { e.preventDefault(); callRun(); return; }
      if (k === 'Escape' || k === 'p' || k === 'P') { g.paused = !g.paused; setPaused(g.paused); return; }
      if (k === 'ArrowLeft') { e.preventDefault(); g.move = -1; }
      else if (k === 'ArrowRight') { e.preventDefault(); g.move = 1; }
      else if (k === 'a' || k === 'A') { g.aim = Math.max(-150, g.aim - 15); syncHud(); }
      else if (k === 'd' || k === 'D') { g.aim = Math.min(150, g.aim + 15); syncHud(); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); g.kind = g.kind === 'loft' ? 'ground' : 'loft'; syncHud(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); g.kind = g.kind === 'defend' ? 'ground' : 'defend'; syncHud(); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.code === 'Space') e.preventDefault();
      const g = G.current;
      if ((e.key === 'ArrowLeft' && g.move < 0) || (e.key === 'ArrowRight' && g.move > 0)) g.move = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit]);

  // ---- the engine decides what happened
  function resolve(errMs: number | null) {
    const g = G.current, b = g.ball!, st = g.st!;
    const shot: ShotInput | null = errMs === null ? null : (() => {
      const angle = aimAt(g.aim, g.kind, b.deliveryId, b.field, level.assist);
      return { angle, lofted: g.kind === 'loft', defend: g.kind === 'defend', timingErrMs: errMs };
    })();
    const scale = level.scale * (inLine(g.shift, b.line) ? IN_LINE_BONUS : 1);
    let { state, record } = bowlBall(st, { deliveryId: b.deliveryId, field: b.field, shot, windowScale: scale, fieldReach: level.reach ?? 1, powerSix: true });
    if (state.pendingReview) state = confirmLbw(state);
    b.shot = shot; b.record = record; b.next = state;
    g.myLog.push(record);
    const r = record.result;
    const now = performance.now();
    if (shot) {
      g.swingAt = now; g.swingDir = sideOf(g.aim);
      const a = Math.abs(shot.timingErrMs);
      const w = timingWindows(b.kmh, false, scale);
      if (r.quality !== 'miss') batCrack(a <= w.perfect ? 1 : a <= w.good ? 0.7 : 0.35);
      if (a <= w.perfect) flash('PERFECT', 'green'); else if (a <= w.good) flash(shot.timingErrMs < 0 ? 'GOOD · EARLY' : 'GOOD · LATE', 'gold'); else flash(shot.timingErrMs < 0 ? 'TOO EARLY' : 'TOO LATE', 'red');
    }
    const contact = shot && r.quality !== 'miss' && !r.extraType;
    const canRun = !!contact && !r.wicket && !r.lbw && r.runsOffBat < 4;
    g.run = { ok: canRun, safe: r.runsOffBat, presses: [], outOn: null };
    setRunPrompt(canRun ? 0 : -1);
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
    // wait for the batters to finish the runs you called
    if (g.run.ok && g.run.presses.length) {
      const rs = runState(g.run, performance.now());
      if (performance.now() < rs.end + 350) { setTimeout(() => afterBall(), rs.end + 360 - performance.now()); return; }
    }
    const youId = `${us.id}-bat0`;
    const wasYou = g.st?.strikerId === youId;
    const shortName = (g.names[g.st?.strikerId ?? ''] ?? '').split(' ').slice(-1)[0].toUpperCase();
    // Running: you only get the runs you called with Shift.
    let actual = r.runsOffBat, runOut = false;
    const ran = g.run.ok;
    if (ran) {
      const done = g.run.presses.length - (g.run.outOn !== null ? 1 : 0);
      b.next = adjustRuns(b.next!, done - g.run.safe);
      if (g.run.outOn !== null) { b.next = quickRun(b.next, false); runOut = true; }
      actual = done;
    }
    const safeWas = g.run.safe;
    g.run = { ok: false, safe: 0, presses: [], outOn: null }; setRunPrompt(-1);
    if (r.runsOffBat === 4) g.fours++;
    if (r.runsOffBat === 6) g.sixes++;
    if (wasYou) {
      if (r.extraType !== 'wide') g.me.balls++;
      g.me.runs += actual;
      if (runOut) g.me.out = true;
      if (r.runsOffBat === 4) g.me.fours++;
      if (r.runsOffBat === 6) g.me.sixes++;
      if (r.wicket || r.lbw?.onFieldOut) g.me.out = true;
    }
    g.st = b.next!;
    g.fieldAnim = null;
    const st = g.st;
    if (r.wicket || r.lbw?.onFieldOut) { flash(r.wicket === 'caught' ? 'CAUGHT!' : r.wicket === 'bowled' ? 'BOWLED!' : 'OUT!', 'red'); roar(0.8); g.shake = performance.now() + 400; }
    else if (runOut) { flash('RUN OUT!', 'red'); roar(0.8); g.shake = performance.now() + 400; setComment('Went for the extra run... direct hit! Run out.'); }
    else if (ran && actual > 0) { flash(`${actual} RUN${actual > 1 ? 'S' : ''}`, 'gold'); setComment(actual > safeWas ? `Pushed hard for ${actual}. Made it!` : actual === safeWas ? `${actual} run${actual > 1 ? 's' : ''}, well run.` : `Only ${actual} taken. There were ${safeWas} there.`); }
    else if (ran && safeWas > 0) setComment(`No run taken. There ${safeWas > 1 ? `were ${safeWas}` : 'was one'} there. Press SHIFT to run!`);
    else if (r.runsOffBat === 6) { flash(shortName ? `SIX! ${shortName}` : 'SIX!', 'six'); roar(1); burst(g, kitOf(us.id).accent); burst(g, '#ffd23f'); }
    else if (r.runsOffBat === 4) { flash(shortName ? `FOUR! ${shortName}` : 'FOUR!', 'four'); roar(0.7); burst(g, kitOf(us.id).shirt); }
    else if (r.extraType === 'wide') flash('WIDE +1', 'white');
    else if (r.extraType === 'no-ball') flash('NO BALL · FREE HIT', 'white');
    // team milestones: 25, 50, 75, 100...
    for (const m of [25, 50, 75, 100, 125, 150]) if (st.runs >= m && !g.milestones.has(m)) { g.milestones.add(m); if (!(r.runsOffBat >= 4)) flash(`${m} UP for ${us.short}!`, 'four'); setComment(`${m} up for ${us.nation}. The crowd is on its feet!`); }
    if (wasYou && PROFILE.name && g.me.runs >= 25 && g.me.runs - r.runsOffBat < 25) { flash(`${PROFILE.name.toUpperCase()} 25*`, 'six'); burst(g, '#ffd23f'); }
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
      setTimeout(() => onEnd({ won, runs: st.runs, wkts: wk, balls, stars, line, fours: g.fours, sixes: g.sixes, me: { ...g.me } }), 1700);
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
    g.shift = 0; // back to guard for every ball
    g.phase = 'runup';
    g.phaseAt = now;
    setAi({ text: plan.reason, source: plan.source });
    const rec = level.assist === 'easy' ? recommend(plan.deliveryId, plan.field) : null;
    if (rec) {
      const spec = DELIVERIES[plan.deliveryId];
      const ang = bestAngleIn(spec.best, plan.field, rec.kind === 'loft') ?? (spec.best[0][0] + spec.best[0][1]) / 2;
      setTip(`${spec.label}: aim ${ZONES[zoneNear(ang)].n}${rec.kind === 'loft' ? ' with POWER ↑' : rec.kind === 'defend' ? ' and BLOCK ↓' : ' along the ground'}`);
    } else setTip(null);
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
      // arrows move the batter across the crease (only before you've played the ball)
      if (g.move && (!b || b.pressed === null)) {
        const was = !!b && inLine(g.shift, b.line);
        g.shift = Math.max(-0.5, Math.min(0.8, g.shift + g.move * dt * 1.5));
        if (b && inLine(g.shift, b.line) !== was) syncHud();
      }
      // slow motion for sixes
      if (g.slowmo && now > g.slowmo + 700) g.slowmo = 0;

      const W = cv.clientWidth, H = cv.clientHeight;
      ctx.save();
      if (g.shake > now) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);
      const inField = g.fieldAnim && now >= g.fieldAnim.start;
      if (inField) drawField(ctx, W, H, g, now, deco);
      else drawPitchView(ctx, W, H, g, now, deco);
      const bb = g.ball;
      if (!inField && bb && (g.phase === 'flight' || g.phase === 'runup' || (bb.pressed !== null && now < bb.pressed + 1100))) timingMeter(ctx, W, H, bb, now, level.scale * (inLine(g.shift, bb.line) ? IN_LINE_BONUS : 1));
      miniMap(ctx, W, H, g, now, kitOf(team.id), kitOf(us.id), g.fieldAnim ? null : g.aim);
      if (g.run.ok && g.fieldAnim) runInset(ctx, W, H, g.run, now, kitOf(us.id), runPrompt);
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
    const figs: { x: number; dz: number; kind: string; run: number }[] = [];
    // fielders walk in as the bowler runs up, then stay on their toes
    const walk = b && g.phase === 'runup' ? Math.min(1, (now - b.t0) / RUNUP) : b && (g.phase === 'flight' || g.phase === 'shot') ? 1 : 0;
    let fi = 0;
    for (const id of field) {
      const pos = FIELD_POSITIONS.find((x) => x.id === id); if (!pos) continue;
      fi++;
      const r = (pos.deep ? 58 : 24) - walk * (pos.deep ? 4 : 2.2);
      const a = (pos.angle * Math.PI) / 180;
      const sway = Math.sin(now / 900 + fi * 1.7) * 0.25;
      const dz = C + Math.cos(a) * r, x = Math.sin(a) * r + sway;
      const walking = b && g.phase === 'runup';
      if (dz > 2) figs.push({ x, dz, kind: 'f', run: walking ? now / 110 + fi : -1 });
    }
    figs.push({ x: 1.6, dz: C + 21.5, kind: 'ump', run: -1 });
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
      else person(ctx, p.x, p.y, p.s, kitOf(team.id).shirt, false, kitOf(team.id).trousers, fg.run);
    }
    const bp = P(0.45, bowlerDz, 0);
    bowlerFig(ctx, bp.x, bp.y - bob * bp.s, bp.s, kitOf(team.id).shirt, kitOf(team.id).trousers, arm);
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
    // where you're aiming: an arrow on the grass from the batter
    if (g.phase !== 'shot' && g.phase !== 'done') {
      const a = (g.aim * Math.PI) / 180, bx = -0.5 + g.shift;
      const L = Math.abs(g.aim) > 100 ? 3.5 : 7;
      const p0 = P(bx + Math.sin(a) * 1.2, C + Math.cos(a) * 1.2), p1 = P(bx + Math.sin(a) * L, C + Math.cos(a) * L);
      const p2 = P(bx + Math.sin(a - 0.12) * (L - 1.2), C + Math.cos(a - 0.12) * (L - 1.2)), p3 = P(bx + Math.sin(a + 0.12) * (L - 1.2), C + Math.cos(a + 0.12) * (L - 1.2));
      ctx.strokeStyle = 'rgba(255,224,60,0.85)'; ctx.lineWidth = 4; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,224,60,0.95)'; ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.closePath(); ctx.fill();
    }
    // batter (back view), shuffles with ← →
    const bat = P(-0.5 + g.shift, C + 0.2);
    g.batPt = { x: bat.x, y: bat.y - bat.s * 0.6 };
    const swingT = g.swingAt ? (now - g.swingAt) / 260 : -1;
    const st0 = g.st;
    const isYou = !!st0 && st0.strikerId === `${us.id}-bat0` && !!PROFILE.name;
    batterFig(ctx, bat.x, bat.y, bat.s, kitOf(us.id), swingT, g.swingDir, g.kind, isYou ? PROFILE.number : Number(String(st0?.strikerId ?? '').replace(/\D/g, '')) + 1 || 7, isYou ? PROFILE.name : (g.names[st0?.strikerId ?? ''] ?? '').split(' ').slice(-1)[0]);
    if (ballPos) {
      ctx.fillStyle = '#f2f53a'; ctx.strokeStyle = '#7a7a10'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ballPos.x, ballPos.y, Math.max(3, 0.05 * ballPos.s), 0, 7); ctx.fill(); ctx.stroke();
    }

  }

  // ---- drawing: top-down field when the ball is hit
  function drawField(ctx: CanvasRenderingContext2D, W: number, H: number, g: typeof G.current, now: number, deco: Deco) {
    // A 3D camera that turns from behind the batter and chases the ball.
    // World: batter at the origin, +z towards the bowler, +x the off side (screen right in the batting view).
    const fa = g.fieldAnim!;
    const slow = g.slowmo && now < g.slowmo + 700 ? 0.45 : 1;
    const u = Math.min(1, ((now - fa.start) * slow) / fa.dur);
    const FIELD_C = { x: 0, z: 10 }, RB = 62; // boundary circle
    const a = (fa.angle * Math.PI) / 180;
    // where the ball ends up
    const end = fa.caught && fa.fielder ? { x: fa.fielder.x * RB, z: -fa.fielder.y * RB } : { x: Math.sin(a) * fa.dist * RB, z: Math.cos(a) * fa.dist * RB };
    const ease = fa.runs >= 4 || fa.caught ? u : 1 - (1 - u) * (1 - u);
    const ball = { x: end.x * ease, z: end.z * ease, y: 0.9 + fa.height * Math.sin(u * Math.PI) * (fa.runs >= 6 ? 26 : fa.caught ? 16 : 3) + (1 - u) * 0.2 };
    if (fa.runs >= 6 && u > 0.92) ball.y = Math.max(0, ball.y);
    // camera: turn towards the shot, then follow
    const turn = Math.min(1, u / 0.22);
    const yawTarget = Math.atan2(end.x, end.z);
    const yaw = yawTarget * (turn * turn * (3 - 2 * turn));
    const fwd = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const target = { x: ball.x * 0.85 - fwd.x * 14, z: ball.z * 0.85 - fwd.z * 14 };
    const kc = Math.min(1, u / 0.33);
    const cam = { x: target.x * kc, z: -C + (target.z + C) * kc, y: 3.6 + Math.min(10, ball.y * 0.25) };
    const hz = H * 0.34;
    const f = H * 1.05;
    const proj = (x: number, z: number, y = 0) => {
      const dx = x - cam.x, dz = z - cam.z;
      const rx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const rz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      if (rz < 0.6) return null;
      return { x: W / 2 + (f * rx) / rz, y: hz + (f * (cam.y - y)) / rz, s: f / rz, rz };
    };
    /** Fill a ground polygon, clipped at the camera's near plane so it never flips. */
    const groundPoly = (pts0: [number, number][], fill: string) => {
      const cs = pts0.map(([x, z]) => { const dx = x - cam.x, dz = z - cam.z; return { rx: dx * Math.cos(yaw) - dz * Math.sin(yaw), rz: dx * Math.sin(yaw) + dz * Math.cos(yaw) }; });
      const out: { rx: number; rz: number }[] = [];
      for (let i = 0; i < cs.length; i++) {
        const A = cs[i], B = cs[(i + 1) % cs.length];
        const ain = A.rz >= 0.6, bin = B.rz >= 0.6;
        if (ain) out.push(A);
        if (ain !== bin) { const t = (0.6 - A.rz) / (B.rz - A.rz); out.push({ rx: A.rx + (B.rx - A.rx) * t, rz: 0.6 }); }
      }
      if (out.length < 3) return;
      ctx.fillStyle = fill; ctx.beginPath();
      out.forEach((c, i) => { const x = W / 2 + (f * c.rx) / c.rz, y = hz + (f * cam.y) / c.rz; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath(); ctx.fill();
    };
    // sky, sea, sand
    let gr = ctx.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, '#2f86d6'); gr.addColorStop(1, '#bfe6fb');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, hz + 1);
    for (const c of deco.clouds) { const x = (((c.x * W - yaw * W * 0.6 + now * c.v) % (W + 300)) + W + 300) % (W + 300) - 150; cloud(ctx, x, c.y * hz, c.s * H); }
    gr = ctx.createLinearGradient(0, hz, 0, hz + H * 0.05);
    gr.addColorStop(0, '#0f6e9e'); gr.addColorStop(1, '#22b0c8');
    ctx.fillStyle = gr; ctx.fillRect(0, hz, W, H * 0.05);
    ctx.fillStyle = '#efd9a6'; ctx.fillRect(0, hz + H * 0.05, W, H);
    // grass: the boundary circle, with mowing stripes
    const circle: [number, number][] = Array.from({ length: 120 }, (_, i) => { const t = (i / 120) * Math.PI * 2; return [FIELD_C.x + Math.sin(t) * RB, FIELD_C.z + Math.cos(t) * RB]; });
    groundPoly(circle, '#7fb946');
    ctx.save();
    {
      // clip stripes to the grass
      const path = new Path2D();
      let first = true;
      for (const [x, z] of circle) { const p = proj(x, z); if (!p) continue; if (first) { path.moveTo(p.x, p.y); first = false; } else path.lineTo(p.x, p.y); }
      path.lineTo(W + 2000, H + 2000); path.lineTo(-2000, H + 2000); path.closePath();
      ctx.clip(path);
      for (let z0 = -60; z0 < 80; z0 += 8) groundPoly([[-80, z0], [80, z0], [80, z0 + 4], [-80, z0 + 4]], 'rgba(255,255,255,0.07)');
    }
    ctx.restore();
    const ring = circle.map(([x, z]) => proj(x, z)).filter(Boolean) as { x: number; y: number }[];
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath();
    { let prev: { x: number; y: number } | null = null; for (let i = 0; i <= circle.length; i++) { const [x, z] = circle[i % circle.length]; const p = proj(x, z); if (p && prev) ctx.lineTo(p.x, p.y); else if (p) ctx.moveTo(p.x, p.y); prev = p; } }
    ctx.stroke();
    void ring;
    // mowing stripes as darker rings, and the 30-yard circle
    for (const [r, col, wdt] of [[48, 'rgba(60,120,30,0.18)', 10], [34, 'rgba(60,120,30,0.18)', 8], [22, 'rgba(255,255,255,0.45)', 1.5]] as [number, string, number][]) {
      ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); let started = false;
      for (let i = 0; i <= 120; i++) { const t = (i / 120) * Math.PI * 2; const p = proj(FIELD_C.x + Math.sin(t) * r, FIELD_C.z + Math.cos(t) * r); if (!p) { started = false; continue; } if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y); }
      ctx.stroke();
    }
    // the pitch
    groundPoly([[-1.5, -1.5], [1.5, -1.5], [1.5, 21.6], [-1.5, 21.6]], '#d2b67c');
    // everything with height, drawn far to near
    type Sprite = { rz: number; draw: () => void };
    const sprites: Sprite[] = [];
    for (const it of deco.ring) {
      const p = proj(FIELD_C.x + Math.sin(it.t) * it.r, FIELD_C.z + Math.cos(it.t) * it.r);
      if (!p || p.x < -200 || p.x > W + 200) continue;
      sprites.push({ rz: p.rz, draw: () => (it.kind === 'palm' ? palm(ctx, p.x, p.y, p.s) : it.kind === 'umb' ? umbrella(ctx, p.x, p.y, p.s, it.c) : it.kind === 'flag' ? flag(ctx, p.x, p.y, p.s, now) : person(ctx, p.x, p.y, p.s * 0.9, it.c, fa.runs >= 4 && u > 0.6 && Math.sin(now / 120 + it.t * 9) > 0)) });
    }
    // fielders: the nearest one runs to the ball
    const field = g.ball?.field ?? [];
    const homes = field.map((id) => { const q = fielderXY(id); return { id, x: q.x * RB, z: -q.y * RB }; });
    const ranked = homes.map((h, i) => ({ i, d: Math.hypot(end.x - h.x, end.z - h.z) })).sort((p1, p2) => p1.d - p2.d);
    const rankOf = new Map(ranked.map((r, k) => [r.i, k]));
    homes.forEach((h, i) => {
      const rank = rankOf.get(i) ?? 9;
      const k = fa.caught ? (rank === 0 ? Math.min(1, u * 1.2) : chaseK(2, u, false)) : chaseK(rank, u, fa.runs >= 4);
      // chase where the ball is going, not where it was
      const tx = fa.caught ? end.x : rank === 0 ? end.x : ball.x, tz = fa.caught ? end.z : rank === 0 ? end.z : ball.z;
      const x = h.x + (tx - h.x) * k, z = h.z + (tz - h.z) * k;
      const p = proj(x, z); if (!p) return;
      const moving = u < 0.95 && (rank <= 1 || u < 0.5);
      const catching = fa.caught && rank === 0 && u > 0.8;
      sprites.push({ rz: p.rz, draw: () => person(ctx, p.x, p.y, p.s, kitOf(team.id).shirt, catching, kitOf(team.id).trousers, moving && !catching ? now / (rank === 0 ? 70 : 110) + i : -1) });
    });
    // batters running
    const rsM = runState(g.run, now);
    const legs = g.run.ok ? g.run.presses.length : 0;
    const k = rsM.prog;
    const leg = Math.floor(k), frac = k - leg;
    const run = legs ? (leg % 2 === 0 ? frac : 1 - frac) * 19 : 0;
    for (const [x, z] of [[-0.6, run], [0.6, 19 - run]] as [number, number][]) {
      const p = proj(x, z); if (!p) continue;
      sprites.push({ rz: p.rz, draw: () => person(ctx, p.x, p.y, p.s, kitOf(us.id).shirt, false, kitOf(us.id).trousers, legs && k < legs ? now / 70 : -1) });
    }
    // stumps at both ends
    for (const z of [-1.2, 20.1]) { const p = proj(0, z); if (p) sprites.push({ rz: p.rz, draw: () => stumps(ctx, p, false, 0) }); }
    // the ball and its shadow
    const bp = proj(ball.x, ball.z, ball.y), sp = proj(ball.x, ball.z, 0);
    if (sp) sprites.push({ rz: sp.rz + 0.01, draw: () => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(sp.x, sp.y, Math.max(2, 0.1 * sp.s), Math.max(1, 0.04 * sp.s), 0, 0, 7); ctx.fill(); } });
    if (bp) sprites.push({ rz: bp.rz - 0.01, draw: () => {
      // a short trail behind the ball
      for (let i = 1; i <= 5; i++) {
        const uu = Math.max(0, u - i * 0.02), ee = fa.runs >= 4 || fa.caught ? uu : 1 - (1 - uu) * (1 - uu);
        const tp = proj(end.x * ee, end.z * ee, 0.9 + fa.height * Math.sin(uu * Math.PI) * (fa.runs >= 6 ? 26 : fa.caught ? 16 : 3));
        if (!tp) continue;
        ctx.fillStyle = `rgba(255,255,200,${0.35 - i * 0.06})`; ctx.beginPath(); ctx.arc(tp.x, tp.y, Math.max(3, 0.08 * tp.s) * (1 - i * 0.12), 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#f2f53a'; ctx.strokeStyle = '#6a6a10'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(bp.x, bp.y, Math.max(5, 0.09 * bp.s), 0, 7); ctx.fill(); ctx.stroke();
    } });
    sprites.sort((p, q) => q.rz - p.rz);
    for (const sp2 of sprites) sp2.draw();
    // the replay inset of the pitch, top-left, like TV
    if (u > 0.98 && fa.runs >= 4 && !fa.caught) { ctx.font = `900 ${Math.round(H * 0.12)}px "Arial Black", Arial`; ctx.textAlign = 'center'; ctx.fillStyle = fa.runs >= 6 ? '#ffd23f' : '#2bd4ff'; ctx.strokeStyle = '#0d2b3e'; ctx.lineWidth = 6; ctx.strokeText(fa.runs >= 6 ? 'SIX!' : 'FOUR!', W / 2, H * 0.3); ctx.fillText(fa.runs >= 6 ? 'SIX!' : 'FOUR!', W / 2, H * 0.3); }
  }

  function aimAtPointer(cx: number, cy: number) {
    const g = G.current;
    if (g.fieldAnim) return;
    const dx = cx - g.batPt.x, dy = g.batPt.y - cy;
    if (Math.hypot(dx, dy) < 20) return;
    const a = Math.max(-150, Math.min(150, (Math.atan2(dx, dy) * 180) / Math.PI));
    if (Math.round(a) !== Math.round(g.aim)) { g.aim = a; syncHud(); }
  }

  // ---- render
  return (
    <div className="ar game" onPointerMove={(e) => {
      // Aim with the mouse / trackpad: point where you want to hit it.
      if (e.pointerType !== 'mouse') return;
      aimAtPointer(e.clientX, e.clientY);
    }} onPointerDown={(e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      aimAtPointer(e.clientX, e.clientY);
      startAudio();
      hit();
    }}>
      <canvas ref={canvasRef} className="ar-canvas" />
      <div className="ar-hud">
        <div className="ar-score">
          <div className="team" style={{ background: kitOf(us.id).shirt, color: kitOf(us.id).shirt === '#f2c230' ? '#0b3d2a' : '#fff' }}>{us.short}</div>
          <div className="runs">{hud.runs}<small>/{hud.wkts}</small></div>
          <div className="need"><b>{hud.need}</b> needed from <b>{hud.left}</b> ball{hud.left === 1 ? '' : 's'}</div>
          <div className="lives">{Array.from({ length: level.wickets }, (_, i) => <i key={i} className={i < level.wickets - hud.wkts ? 'on' : ''} />)}</div>
        </div>
        <div className="ar-level-tag">{level.title ?? `Level ${level.n}`} · v {team.nation}</div>
        {ai && (
          <div className="ar-ai">
            <div className="who"><span className="face" style={{ background: kitOf(team.id).shirt }}>{team.coach.name.replace(/[^A-Z]/g, '').slice(0, 2)}</span><b>AI captain · {team.coach.name}</b><em className={ai.source}>{ai.source === 'ai' ? 'Claude' : 'offline rules'}</em></div>
            <p>{ai.text}</p>
          </div>
        )}
      </div>
      <div className="ar-bottom">
        <div className="ar-batter"><b>{hud.striker}</b> facing <b>{hud.bowler}</b>{hud.freeHit && <span className="fh">FREE HIT</span>}</div>
        <div className="ar-mode">
          <span className={`move ${hud.inLine ? 'on' : ''}`}>← → MOVE{hud.inLine ? ' · IN LINE ✓' : ''}</span>
          <span className="on aim">🖱 AIM: {ZONES[zoneNear(hud.aim)].n}</span>
          <button className={`pw ${hud.power ? 'on' : ''}`} onClick={() => { G.current.kind = G.current.kind === 'loft' ? 'ground' : 'loft'; syncHud(); }}>↑ POWER {hud.power ? 'ON' : 'OFF'}</button>
          <button className={`pw ${hud.block ? 'on blk' : ''}`} onClick={() => { G.current.kind = G.current.kind === 'defend' ? 'ground' : 'defend'; syncHud(); }}>↓ BLOCK</button>
          <button className={`pw run ${runPrompt < 0 ? 'off' : runPrompt === 0 ? 'ready' : 'running'}`} onClick={callRun} disabled={runPrompt < 0}>⇧ SHIFT · RUN{runPrompt > 0 ? ` ${runPrompt}` : ''}</button>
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

interface Deco { clouds: { x: number; y: number; s: number; v: number }[]; beach: { kind: 'palm' | 'umb' | 'person'; x: number; z: number; c: string }[]; flags: number[]; ring: { kind: 'palm' | 'umb' | 'person' | 'flag'; t: number; r: number; c: string }[] }
function makeDeco(): Deco {
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const cols = ['#ff6b6b', '#ffd166', '#06d6a0', '#118ab2', '#f78c6b', '#9b5de5', '#ffffff'];
  const beach: Deco['beach'] = [];
  for (let i = 0; i < 12; i++) beach.push({ kind: 'palm', x: (rnd() - 0.5) * 220, z: 76 + rnd() * 30, c: '' });
  for (let i = 0; i < 16; i++) beach.push({ kind: 'umb', x: (rnd() - 0.5) * 160, z: 69 + rnd() * 6, c: cols[i % cols.length] });
  for (let i = 0; i < 40; i++) beach.push({ kind: 'person', x: (rnd() - 0.5) * 150, z: 67.5 + rnd() * 5, c: cols[Math.floor(rnd() * cols.length)] });
  beach.sort((a, b) => b.z - a.z);
  // Around the whole ground, for the camera that follows the ball.
  const ring: Deco['ring'] = [];
  for (let i = 0; i < 16; i++) ring.push({ kind: 'flag', t: (i / 16) * Math.PI * 2, r: 63.5, c: '' });
  for (let i = 0; i < 90; i++) ring.push({ kind: 'person', t: rnd() * Math.PI * 2, r: 66 + rnd() * 6, c: cols[Math.floor(rnd() * cols.length)] });
  for (let i = 0; i < 26; i++) ring.push({ kind: 'umb', t: rnd() * Math.PI * 2, r: 70 + rnd() * 6, c: cols[i % cols.length] });
  for (let i = 0; i < 30; i++) ring.push({ kind: 'palm', t: rnd() * Math.PI * 2, r: 80 + rnd() * 25, c: '' });
  return {
    ring,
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
function person(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, cheer: boolean, legs = '#2b3a55', run = -1) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(x, y, 0.35 * s, 0.1 * s, 0, 0, 7); ctx.fill();
  if (run >= 0) {
    // running: legs scissor, body bobs and leans
    const sw = Math.sin(run) * 0.32 * s, bobY = Math.abs(Math.cos(run)) * 0.08 * s;
    y -= bobY;
    ctx.strokeStyle = legs; ctx.lineWidth = Math.max(2, 0.14 * s); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 0.06 * s, y - 0.85 * s); ctx.lineTo(x - 0.06 * s + sw, y); ctx.moveTo(x + 0.06 * s, y - 0.85 * s); ctx.lineTo(x + 0.06 * s - sw, y); ctx.stroke();
    ctx.strokeStyle = shirt; ctx.lineWidth = Math.max(1.5, 0.1 * s);
    ctx.beginPath(); ctx.moveTo(x - 0.22 * s, y - 1.4 * s); ctx.lineTo(x - 0.22 * s - sw * 0.7, y - 1.0 * s); ctx.moveTo(x + 0.22 * s, y - 1.4 * s); ctx.lineTo(x + 0.22 * s + sw * 0.7, y - 1.0 * s); ctx.stroke();
  } else { ctx.fillStyle = legs; ctx.fillRect(x - 0.18 * s, y - 0.85 * s, 0.14 * s, 0.85 * s); ctx.fillRect(x + 0.04 * s, y - 0.85 * s, 0.14 * s, 0.85 * s); }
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
function batterFig(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, kit: Kit, swingT: number, dir: Dir, kind: Kind, number: number, name: string) {
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(x, y, 0.45 * s, 0.13 * s, 0, 0, 7); ctx.fill();
  // legs with pads
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(x - 0.24 * s, y - 0.55 * s, 0.18 * s, 0.55 * s); ctx.fillRect(x + 0.06 * s, y - 0.55 * s, 0.18 * s, 0.55 * s);
  ctx.fillStyle = kit.trousers; ctx.fillRect(x - 0.24 * s, y - 0.95 * s, 0.48 * s, 0.42 * s);
  // shirt in the team's real kit
  const sx = x - 0.3 * s, sy = y - 1.62 * s, sw = 0.6 * s, sh = 0.72 * s;
  ctx.fillStyle = kit.shirt; roundRect(ctx, sx, sy, sw, sh, 0.14 * s);
  ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip();
  if (kit.pattern === 'stripes') { ctx.fillStyle = 'rgba(0,0,0,0.16)'; for (let i = 1; i < 6; i++) ctx.fillRect(sx + (i * sw) / 6, sy, sw * 0.04, sh); ctx.fillStyle = kit.accent; ctx.fillRect(sx, sy, sw * 0.14, sh); ctx.fillRect(sx + sw * 0.86, sy, sw * 0.14, sh); }
  if (kit.pattern === 'slashes') { ctx.fillStyle = kit.accent; for (let i = -1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(sx + i * sw * 0.3, sy + sh); ctx.lineTo(sx + i * sw * 0.3 + sw * 0.25, sy); ctx.lineTo(sx + i * sw * 0.3 + sw * 0.36, sy); ctx.lineTo(sx + i * sw * 0.3 + sw * 0.11, sy + sh); ctx.fill(); } }
  if (kit.pattern === 'front' || kit.pattern === 'sash') { ctx.fillStyle = kit.accent; ctx.beginPath(); ctx.moveTo(sx, sy + sh * 0.55); ctx.lineTo(sx + sw, sy + sh * 0.15); ctx.lineTo(sx + sw, sy + sh * 0.3); ctx.lineTo(sx, sy + sh * 0.7); ctx.fill(); }
  if (kit.pattern === 'palms' || kit.pattern === 'fern') { ctx.strokeStyle = kit.accent; ctx.lineWidth = Math.max(1, 0.03 * s); for (const px of [0.1, 0.9]) { ctx.beginPath(); ctx.moveTo(sx + sw * px, sy + sh); ctx.lineTo(sx + sw * px, sy + sh * 0.5); for (let j = -2; j <= 2; j++) { ctx.moveTo(sx + sw * px, sy + sh * 0.5); ctx.lineTo(sx + sw * px + j * 0.05 * s, sy + sh * 0.35); } ctx.stroke(); } }
  ctx.restore();
  // name and number on the back
  ctx.textAlign = 'center';
  const ink = kit.shirt === '#f2c230' || kit.shirt === '#7cc95a' ? '#0b2d1a' : 'rgba(255,255,255,0.95)';
  ctx.fillStyle = ink;
  if (name) { ctx.font = `900 ${Math.max(7, Math.round(0.1 * s))}px Arial`; ctx.fillText(name.toUpperCase().slice(0, 10), x, y - 1.46 * s); }
  ctx.font = `900 ${Math.round(0.26 * s)}px Arial`; ctx.lineWidth = Math.max(2, 0.03 * s); ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText(String(number), x, y - 1.16 * s); ctx.fillText(String(number), x, y - 1.16 * s);
  // helmet
  ctx.fillStyle = '#1b2a4a'; ctx.beginPath(); ctx.arc(x, y - 1.82 * s, 0.21 * s, 0, 7); ctx.fill();
  ctx.fillStyle = kit.accent; ctx.fillRect(x - 0.21 * s, y - 1.86 * s, 0.42 * s, 0.04 * s);
  // the bat: resting behind the leg, swinging through on a shot
  let ang: number;
  const side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  if (swingT < 0 || swingT > 1.6) ang = 1.95;
  else if (kind === 'defend') ang = 1.95 - Math.min(1, swingT) * 0.5;
  else { const k = Math.min(1, swingT); ang = 1.95 - k * (kind === 'loft' ? 4.0 : 3.2) - side * k * 0.6; }
  const hx = x + 0.2 * s, hy = y - 1.1 * s, L = 0.9 * s;
  ctx.strokeStyle = '#d9b46b'; ctx.lineWidth = Math.max(3, 0.13 * s); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(ang) * L * -0.3, hy - Math.sin(ang) * L * -0.3); ctx.stroke();
  ctx.lineWidth = Math.max(5, 0.2 * s); ctx.strokeStyle = '#e9c983';
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(ang) * L, hy + Math.sin(ang) * L); ctx.stroke();
  ctx.strokeStyle = kit.shirt; ctx.lineWidth = Math.max(2, 0.12 * s);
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
/**
 * Timing meter on the right, like the console cricket games: a marker runs from
 * TOO EARLY at the top to TOO LATE at the bottom as the ball comes down. Hit in
 * the green for perfect timing (full power), gold for good. The bar beside it
 * shows the power you got.
 */
function timingMeter(ctx: CanvasRenderingContext2D, W: number, H: number, b: Ball, now: number, scale: number) {
  const w = timingWindows(b.kmh, false, scale);
  const span = Math.max(w.edge * 1.5, 420);
  const mh = Math.min(330, H * 0.46), mw = 26, x0 = W - 78, y0 = H * 0.5 - mh / 2;
  const pos = (t: number) => y0 + Math.max(0, Math.min(1, (t - (b.arrival - span)) / (2 * span))) * mh;
  // frame
  ctx.fillStyle = 'rgba(8,20,40,0.62)'; roundRect(ctx, x0 - 34, y0 - 30, mw + 76, mh + 60, 12);
  // zones: red, gold, green
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + mh);
  grad.addColorStop(0, '#ff4d4d'); grad.addColorStop(1, '#ff4d4d');
  ctx.fillStyle = grad; ctx.fillRect(x0, y0, mw, mh);
  ctx.fillStyle = '#ffc53d'; ctx.fillRect(x0, pos(b.arrival - w.good), mw, pos(b.arrival + w.good) - pos(b.arrival - w.good));
  ctx.fillStyle = '#3ddc84'; ctx.fillRect(x0, pos(b.arrival - w.perfect), mw, pos(b.arrival + w.perfect) - pos(b.arrival - w.perfect));
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, mw, mh);
  // labels
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 11px Arial';
  ctx.fillText('TOO EARLY', x0 + mw / 2 + 4, y0 - 12);
  ctx.fillText('TOO LATE', x0 + mw / 2 + 4, y0 + mh + 20);
  ctx.save(); ctx.translate(x0 - 14, pos(b.arrival)); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#3ddc84'; ctx.font = '900 10px Arial'; ctx.fillText('PERFECT', 0, 4); ctx.restore();
  // marker: moves while the ball comes, freezes where you pressed
  const t = b.pressed ?? (now >= b.release ? now : null);
  if (t !== null) {
    const y = pos(t);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b1830'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0 - 8, y - 7); ctx.lineTo(x0 + 1, y); ctx.lineTo(x0 - 8, y + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillRect(x0 - 2, y - 2, mw + 4, 4); ctx.strokeRect(x0 - 2, y - 2, mw + 4, 4);
  }
  // power gauge
  const gx = x0 + mw + 10, gw = 10;
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(gx, y0, gw, mh);
  if (b.pressed !== null) {
    const err = Math.abs(b.pressed - b.arrival);
    const p = err <= w.perfect ? 1 : err <= w.good ? 0.72 : err <= w.edge ? 0.35 : 0;
    const k = Math.min(1, (now - b.pressed) / 260) * p;
    ctx.fillStyle = p >= 1 ? '#3ddc84' : p > 0.5 ? '#ffc53d' : '#ff4d4d';
    ctx.fillRect(gx, y0 + mh * (1 - k), gw, mh * k);
    ctx.fillStyle = '#fff'; ctx.font = '900 10px Arial'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(k * 100)}%`, gx + gw / 2, y0 + mh * (1 - k) - 6);
  }
  ctx.save(); ctx.translate(gx + gw + 9, y0 + mh / 2); ctx.rotate(Math.PI / 2); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '900 9px Arial'; ctx.textAlign = 'center'; ctx.fillText('POWER', 0, 0); ctx.restore();
}

/** Small round map, bottom left: the field, the fielders and where the ball goes. */
function miniMap(ctx: CanvasRenderingContext2D, W: number, H: number, g: { ball: Ball | null; fieldAnim: null | { start: number; dur: number; angle: number; dist: number; caught: boolean; runs: number; fielder?: { x: number; y: number } } }, now: number, bowlKit: Kit, batKit: Kit, aim: number | null) {
  const R = Math.min(70, H * 0.1), cx = 24 + R, cy = H - 64 - R;
  ctx.save();
  ctx.fillStyle = 'rgba(8,20,40,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, 7); ctx.fill();
  ctx.fillStyle = '#4ea83a'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#d9c28a'; ctx.fillRect(cx - R * 0.04, cy - R * 0.16, R * 0.08, R * 0.24);
  const XY = (x: number, y: number) => ({ x: cx + x * R, y: cy + y * R });
  // ball
  let ball: { x: number; y: number } | null = null;
  const fa = g.fieldAnim;
  if (fa && now >= fa.start) {
    const u = Math.min(1, (now - fa.start) / fa.dur);
    const a = (fa.angle * Math.PI) / 180;
    const end = fa.caught && fa.fielder ? fa.fielder : { x: Math.sin(a) * Math.min(1.08, fa.dist), y: -Math.cos(a) * Math.min(1.08, fa.dist) };
    const e = fa.runs >= 4 || fa.caught ? u : 1 - (1 - u) * (1 - u);
    ball = { x: end.x * e, y: 0.05 + (end.y - 0.05) * e };
  }
  // fielders
  const homes = (g.ball?.field ?? []).map((id) => fieldDot(id));
  let endPt: { x: number; y: number } | null = null;
  if (fa) { const a = (fa.angle * Math.PI) / 180; endPt = fa.caught && fa.fielder ? fa.fielder : { x: Math.sin(a) * fa.dist, y: -Math.cos(a) * fa.dist }; }
  const order = endPt ? homes.map((h, i) => ({ i, d: Math.hypot(endPt!.x - h.x, endPt!.y - h.y) })).sort((p1, p2) => p1.d - p2.d).map((r) => r.i) : [];
  for (let i = 0; i < homes.length; i++) {
    let q = homes[i];
    if (ball && fa && endPt && now >= fa.start) {
      const u = Math.min(1, (now - fa.start) / fa.dur), rank = order.indexOf(i);
      const k = fa.caught ? (rank === 0 ? Math.min(1, u * 1.2) : chaseK(2, u, false)) : chaseK(rank, u, fa.runs >= 4);
      const t = rank === 0 || fa.caught ? endPt : ball;
      q = { x: q.x + (t.x - q.x) * k, y: q.y + (t.y - q.y) * k };
    }
    const p = XY(q.x, q.y);
    ctx.fillStyle = bowlKit.shirt; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.6, 0, 7); ctx.fill(); ctx.stroke();
  }
  const bat = XY(0, 0.06);
  if (aim !== null) {
    const a = (aim * Math.PI) / 180, tip = XY(Math.sin(a) * 0.82, 0.06 - Math.cos(a) * 0.82);
    ctx.strokeStyle = '#ffe03c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(bat.x, bat.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    ctx.fillStyle = '#ffe03c'; ctx.beginPath(); ctx.arc(tip.x, tip.y, 4, 0, 7); ctx.fill();
  }
  ctx.fillStyle = batKit.shirt; ctx.strokeStyle = batKit.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bat.x, bat.y, 4, 0, 7); ctx.fill(); ctx.stroke();
  if (ball) { const p = XY(ball.x, ball.y); ctx.fillStyle = '#fff36b'; ctx.strokeStyle = '#222'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '900 9px Arial'; ctx.textAlign = 'center';
  ctx.fillText('FIELD', cx, cy - R - 12);
  ctx.restore();
}
/** Where the batters are in the runs you called: prog = runs completed (fractional). */
function runState(R: { presses: number[]; outOn: number | null }, now: number): { prog: number; end: number; outAt: number | null } {
  let end = 0, prog = 0, outAt: number | null = null;
  R.presses.forEach((p, i) => {
    const s0 = Math.max(p, end); end = s0 + RUN_MS;
    const f = Math.max(0, Math.min(1, (now - s0) / RUN_MS));
    if (R.outOn === i + 1) { prog += Math.min(f, 0.82); outAt = s0 + RUN_MS * 0.82; } else prog += f;
  });
  return { prog, end, outAt };
}

/** Side-on picture-in-picture of the batters running between the wickets. */
function runInset(ctx: CanvasRenderingContext2D, W: number, H: number, R: { safe: number; presses: number[]; outOn: number | null }, now: number, kit: Kit, called: number) {
  const w = 300, h = 120, x0 = W - w - 22, y0 = H * 0.3;
  ctx.save();
  ctx.fillStyle = '#0b1a33'; roundRect(ctx, x0, y0, w, h, 14);
  ctx.save(); ctx.beginPath(); ctx.rect(x0 + 4, y0 + 4, w - 8, h - 8); ctx.clip();
  const sky = ctx.createLinearGradient(0, y0, 0, y0 + h); sky.addColorStop(0, '#3a8ee6'); sky.addColorStop(0.62, '#bfe4ff'); sky.addColorStop(0.62, '#f0d9a0'); sky.addColorStop(1, '#e6c987');
  ctx.fillStyle = sky; ctx.fillRect(x0, y0, w, h); ctx.fillStyle = 'rgba(11,26,51,0.55)'; ctx.fillRect(x0, y0, w, 46); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
  // pitch, side on
  const L = x0 + 34, Rr = x0 + w - 34, gy = y0 + h - 26;
  ctx.fillStyle = '#5bb043'; ctx.fillRect(x0 + 8, gy, w - 16, 14);
  ctx.fillStyle = '#d9c28a'; ctx.fillRect(L - 10, gy, Rr - L + 20, 6);
  const rs = runState(R, now);
  const out = rs.outAt !== null && now >= rs.outAt;
  for (const [i, sx] of [[0, L], [1, Rr]] as [number, number][]) {
    // which end the run-out happens at: where the last runner was heading
    const broken = out && ((Math.floor(rs.prog) % 2 === 0) === (i === 1));
    ctx.strokeStyle = '#f4e3b0'; ctx.lineWidth = 3;
    for (const d of [-5, 0, 5]) {
      ctx.save(); ctx.translate(sx + d, gy);
      if (broken) ctx.rotate(d * 0.12 + Math.min(0.9, (now - rs.outAt!) / 300) * (d >= 0 ? 0.8 : -0.8));
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -26); ctx.stroke(); ctx.restore();
    }
  }
  // the two batters
  const tri = (p: number) => { const m = p % 2; return m < 1 ? m : 2 - m; };
  const moving = rs.prog < R.presses.length - (R.outOn !== null ? 0.18 : 0) && R.presses.length > 0;
  const pa = tri(rs.prog);
  for (const [k, side] of [[pa, 0], [1 - pa, 1]] as [number, number][]) {
    const x = L + 14 + (Rr - L - 28) * k;
    person(ctx, x, gy, 26, kit.shirt, false, kit.trousers, moving ? now / 60 + side * 2 : -1);
    // bat held out
    ctx.strokeStyle = '#e9c983'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + 6, gy - 30); ctx.lineTo(x + 18, gy - 12); ctx.stroke();
  }
  // text
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '900 13px Arial';
  ctx.fillText(R.presses.length ? 'RUNNING' : 'PRESS SHIFT TO RUN', x0 + 14, y0 + 22);
  ctx.font = '700 11px Arial'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('1 press = 1 run', x0 + 14, y0 + 38);
  ctx.textAlign = 'right'; ctx.font = '900 34px Arial Black, Arial'; ctx.fillStyle = '#ffd23f';
  ctx.fillText(String(Math.floor(rs.prog + 0.001)), x0 + w - 14, y0 + 44);
  if (out) { ctx.textAlign = 'center'; ctx.font = '900 26px Arial Black, Arial'; ctx.fillStyle = '#ff4d4d'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText('RUN OUT!', x0 + w / 2, y0 + 62); ctx.fillText('RUN OUT!', x0 + w / 2, y0 + 62); }
  void called;
  ctx.restore();
}

function fieldDot(id: string): { x: number; y: number } {
  if (id === 'keeper') return { x: 0, y: 0.12 };
  const p = FIELD_POSITIONS.find((f) => f.id === id);
  if (!p) return { x: 0.3, y: -0.5 };
  const r = p.deep ? 0.9 : 0.42;
  const a = (p.angle * Math.PI) / 180;
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
}
