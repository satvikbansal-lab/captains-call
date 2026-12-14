'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useCareer } from '@/lib/career/store';
import { eventById } from '@/lib/career/events';
import { CHARACTERS, kitFor, lineSpeakerName, teamColours } from '@/lib/career/characters';
import type { CareerState, ChoiceDef, Effects, SceneLine, CharId } from '@/lib/career/types';
import { NARRATOR, type CastMember } from '@/lib/data/scenes';
import { fetchScene } from '@/lib/client/api';
import { say, startAudio } from '@/lib/client/audio';
import type { StoryStage } from '@/lib/three/storyStage';

// A story event played as a 3D scene: the characters speak (voice + subtitles),
// you pick one of the choices, say your line, and see what happens. Claude
// rewrites the dialogue in each character's voice; the choices and their
// consequences are fixed rules.

type Step = 'loading' | 'talk' | 'choose' | 'reply' | 'outcome';

export function castMember(id: CharId, s: CareerState, i: number): CastMember {
  const c = CHARACTERS[id];
  return { name: c.name, kit: kitFor(id, s, i), voice: c.voice, manner: id === 'fixer' ? 'shady' : undefined };
}

export function youMember(s: CareerState): CastMember {
  const [shirt, trousers] = teamColours(s.teamId);
  return { name: s.player.name, kit: { shirt, trousers, skin: '#c68642' }, voice: { lang: 'en-IN', pitch: 1.05, rate: 1.05 } };
}

export function effectChips(e: Effects): { text: string; up: boolean }[] {
  const out: { text: string; up: boolean }[] = [];
  for (const [id, r] of Object.entries(e.rel ?? {})) {
    const name = CHARACTERS[id as CharId].name.split(' ')[0];
    if (r?.trust) out.push({ text: `${name} trust ${r.trust > 0 ? '+' : ''}${r.trust}`, up: r.trust > 0 });
    if (r?.respect) out.push({ text: `${name} respect ${r.respect > 0 ? '+' : ''}${r.respect}`, up: r.respect > 0 });
  }
  if (e.reputation) out.push({ text: `Reputation ${e.reputation > 0 ? '+' : ''}${e.reputation}`, up: e.reputation > 0 });
  if (e.confidence) out.push({ text: `Form ${e.confidence > 0 ? '+' : ''}${e.confidence}`, up: e.confidence > 0 });
  if (e.fatigue) out.push({ text: `Fitness ${e.fatigue > 0 ? '-' : '+'}${Math.abs(e.fatigue)}`, up: e.fatigue < 0 });
  if (e.money) out.push({ text: `Earnings ${e.money > 0 ? '+' : ''}₹${e.money}L`, up: e.money > 0 });
  if (e.discipline) out.push({ text: `Demerit points +${e.discipline}`, up: false });
  if (e.endorsement) out.push({ text: `New sponsor: ${e.endorsement}`, up: true });
  return out;
}

