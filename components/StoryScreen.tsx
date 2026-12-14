'use client';

import { useEffect, useRef, useState } from 'react';
import type { Choice, Meters, StoryCard, StoryFlags } from '@/lib/data/story';
import { NARRATOR, sceneFor, toLines, YOU } from '@/lib/data/scenes';
import { fetchStory } from '@/lib/client/api';
import { say, startAudio } from '@/lib/client/audio';
import type { StoryStage } from '@/lib/three/storyStage';

// A Crossroads choice played as a 3D scene: the characters stand where it happens
// and speak their lines (with subtitles), then you choose, say your line, and see
// what happens. The AI retells the situation in the characters' voices; the
// effects of each choice are fixed story rules.

type Line = { who: string; text: string; speaker: boolean };
type Step = 'loading' | 'talk' | 'choose' | 'reply' | 'outcome';

export default function StoryScreen({
  card, meters, flags, pastChoices, onChoose,
}: {
  card: StoryCard;
  meters: Meters;
  flags: StoryFlags;
  pastChoices: string[];
  voice?: boolean;
  onChoose: (c: Choice) => void;
}) {
  const spec = sceneFor(card.id);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StoryStage | null>(null);
  const [step, setStep] = useState<Step>('loading');
  const [lines, setLines] = useState<Line[]>([]);
  const [index, setIndex] = useState(0);
  const [source, setSource] = useState<'ai' | 'rules'>('rules');
  const [picked, setPicked] = useState<Choice | null>(null);
  const [sub, setSub] = useState<{ who: string; text: string } | null>(null);
  const token = useRef(0);

  // 3D stage
  useEffect(() => {
    let stage: StoryStage | null = null;
    let ro: ResizeObserver | null = null;
    let dead = false;
    import('@/lib/three/storyStage').then(({ StoryStage: S }) => {
      if (dead || !canvasRef.current) return;
      stage = new S(canvasRef.current, spec.env, spec.speaker, spec.extras, YOU);
      stageRef.current = stage;
      const fit = () => {
        const r = wrapRef.current!.getBoundingClientRect();
        stage!.resize(Math.max(1, r.width), Math.max(1, r.height));
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(wrapRef.current!);
    });
    return () => { dead = true; ro?.disconnect(); stage?.dispose(); stageRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id]);

  // The AI storyteller retells the situation, then the scene plays.
  useEffect(() => {
    let live = true;
    setStep('loading');
    setPicked(null);
    fetchStory({
      card: { id: card.id, place: card.place, speaker: card.speaker, title: card.title, situation: card.situation, a: card.a.label, b: card.b.label },
      meters, flags, pastChoices,
    }).then((r) => {
      if (!live) return;
      setSource(r?.source ?? 'rules');
      setLines(toLines(r?.situation ?? card.situation, spec.speaker.name));
      setIndex(0);
      setStep('talk');
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id]);

  // Play one line at a time: the camera cuts to whoever is talking.
  useEffect(() => {
    if (step !== 'talk') return;
    const line = lines[index];
    if (!line) { setStep('choose'); stageRef.current?.setTalking(null); setSub(null); return; }
    const my = ++token.current;
    stageRef.current?.setTalking(line.speaker ? 'speaker' : null);
    setSub({ who: line.who, text: line.text });
    // Move on when the voice finishes, but never faster than the subtitle can be read.
    const started = performance.now();
    const minRead = 1100 + line.text.length * 42;
    say(line.text, line.speaker ? spec.speaker.voice : NARRATOR, {
      onEnd: () => {
        const wait = Math.max(250, minRead - (performance.now() - started));
        window.setTimeout(() => { if (token.current === my) setIndex((i) => i + 1); }, wait);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, index, lines]);

  function skip() {
    startAudio();
    if (step === 'talk') { token.current++; setIndex((i) => i + 1); }
  }

  function choose(c: Choice) {
    startAudio();
    setPicked(c);
    setStep('reply');
    stageRef.current?.setTalking('you');
    setSub({ who: 'You', text: c.label });
    const my = ++token.current;
    const started = performance.now();
    say(c.label, YOU.voice, {
      onEnd: () => window.setTimeout(() => {
        if (token.current !== my) return;
        setStep('outcome');
        stageRef.current?.setTalking(null);
        setSub({ who: 'Narrator', text: c.outcome });
        say(c.outcome, NARRATOR);
      }, Math.max(200, 1400 - (performance.now() - started))),
    });
  }

  return (
    <div className="story3d" ref={wrapRef} onClick={step === 'talk' ? skip : undefined}>
      <canvas ref={canvasRef} className="stadium-canvas" />
      <div className="story-top">
        <span className="kicker">{card.place}</span>
        <span className={`badge ${source}`}>{source === 'ai' ? 'AI STORY' : 'STORY'}</span>
      </div>
      <h2 className="story-title">{card.title}</h2>

      <div className="story-bottom">
        {step === 'loading' && <div className="subtitle"><div className="shimmer" /><div className="shimmer" style={{ width: '70%' }} /></div>}
        {sub && step !== 'choose' && (
          <div className="subtitle">
            <b>{sub.who}</b>
            <p>{sub.text}</p>
            {step === 'talk' && <span className="tap">Tap to skip ›</span>}
          </div>
        )}
        {step === 'choose' && (
          <div className="choices">
            <p className="muted small">{card.speaker} is waiting for your answer.</p>
            <button className="choice" onClick={() => choose(card.a)}>{card.a.label}</button>
            <button className="choice" onClick={() => choose(card.b)}>{card.b.label}</button>
          </div>
        )}
        {step === 'outcome' && picked && (
          <>
            <EffectChips effect={picked.effect} />
            <button className="btn" onClick={() => onChoose(picked)}>Continue</button>
          </>
        )}
      </div>
    </div>
  );
}

function EffectChips({ effect }: { effect: Partial<Meters> }) {
  const names: Record<keyof Meters, string> = { chemistry: 'Dressing room', image: 'Public image', grudge: 'Rival grudge' };
  const items = (Object.keys(effect) as (keyof Meters)[]).filter((k) => effect[k]);
  if (!items.length) return null;
  return (
    <div className="meters">
      {items.map((k) => (
        <span key={k} className="meter">{names[k]} <b>{effect[k]! > 0 ? `+${effect[k]}` : effect[k]}</b></span>
      ))}
    </div>
  );
}
