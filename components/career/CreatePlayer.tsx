'use client';

import { useEffect, useState } from 'react';
import { useCareer } from '@/lib/career/store';
import type { BowlStyle, Difficulty, Role } from '@/lib/career/types';
import { say, startAudio, VOICES } from '@/lib/client/audio';

// Create your cricketer, then a short cinematic intro to the career.

const ROLES: { id: Role; blurb: string }[] = [
  { id: 'Batter', blurb: 'Bat near the top. Bowl a little.' },
  { id: 'All-rounder', blurb: 'Bat and bowl in every match.' },
  { id: 'Bowler', blurb: 'Bowl the big overs. Bat lower down.' },
];

const DIFFS: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'easy', label: 'Easy', blurb: 'Big timing window, slower balls, the game helps you aim. Best for your first go.' },
  { id: 'normal', label: 'Normal', blurb: 'Real timing. The game only helps a little.' },
  { id: 'pro', label: 'Pro', blurb: 'Tight timing and the shot goes exactly where you point.' },
];

export default function CreatePlayer({ onDone }: { onDone: () => void }) {
  const { dispatch } = useCareer();
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('All-rounder');
  const [style, setStyle] = useState<BowlStyle>('pace');
  const [diff, setDiff] = useState<Difficulty>('easy');
  const [step, setStep] = useState<'create' | 'intro'>('create');
  const [shown, setShown] = useState(0);
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 24);

  const intro = [
    'Pune. Six forty in the morning.',
    `${clean || 'You'}, nineteen years old, standing outside the Western Lions dressing room with a kit bag older than you are.`,
    'Three domestic matches to prove you belong. Then the franchises, then maybe India.',
    'Everyone inside that room wants something. Some of them want something from you.',
    'Every choice you make will be remembered.',
  ];

  useEffect(() => {
    if (step !== 'intro') return;
    if (shown >= intro.length) return;
    say(intro[shown], VOICES.commentator);
    const t = window.setTimeout(() => setShown((n) => n + 1), 2300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, shown]);

  if (step === 'intro') {
    return (
      <div className="create" style={{ minHeight: '100dvh', justifyContent: 'center' }}>
        <h3>Career mode</h3>
        <div className="intro-lines">
          {intro.slice(0, Math.max(1, shown)).map((l, i) => <p key={i}>{l}</p>)}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <button className="cc-btn big" onClick={() => { startAudio(); dispatch({ type: 'new', player: { name: clean || 'Arjun Rao', role, bowlStyle: style, difficulty: diff } }); onDone(); }}>
            Walk into the dressing room
          </button>
          {shown < intro.length && <button className="cc-btn ghost" onClick={() => setShown(intro.length)}>Skip</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="create">
      <div>
        <div className="brandmark" style={{ marginBottom: 14 }}>Captain&apos;s <span>Call</span></div>
        <h1>Create your cricketer</h1>
        <p className="dim" style={{ marginTop: 8 }}>A cricket career with real T20 rules and the drama behind the scenes. Every player and journalist in the game is made up.</p>
      </div>

      <div className="field">
        <label htmlFor="pname">Your name</label>
        <input id="pname" className="input" value={name} maxLength={24} placeholder="Arjun Rao" autoComplete="off" onChange={(e) => setName(e.target.value.replace(/[^\p{L}\p{M} .'-]/gu, ''))} />
      </div>

      <div className="field">
        <label>What kind of player are you?</label>
        <div className="rolecards">
          {ROLES.map((r) => (
            <button key={r.id} className={`rolecard ${role === r.id ? 'on' : ''}`} onClick={() => setRole(r.id)} aria-pressed={role === r.id}>
              <b>{r.id}</b><span>{r.blurb}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>How do you bowl?</label>
        <div className="seg">
          <button className={style === 'pace' ? 'on' : ''} onClick={() => setStyle('pace')} aria-pressed={style === 'pace'}>Fast</button>
          <button className={style === 'spin' ? 'on' : ''} onClick={() => setStyle('spin')} aria-pressed={style === 'spin'}>Spin</button>
        </div>
      </div>

      <div className="field">
        <label>Difficulty</label>
        <div className="seg">
          {DIFFS.map((d) => <button key={d.id} className={diff === d.id ? 'on' : ''} onClick={() => setDiff(d.id)} aria-pressed={diff === d.id}>{d.label}</button>)}
        </div>
        <p className="dim small">{DIFFS.find((d) => d.id === diff)!.blurb} You can change this any time in My Profile.</p>
      </div>

      <button className="cc-btn big wide" onClick={() => { startAudio(); setStep('intro'); setShown(0); }}>Start my career</button>
    </div>
  );
}