export default function EventScene({ eventId, onDone }: { eventId: string; onDone: () => void }) {
  const { career, dispatch } = useCareer();
  const ev = eventById(eventId);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StoryStage | null>(null);
  const [step, setStep] = useState<Step>('loading');
  const [lines, setLines] = useState<SceneLine[]>([]);
  const [index, setIndex] = useState(0);
  const [source, setSource] = useState<'ai' | 'rules'>('rules');
  const [picked, setPicked] = useState<ChoiceDef | null>(null);
  const [sub, setSub] = useState<{ who: string; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const token = useRef(0);
  // Freeze the career as it was when the scene opened, so lines don't change mid-scene.
  const s0 = useMemo(() => career, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3D stage
  useEffect(() => {
    if (!ev || !s0) return;
    let stage: StoryStage | null = null;
    let ro: ResizeObserver | null = null;
    let dead = false;
    import('@/lib/three/storyStage').then(({ StoryStage: S }) => {
      if (dead || !canvasRef.current) return;
      try {
        const cast = ev.cast.map((id, i) => castMember(id, s0, i));
        stage = ev.phone
          ? new S(canvasRef.current, ev.env, null, [], youMember(s0), { phone: true })
          : new S(canvasRef.current, ev.env, cast[0], cast.slice(1), youMember(s0));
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
    return () => { dead = true; ro?.disconnect(); stage?.dispose(); stageRef.current = null; };
  }, [ev, s0]);

  // Lines: Claude rewrites them in character, with the written lines as the fallback.
  useEffect(() => {
    if (!ev || !s0) return;
    let live = true;
    const written = ev.lines(s0);
    fetchScene({
      eventId: ev.id, title: ev.title, place: ev.place, playerName: s0.player.name,
      cast: ev.cast.map((id) => ({ id, name: CHARACTERS[id].name, personality: CHARACTERS[id].personality, wants: CHARACTERS[id].wants, memories: s0.relationships[id].memories, trust: s0.relationships[id].trust, respect: s0.relationships[id].respect })),
      lines: written.filter((l) => l.who !== 'you'),
      choices: ev.choices.map((c) => c.label),
      pastDecisions: s0.decisions.map((d) => d.summary),
    }).then((r) => {
      if (!live) return;
      setSource(r.source);
      setLines(r.lines as SceneLine[]);
      setIndex(0);
      setStep('talk');
    });
    return () => { live = false; };
  }, [ev, s0]);

  // One line at a time; the camera cuts to whoever is talking.
  useEffect(() => {
    if (step !== 'talk' || !s0 || !ev) return;
    const line = lines[index];
    if (!line) { setStep('choose'); stageRef.current?.setTalking(null); setSub(null); return; }
    const my = ++token.current;
    const castIdx = line.who === 'narrator' || line.who === 'you' ? -1 : ev.cast.indexOf(line.who as CharId);
    if (castIdx >= 0 && !ev.phone) { stageRef.current?.focus(castIdx); stageRef.current?.setTalking('speaker'); }
    else stageRef.current?.setTalking(ev.phone && castIdx >= 0 ? 'speaker' : null);
    setSub({ who: ev.phone && castIdx >= 0 ? `${CHARACTERS[line.who as CharId].name} (on the phone)` : lineSpeakerName(line.who, s0.player.name), text: line.text });
    const voice = castIdx >= 0 ? CHARACTERS[line.who as CharId].voice : NARRATOR;
    const started = performance.now();
    const minRead = 1200 + line.text.length * 45;
    say(line.text, voice, {
      onEnd: () => {
        const wait = Math.max(250, minRead - (performance.now() - started));
        window.setTimeout(() => { if (token.current === my) setIndex((i) => i + 1); }, wait);
      },
    });
  }, [step, index, lines, s0, ev]);

  if (!ev || !s0) {
    return (
      <div className="cc-center"><div><h2>That scene is not available</h2><p className="dim" style={{ margin: '8px 0 16px' }}>It may already have been played.</p><button className="cc-btn" onClick={onDone}>Back home</button></div></div>
    );
  }

  function skip() {
    startAudio();
    if (step === 'talk') { token.current++; window.speechSynthesis?.cancel(); setIndex((i) => i + 1); }
  }

  function choose(c: ChoiceDef) {
    startAudio();
    setPicked(c);
    setStep('reply');
    stageRef.current?.setTalking('you');
    setSub({ who: s0!.player.name, text: c.say });
    const my = ++token.current;
    const started = performance.now();
    say(c.say.replace(/^\(.*\)$/, ''), youMember(s0!).voice, {
      onEnd: () => window.setTimeout(() => {
        if (token.current !== my) return;
        setStep('outcome');
        stageRef.current?.setTalking(null);
        const text = c.outcome(s0!);
        setSub({ who: 'What happens', text });
        say(text, NARRATOR);
      }, Math.max(200, 1500 - (performance.now() - started))),
    });
  }

  function finish() {
    if (!picked) return;
    window.speechSynthesis?.cancel();
    dispatch({ type: 'resolve', eventId: ev!.id, choiceId: picked.id });
    onDone();
  }

  const chips = picked ? effectChips(picked.effects(s0)) : [];
  return (
    <div className="scene" ref={wrapRef} onClick={step === 'talk' ? skip : undefined} style={failed ? { background: 'radial-gradient(100% 70% at 50% 20%, #1b2533, #07090b)' } : undefined}>
      {!failed && <canvas ref={canvasRef} />}
      <button className="cc-back" onClick={(e) => { e.stopPropagation(); window.speechSynthesis?.cancel(); onDone(); }}>‹ Later</button>
      <div className="scene-top"><span /><span className={`cc-tag ${source === 'ai' ? 'blue' : ''}`}>{source === 'ai' ? 'AI dialogue' : 'Story'}</span></div>
      <div className="scene-title"><h3>{ev.place}</h3><h1 style={{ fontSize: 'clamp(26px, 5vw, 40px)' }}>{ev.title}</h1></div>
      {ev.phone && (step === 'loading' || step === 'talk') && <div className="phone-card">Incoming call · {CHARACTERS[ev.cast[0]].name}</div>}

      <div className="scene-bottom" onClick={(e) => { if (step !== 'talk') e.stopPropagation(); }}>
        {step === 'loading' && <div className="sub-line"><b>…</b><p className="dim">The scene is starting.</p></div>}
        {sub && step !== 'choose' && step !== 'loading' && (
          <div className="sub-line">
            <b>{sub.who}</b>
            <p>{sub.text}</p>
            {step === 'talk' && <span className="tap">Tap to skip ›</span>}
          </div>
        )}
        {step === 'choose' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3>What do you do?</h3>
            {ev.choices.map((c) => (
              <button key={c.id} className="opt" onClick={() => choose(c)}>{c.label}<small>“{c.say}”</small></button>
            ))}
            <button className="cc-btn ghost" onClick={() => { setIndex(0); setStep('talk'); }}>Hear it again</button>
          </div>
        )}
        {step === 'outcome' && (
          <>
            {chips.length > 0 && <div className="fx">{chips.map((c, i) => <span key={i} className={c.up ? 'up' : 'down'}>{c.text}</span>)}</div>}
            <button className="cc-btn big" onClick={finish}>Continue</button>
          </>
        )}
      </div>
    </div>
  );
}
