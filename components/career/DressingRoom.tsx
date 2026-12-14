'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { topicsFor, useCareer } from '@/lib/career/store';
import { CHARACTERS, lineSpeakerName, standing } from '@/lib/career/characters';
import { blockingEvents } from '@/lib/career/progression';
import type { CharId, SceneLine } from '@/lib/career/types';
import { NARRATOR } from '@/lib/data/scenes';
import { say, startAudio } from '@/lib/client/audio';
import type { StoryStage } from '@/lib/three/storyStage';
import { castMember, effectChips, youMember } from './EventScene';

// The dressing room: walk up to a teammate and talk. What they say depends on
// their personality, what they want, and what they remember you doing.

const ROOM: CharId[] = ['coach', 'captain', 'raghav', 'kabir', 'ishaan'];

export default function DressingRoom({ onBack, onEvent }: { onBack: () => void; onEvent: (eventId: string) => void }) {
  const { career, dispatch } = useCareer();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StoryStage | null>(null);
  const [who, setWho] = useState<CharId | null>(null);
  const [talk, setTalk] = useState<{ lines: SceneLine[]; i: number; chips: { text: string; up: boolean }[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const token = useRef(0);
  const firstCareer = useMemo(() => career, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!firstCareer) return;
    let stage: StoryStage | null = null;
    let ro: ResizeObserver | null = null;
    let dead = false;
    import('@/lib/three/storyStage').then(({ StoryStage: S }) => {
      if (dead || !canvasRef.current) return;
      try {
        const cast = ROOM.map((id, i) => castMember(id, firstCareer, i));
        stage = new S(canvasRef.current, 'dressing', cast[0], cast.slice(1), youMember(firstCareer));
      } catch {
        setFailed(true);
        return;
      }
      stageRef.current = stage;
      const fit = () => {
        const r = wrapRef.current?.getBoundingClientRect();
        if (r) stage?.resize(Math.max(1, r.width), Math.max(1, r.height));
      };
      fit();
      ro = new ResizeObserver(fit);
      if (wrapRef.current) ro.observe(wrapRef.current);
    }).catch(() => setFailed(true));
    return () => { dead = true; ro?.disconnect(); stage?.dispose(); stageRef.current = null; window.speechSynthesis?.cancel(); };
  }, [firstCareer]);

  // Play the conversation lines.
  useEffect(() => {
    if (!talk || !career) return;
    const line = talk.lines[talk.i];
    if (!line) { stageRef.current?.setTalking(null); return; }
    const my = ++token.current;
    const idx = ROOM.indexOf(line.who as CharId);
    if (idx >= 0) { stageRef.current?.focus(idx); stageRef.current?.setTalking('speaker'); } else stageRef.current?.setTalking(null);
    const started = performance.now();
    say(line.text, idx >= 0 ? CHARACTERS[line.who as CharId].voice : NARRATOR, {
      onEnd: () => window.setTimeout(() => { if (token.current === my) setTalk((t) => (t ? { ...t, i: t.i + 1 } : t)); }, Math.max(250, 1100 + line.text.length * 40 - (performance.now() - started))),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talk?.i, talk?.lines]);

  if (!career) return null;
  const block = blockingEvents(career);

  function pick(id: CharId) {
    startAudio();
    setWho(id);
    setTalk(null);
    const idx = ROOM.indexOf(id);
    stageRef.current?.focus(idx);
    stageRef.current?.setTalking(null);
  }

  function ask(topicId: string) {
    if (!who || !career) return;
    const t = topicsFor(career, who).find((x) => x.id === topicId);
    if (!t || t.used) return;
    const r = t.talk(career);
    dispatch({ type: 'talk', charId: who, topicId, effects: r.effects });
    setTalk({ lines: r.lines, i: 0, chips: r.effects ? effectChips(r.effects) : [] });
  }

  const line = talk?.lines[talk.i];
  const finished = talk && !line;
  return (
    <div className="scene" ref={wrapRef} style={failed ? { background: 'radial-gradient(100% 70% at 50% 20%, #1b2533, #07090b)' } : undefined}>
      {!failed && <canvas ref={canvasRef} />}
      <button className="cc-back" onClick={() => { window.speechSynthesis?.cancel(); onBack(); }}>‹ Home</button>
      <div className="scene-title"><h3>Western Lions · Day {career.day}</h3><h1 style={{ fontSize: 'clamp(26px, 5vw, 40px)' }}>Dressing room</h1></div>

      <div className="scene-bottom">
        {block.length > 0 && !who && (
          <button className="opt" style={{ borderColor: 'var(--cc-red)' }} onClick={() => onEvent(block[0].eventId!)}>{block[0].title}<small>{block[0].detail} Tap to deal with it now.</small></button>
        )}
        {line && (
          <div className="sub-line" onClick={() => { token.current++; window.speechSynthesis?.cancel(); setTalk((t) => (t ? { ...t, i: t.i + 1 } : t)); }}>
            <b>{lineSpeakerName(line.who, career.player.name)}</b><p>{line.text}</p><span className="tap">Tap to skip ›</span>
          </div>
        )}
        {finished && talk!.chips.length > 0 && <div className="fx">{talk!.chips.map((c, i) => <span key={i} className={c.up ? 'up' : 'down'}>{c.text}</span>)}</div>}
        {who && !line && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div><b className="cond" style={{ fontSize: 18 }}>{CHARACTERS[who].name}</b> <span className="dim small">· {CHARACTERS[who].role} · {standing(career, who)}</span></div>
            <p className="dim small">{CHARACTERS[who].personality}</p>
            {topicsFor(career, who).map((t) => (
              <button key={t.id} className={`opt ${t.used ? 'used' : ''}`} disabled={t.used} onClick={() => ask(t.id)}>{t.label}{t.used && <small>Already talked about this today</small>}</button>
            ))}
            <button className="cc-btn ghost" onClick={() => { setWho(null); setTalk(null); stageRef.current?.focus(0); }}>Talk to someone else</button>
          </div>
        )}
        {!who && (
          <>
            <h3>Who do you want to talk to?</h3>
            <div className="cast-row">
              {ROOM.map((id) => (
                <button key={id} className="cast" onClick={() => pick(id)}>
                  <b>{CHARACTERS[id].name.split(' ')[0]}</b><span>{CHARACTERS[id].role}</span><br /><span>{standing(career, id)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
