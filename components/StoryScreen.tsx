'use client';

import { useEffect, useState } from 'react';
import type { Choice, Meters, StoryCard, StoryFlags } from '@/lib/data/story';
import { fetchStory } from '@/lib/client/api';
import { speak } from '@/lib/client/device';

// One Crossroads card: the AI retells the situation in the characters' voices,
// then the player picks one of two options. Effects are fixed by the story rules.

export default function StoryScreen({
  card, meters, flags, pastChoices, voice, onChoose,
}: {
  card: StoryCard;
  meters: Meters;
  flags: StoryFlags;
  pastChoices: string[];
  voice: boolean;
  onChoose: (c: Choice) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [source, setSource] = useState<'ai' | 'rules'>('rules');
  const [picked, setPicked] = useState<Choice | null>(null);

  useEffect(() => {
    let live = true;
    setText(null);
    setPicked(null);
    fetchStory({
      card: { id: card.id, place: card.place, speaker: card.speaker, title: card.title, situation: card.situation, a: card.a.label, b: card.b.label },
      meters, flags, pastChoices,
    }).then((r) => {
      if (!live) return;
      setText(r?.situation ?? card.situation);
      setSource(r?.source ?? 'rules');
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id]);

  function choose(c: Choice) {
    setPicked(c);
    speak(c.outcome, 'en-IN', voice);
  }

  return (
    <div className="screen story">
      <div className="place">
        <span className="kicker">{card.place}</span>
        <span className={`badge ${source}`}>{source === 'ai' ? 'AI STORY' : 'STORY'}</span>
      </div>
      <h2>{card.title}</h2>
      <p className="speaker">{card.speaker}</p>
      <div className="card situation">
        {text === null ? (<><div className="shimmer" /><div className="shimmer" /><div className="shimmer" style={{ width: '60%' }} /></>) : <p>{text}</p>}
      </div>
      {!picked ? (
        <>
          <button className="choice" disabled={text === null} onClick={() => choose(card.a)}>{card.a.label}</button>
          <button className="choice" disabled={text === null} onClick={() => choose(card.b)}>{card.b.label}</button>
        </>
      ) : (
        <>
          <div className="card"><p>{picked.outcome}</p></div>
          <EffectChips effect={picked.effect} />
          <button className="btn" onClick={() => onChoose(picked)}>Continue</button>
        </>
      )}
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
