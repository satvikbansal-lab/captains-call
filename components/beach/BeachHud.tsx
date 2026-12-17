'use client';

import { FIELD_POSITIONS } from '@/lib/engine/field';
import type { BallRecord, Field, MatchState } from '@/lib/engine/types';
import type { Dir, Kind } from '@/lib/engine/controls';

// The match screen furniture for the Beach Edition: score box bottom-left,
// "bowler to batter" bar, fielder radar top-right, round pause button, the
// shot selector on the left with POWER on the right, and the crab that holds
// up the boundary sign.

export function ScoreBox({ short, colour, st, wkts, names, thisOver }: {
  short: string; colour: string; st: MatchState; wkts: number; names: Record<string, string>; thisOver: BallRecord[];
}) {
  const balls = st.totalOvers * 6 - st.ballsLeft;
  const fig = (id: string) => {
    let r = 0, b = 0;
    for (const x of st.log) if (x.strikerId === id) { r += x.result.runsOffBat; if (!x.result.extraType) b++; }
    return `${r}(${b})`;
  };
  const dots = [...thisOver.map((x) => {
    const r = x.result;
    return r.wicket || r.lbw?.onFieldOut ? 'W' : r.extraType === 'wide' ? 'wd' : r.extraType === 'no-ball' ? 'nb' : String(r.runsOffBat);
  })];
  while (dots.length < 6) dots.push('');
  return (
    <div className="bx-score">
      <div className="bx-top"><b style={{ color: colour === '#f2f2f2' ? '#fff' : undefined }}>{short}</b><b>{st.runs}/{wkts}</b></div>
      <div className="bx-overs">Overs {Math.floor(balls / 6)}.{balls % 6}({st.totalOvers}){st.target !== null ? ` · Need ${Math.max(0, st.target - st.runs)}` : ''}</div>
      <div className="bx-bat">
        <span>{names[st.strikerId] ?? ''}{' *'}</span><span>{fig(st.strikerId)}</span>
        <span>{names[st.nonStrikerId] ?? ''}</span><span>{fig(st.nonStrikerId)}</span>
      </div>
      <div className="bx-dots">{dots.slice(0, Math.max(6, dots.length)).map((d, i) => <i key={i} className={d === 'W' ? 'w' : d === '4' ? 'b4' : d === '6' ? 'b6' : d ? 'on' : ''}>{d}</i>)}</div>
    </div>
  );
}

export function Radar({ field }: { field: Field | null }) {
  // Top-down: batter at the top, bowler at the bottom; off side on the left like the TV view.
  return (
    <svg className="bx-radar" viewBox="-50 -50 100 100" aria-hidden>
      <circle r="48" fill="rgba(20,30,25,0.72)" stroke="rgba(255,255,255,0.25)" />
      <circle r="22" fill="none" stroke="rgba(255,255,255,0.18)" strokeDasharray="2 3" />
      <rect x="-2" y="-8" width="4" height="16" fill="rgba(230,210,160,0.8)" />
      <circle cx="0" cy="-7" r="2.6" fill="#ff4d4d" />
      <circle cx="0" cy="7" r="2.2" fill="#ffffff" />
      {(field ?? []).map((id) => {
        const p = FIELD_POSITIONS.find((f) => f.id === id);
        if (!p) return null;
        const r = p.deep ? 40 : 18;
        const a = (p.angle * Math.PI) / 180;
        // angle 0 = straight down the ground (towards the bowler, bottom); positive = off side (left).
        return <circle key={id} cx={-Math.sin(a) * r} cy={-7 + Math.cos(a) * r} r="2.6" fill="#5dff5d" />;
      })}
    </svg>
  );
}

export function BowlerBar({ bowler, batter }: { bowler: string; batter: string }) {
  return <div className="bx-bar"><b>{bowler}</b> to <b>{batter}</b></div>;
}

