'use client';

import { useState } from 'react';
import { useCareer } from '@/lib/career/store';
import { TEAMS, VENUES, type Venue } from '@/lib/career/world';
import type { MatchSpec } from '@/lib/career/matchSetup';

// The World Tour: the famous grounds of world cricket. Each unlocks as your
// career grows; any unlocked ground can be played as an exhibition match.

export function homeTeamFor(v: Venue, ourTeam: string): string {
  if (v.country === 'England') return 'eng';
  if (v.country === 'South Africa') return 'sa';
  if (v.country === 'Australia') return 'aus';
  if (v.country === 'UAE') return ourTeam === 'dragons' ? 'cyclones' : 'dragons';
  if (v.id === 'wankhede') return ourTeam === 'monarchs' ? 'dragons' : 'monarchs';
  if (v.id === 'eden') return 'eastern';
  return ourTeam === 'eastern' ? 'northern' : 'eastern';
}

const REGIONS = [
  { label: 'ENGLAND', x: 47, y: 22 }, { label: 'UAE', x: 60, y: 41 }, { label: 'INDIA', x: 70, y: 43 },
  { label: 'SOUTH AFRICA', x: 53, y: 84 }, { label: 'AUSTRALIA', x: 86, y: 70 },
];

const GROUNDS = VENUES.filter((v) => v.country !== 'Beach');

export default function WorldTour({ onBack, onPlay }: { onBack: () => void; onPlay: (spec: MatchSpec) => void }) {
  const { career } = useCareer();
  const [sel, setSel] = useState<string>(career?.unlockedVenues[0] ?? 'pune');
  if (!career) return null;
  const v = GROUNDS.find((x) => x.id === sel)!;
  const open = career.unlockedVenues.includes(v.id);
  const opp = homeTeamFor(v, career.teamId);

  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Home</button>
      <div className="sub">
        <div className="sub-head"><div><h3>World Tour</h3><h1>The great grounds</h1></div><span className="dim small">{career.unlockedVenues.length} of {GROUNDS.length} unlocked</span></div>
        <div className="worldmap" role="group" aria-label="World map of cricket grounds">
          <svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden>
            {Array.from({ length: 11 }, (_, i) => <line key={`v${i}`} x1={i * 10} y1="0" x2={i * 10} y2="50" stroke="rgba(255,255,255,0.05)" strokeWidth="0.15" />)}
            {Array.from({ length: 6 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 10} x2="100" y2={i * 10} stroke="rgba(255,255,255,0.05)" strokeWidth="0.15" />)}
          </svg>
          {REGIONS.map((r) => <span key={r.label} style={{ position: 'absolute', left: `${r.x}%`, top: `${r.y}%`, transform: 'translate(-50%,-50%)', fontFamily: 'var(--cc-cond)', fontWeight: 900, letterSpacing: '0.2em', fontSize: 'clamp(9px, 1.6vw, 15px)', color: 'rgba(255,255,255,0.13)' }}>{r.label}</span>)}
          {GROUNDS.map((x) => (
            <button key={x.id} className={`pin ${career.unlockedVenues.includes(x.id) ? '' : 'locked'} ${x.id === sel ? 'on' : ''}`} style={{ left: `${x.map.x}%`, top: `${x.map.y}%` }} onClick={() => setSel(x.id)} aria-label={x.name} title={x.name} />
          ))}
        </div>
        <div className="grid2">
          <div className="cc-panel cc-pad">
            <span className={`cc-tag ${open ? 'gold' : ''}`}>{open ? 'Unlocked' : 'Locked'}</span>
            <h2 style={{ marginTop: 8 }}>{v.name}</h2>
            <p className="dim">{v.city}, {v.country} · {v.time === 'day' ? 'Day match' : v.time === 'dusk' ? 'Twilight match' : 'Under lights'} · {v.boundary} m boundaries</p>
            <p style={{ marginTop: 8 }}>{v.feel}</p>
            {open ? (
              <div style={{ marginTop: 14 }}>
                <button className="cc-btn" onClick={() => onPlay({ kind: 'exhibition', opponentId: opp, venueId: v.id, fixtureId: `ex-${v.id}-${Date.now().toString(36)}`, competition: 'Exhibition', label: `Exhibition at ${v.name}` })}>
                  Play here v {TEAMS[opp].nation}
                </button>
                <p className="dim small" style={{ marginTop: 6 }}>Exhibition matches don&apos;t change your career stats.</p>
              </div>
            ) : <p className="gold small" style={{ marginTop: 12 }}>How to unlock: {v.unlock}</p>}
          </div>
          <div className="venue-list">
            {GROUNDS.map((x) => (
              <button key={x.id} className={`venue ${x.id === sel ? 'on' : ''} ${career.unlockedVenues.includes(x.id) ? '' : 'locked'}`} onClick={() => setSel(x.id)}>
                <b className="cond">{x.name}</b><br /><span className="dim small">{x.city}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