/** Left: the shot selector (arc for direction, slider for attack/defend). Right: POWER. */
export function ShotControls({ dir, kind, setDir, setKind, live, rec }: {
  dir: Dir; kind: Kind; setDir: (d: Dir) => void; setKind: (k: Kind) => void; live: boolean; rec?: { dir: Dir; kind: Kind } | null;
}) {
  const knobX = dir === 'left' ? 14 : dir === 'right' ? 86 : 50;
  const knobY = dir === 'straight' ? 82 : 70;
  return (
    <>
      <div className="bx-shot" onPointerDown={(e) => e.stopPropagation()}>
        <div className="bx-slider" role="group" aria-label="Attack or defend">
          <button className={kind !== 'defend' ? 'on' : ''} onPointerDown={(e) => { e.preventDefault(); setKind(kind === 'defend' ? 'ground' : kind); }} aria-label="Attack">ATT</button>
          <div className="bx-track"><span style={{ top: kind === 'defend' ? '78%' : '8%' }} /></div>
          <button className={kind === 'defend' ? 'on' : ''} onPointerDown={(e) => { e.preventDefault(); setKind('defend'); }} aria-label="Defend">DEF</button>
        </div>
        <div className="bx-arc" role="group" aria-label="Shot direction">
          <svg viewBox="0 0 100 100" aria-hidden>
            <path d="M8 66 Q50 104 92 66" fill="none" stroke="rgba(140,230,240,0.9)" strokeWidth="9" strokeLinecap="round" />
            <circle cx={knobX} cy={knobY} r="9" fill="#fff" stroke="#2bb3c9" strokeWidth="3" />
          </svg>
          <button className={`l ${rec?.dir === 'left' && live ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setDir(dir === 'left' ? 'straight' : 'left'); }} aria-label="Aim off side (left)">OFF</button>
          <button className="m" onPointerDown={(e) => { e.preventDefault(); setDir('straight'); }} aria-label="Aim straight">STR</button>
          <button className={`r ${rec?.dir === 'right' && live ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); setDir(dir === 'right' ? 'straight' : 'right'); }} aria-label="Aim leg side (right)">LEG</button>
        </div>
      </div>
      <button className={`bx-power ${kind === 'loft' ? 'on' : ''} ${rec?.kind === 'loft' && live ? 'rec' : ''}`} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); setKind(kind === 'loft' ? 'ground' : 'loft'); }} aria-label="Power shot (in the air)">
        <svg viewBox="0 0 60 40" aria-hidden><path d="M4 30 C10 6 34 2 44 14 C36 10 26 14 28 24 C30 32 44 32 56 26 C48 38 18 40 4 30 Z" fill="#fff" /></svg>
        <span>POWER</span>
      </button>
    </>
  );
}

/** The beach crab that pops up with a 4 or a 6 sign. */
export function Crab({ runs }: { runs: number }) {
  return (
    <div className="bx-crab" aria-label={`${runs} runs`}>
      <svg viewBox="0 0 200 170" aria-hidden>
        <rect x="62" y="6" width="76" height="62" rx="8" fill="#fff" stroke="#2a7fd4" strokeWidth="6" />
        <text x="100" y="56" textAnchor="middle" fontSize="50" fontWeight="900" fontFamily="Arial Black, Arial, sans-serif" fill="#1d2a3a">{runs}</text>
        <path d="M60 60 q-24 -10 -30 -34 q16 2 22 16 z" fill="#ff5a2a" />
        <path d="M140 60 q24 -10 30 -34 q-16 2 -22 16 z" fill="#ff5a2a" />
        <path d="M70 66 q-14 6 -10 24" stroke="#ff5a2a" strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M130 66 q14 6 10 24" stroke="#ff5a2a" strokeWidth="10" fill="none" strokeLinecap="round" />
        <ellipse cx="100" cy="128" rx="62" ry="36" fill="#ff6a2f" />
        <ellipse cx="100" cy="120" rx="48" ry="22" fill="#ff8a4f" />
        {[-1, 1].map((sd) => [0, 1, 2].map((i) => <path key={`${sd}${i}`} d={`M${100 + sd * 56} ${126 + i * 10} q${sd * 22} ${4 + i * 6} ${sd * 30} ${18 + i * 6}`} stroke="#e2501f" strokeWidth="7" fill="none" strokeLinecap="round" />))}
        <circle cx="82" cy="104" r="15" fill="#fff" /><circle cx="118" cy="104" r="15" fill="#fff" />
        <circle cx="85" cy="106" r="7" fill="#111" /><circle cx="115" cy="106" r="7" fill="#111" />
        <path d="M86 136 q14 12 28 0" stroke="#7a1c08" strokeWidth="5" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}
