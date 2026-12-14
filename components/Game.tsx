'use client';

import { useEffect, useMemo, useState } from 'react';
import MatchScreen, { type MatchSummary } from './MatchScreen';
import StoryScreen from './StoryScreen';
import { loadBest, saveBest } from '@/lib/client/device';
import { setSound, startAudio } from '@/lib/client/audio';
import {
  applyChoice, cardsFor, ending, nextVisibleCard, START_METERS, STORY, type Choice, type Ending, type Meters, type StoryCard, type StoryFlags,
} from '@/lib/data/story';
import { INDIA_BATTERS, RIVALS, SCENARIOS, type Scenario } from '@/lib/data/teams';
import type { MatchConfig } from '@/lib/engine/match';
import type { Batter } from '@/lib/engine/types';

// The campaign: welcome → (story cards → match → story cards) × 3 levels → ending.

type Screen =
  | { kind: 'welcome' }
  | { kind: 'story'; cards: StoryCard[]; index: number; then: Screen }
  | { kind: 'match'; level: 1 | 2 | 3; attempt: number }
  | { kind: 'result'; level: 1 | 2 | 3; summary: MatchSummary }
  | { kind: 'ending'; ending: Ending };

const START_FLAGS: StoryFlags = { battingOrder: 'legend-first' };

function battingOrder(flags: StoryFlags, level: number): Batter[] {
  const by = (id: string) => INDIA_BATTERS.find((b) => b.id === id)!;
  const friend = flags.droppedFriend && level >= 2 ? 'nikhil' : 'tanmay';
  const queue = flags.battingOrder === 'friend-first' ? [friend, 'raghav'] : ['raghav', friend];
  if (!(flags.playedInjured && level === 3)) queue.push('ishaan');
  return [by('you'), by('kabir'), ...queue.map(by)];
}

function matchConfig(sc: Scenario, flags: StoryFlags, meters: Meters): MatchConfig {
  const injuryRuns = sc.level === 3 ? (flags.playedInjured ? 5 : flags.playedInjured === false ? 2 : 0) : 0;
  return {
    seed: (Date.now() ^ (sc.level * 7919)) >>> 0,
    target: sc.target + injuryRuns,
    ballsLeft: sc.overs * 6,
    wicketsInHand: sc.wicketsInHand,
    startOver: 21 - sc.overs,
    bowlers: RIVALS[sc.rivalId].bowlers,
    batters: battingOrder(flags, sc.level),
    reviews: 1 + (meters.chemistry >= 2 ? 1 : 0),
  };
}

export default function Game() {
  const [screen, setScreen] = useState<Screen>({ kind: 'welcome' });
  const [meters, setMeters] = useState<Meters>(START_METERS);
  const [flags, setFlags] = useState<StoryFlags>(START_FLAGS);
  const [choices, setChoices] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [voice, setVoice] = useState(true);

  useEffect(() => setBest(loadBest()), []);

  function startCampaign() {
    startAudio();
    setMeters(START_METERS);
    setFlags(START_FLAGS);
    setChoices([]);
    setScore(0);
    goToLevel(1, START_FLAGS);
  }

  function goToLevel(level: 1 | 2 | 3, f: StoryFlags) {
    showCards(STORY.filter((c) => c.level === level && c.when === 'pre'), f, { kind: 'match', level, attempt: Date.now() });
  }

  function showCards(cards: StoryCard[], f: StoryFlags, then: Screen, from = 0) {
    const i = nextVisibleCard(cards, from, f);
    setScreen(i >= 0 ? { kind: 'story', cards, index: i, then } : then);
  }

  function choose(card: StoryCard, c: Choice) {
    setMeters((m) => applyChoice(m, c));
    if (c.flags) setFlags((f) => ({ ...f, ...c.flags }));
    setChoices((x) => [...x, `${card.title}: ${c.label}`]);
  }

  function onStoryChoice(s: Extract<Screen, { kind: 'story' }>, c: Choice) {
    const card = s.cards[s.index];
    choose(card, c);
    showCards(s.cards, { ...flags, ...(c.flags ?? {}) }, s.then, s.index + 1);
  }

  function onMatchFinish(level: 1 | 2 | 3, summary: MatchSummary) {
    setScore((x) => x + summary.points);
    const result: Screen = { kind: 'result', level, summary };
    showCards(summary.status === 'won' ? STORY.filter((c) => c.level === level && c.when === 'post') : [], flags, result);
  }

  function afterResult(level: 1 | 2 | 3, summary: MatchSummary) {
    const total = score;
    if (summary.status === 'won' && level < 3) return goToLevel((level + 1) as 2 | 3, flags);
    if (summary.status === 'lost' && level === 1) return setScreen({ kind: 'match', level: 1, attempt: Date.now() });
    saveBest(total);
    setBest(Math.max(best, total));
    setScreen({ kind: 'ending', ending: ending(summary.status === 'won', level === 3, meters, flags) });
  }

  const header = (
    <div className="topbar">
      <div className="brand">Captain&apos;s <span>Call</span></div>
      <div className="row" style={{ flex: 'none', gap: 6 }}>
        <span className="meter">Score <b>{score}</b></span>
        <button className="icon-btn" onClick={() => setVoice((v) => { setSound(!v); return !v; })} aria-label="Toggle sound and voices">{voice ? '🔊' : '🔇'}</button>
      </div>
    </div>
  );

  return (
    <main className={`app ${screen.kind === 'match' ? 'wide' : ''}`}>
      {header}
      {screen.kind === 'welcome' && <Welcome best={best} onStart={startCampaign} />}
      {screen.kind === 'story' && (
        <StoryScreen
          key={screen.cards[screen.index].id}
          card={screen.cards[screen.index]}
          meters={meters}
          flags={flags}
          pastChoices={choices}
          voice={voice}
          onChoose={(c) => onStoryChoice(screen, c)}
        />
      )}
      {screen.kind === 'match' && (
        <MatchFor
          key={screen.attempt}
          level={screen.level}
          meters={meters}
          flags={flags}
          choices={choices}
          voice={voice}
          onMidChoice={choose}
          onFinish={(s) => onMatchFinish(screen.level, s)}
        />
      )}
      {screen.kind === 'result' && (
        <Result level={screen.level} summary={screen.summary} meters={meters} onNext={() => afterResult(screen.level, screen.summary)} />
      )}
      {screen.kind === 'ending' && (
        <EndingScreen ending={screen.ending} score={score} best={Math.max(best, score)} meters={meters} choices={choices} onRestart={startCampaign} />
      )}
    </main>
  );
}

function MatchFor(p: {
  level: 1 | 2 | 3; meters: Meters; flags: StoryFlags; choices: string[]; voice: boolean;
  onMidChoice: (card: StoryCard, c: Choice) => void; onFinish: (s: MatchSummary) => void;
}) {
  const sc = SCENARIOS[p.level - 1];
  // Fix the match setup once per attempt, so later story choices don't change it mid-game.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const config = useMemo(() => matchConfig(sc, p.flags, p.meters), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const midCards = useMemo(() => cardsFor(p.level, 'mid', p.flags), []);
  return (
    <MatchScreen
      config={config}
      rival={RIVALS[sc.rivalId]}
      level={p.level}
      stage={sc.stage}
      meters={p.meters}
      flags={p.flags}
      pastChoices={p.choices}
      midCards={midCards}
      momentumAvailable={p.meters.image >= 2}
      voice={p.voice}
      onMidChoice={p.onMidChoice}
      onFinish={p.onFinish}
    />
  );
}

function Welcome({ best, onStart }: { best: number; onStart: () => void }) {
  return (
    <div className="screen">
      <div style={{ paddingTop: 8 }}>
        <p className="kicker">World Cup · Story Mode</p>
        <h1>Captain&apos;s Call</h1>
        <p className="muted" style={{ marginTop: 8 }}>You captain India through a T20 World Cup. On the field it&apos;s pure skill under the real ICC rules. Off it, every choice you make, the dressing room remembers.</p>
      </div>
      <div className="card">
        <h3>How to bat</h3>
        <ul className="small">
          <li><b>Watch the ball</b> come down the pitch. When it reaches the yellow zone, <b>swipe</b> the way you want to hit it.</li>
          <li><b>Short swipe</b> keeps it on the ground. <b>Long swipe</b> hits it in the air. <b>Tap</b> pushes it straight. <b>Don&apos;t swipe</b> to leave it.</li>
          <li>Timing is everything: faster bowlers give you less time, and a slower ball arrives later than it looks.</li>
          <li>Hit into the gaps. The fielders you see are where the AI coach has put them.</li>
        </ul>
      </div>
      <div className="card">
        <h3>The rules</h3>
        <ul className="small">
          <li><b>3 levels:</b> group stage v South Africa, semi-final v England, final v Australia. Each rival coach is smarter than the last.</li>
          <li><b>Lives:</b> 3 wickets in hand. <b>Win</b> by reaching the target; <b>lose</b> if you run out of balls or wickets. A tie goes to a Super Over.</li>
          <li><b>Real T20 rules:</b> wides, no-balls and free hits, one bouncer per over, fielding restrictions, DRS for LBWs, a 60-second stop clock.</li>
          <li><b>Score:</b> runs, plus bonuses for balls to spare, wickets in hand and perfectly timed shots. Lose the group match and you replay it; lose a knockout and you&apos;re out.</li>
          <li><b>Off the field:</b> two-option choices change your dressing room, your public image and how much the rivals want to beat you. They unlock power-ups (an extra DRS review, Crowd Momentum) and decide your ending.</li>
        </ul>
      </div>
      <p className="muted small">All players, coaches and journalists are fictional. There is no betting in this game.</p>
      {best > 0 && <p className="small">Your best tournament score: <b>{best}</b></p>}
      <button className="btn" onClick={onStart}>Start the World Cup</button>
    </div>
  );
}

function Result({ level, summary, meters, onNext }: { level: number; summary: MatchSummary; meters: Meters; onNext: () => void }) {
  const sc = SCENARIOS[level - 1];
  const rival = RIVALS[sc.rivalId];
  const won = summary.status === 'won';
  const label = won ? (level < 3 ? `On to the ${SCENARIOS[level].stage.toLowerCase()}` : 'See your ending') : level === 1 ? 'Replay the match' : 'See your ending';
  return (
    <div className="screen">
      <div className="result-hero">
        <p className="kicker">{sc.stage} v {rival.nation}</p>
        <div className={`big ${won ? 'won' : 'lost'}`}>{won ? 'You won' : 'You lost'}</div>
        <p className="muted">{summary.superOver ? 'Decided in a Super Over. ' : ''}{summary.runs} runs chasing {summary.target}.</p>
      </div>
      <div className="stat-grid">
        <div className="stat"><b>{summary.points}</b><span>Points</span></div>
        <div className="stat"><b>{summary.perfects}</b><span>Perfect shots</span></div>
        <div className="stat"><b>{won ? summary.ballsLeft : 0}</b><span>Balls to spare</span></div>
      </div>
      <div className="meters">
        <span className="meter">Dressing room <b>{meters.chemistry}</b></span>
        <span className="meter">Public image <b>{meters.image}</b></span>
        <span className="meter">Rival grudge <b>{meters.grudge}</b></span>
      </div>
      <button className="btn" onClick={onNext}>{label}</button>
    </div>
  );
}

function EndingScreen({ ending: e, score, best, meters, choices, onRestart }: { ending: Ending; score: number; best: number; meters: Meters; choices: string[]; onRestart: () => void }) {
  return (
    <div className="screen">
      <div className="result-hero">
        <p className="kicker">Your ending</p>
        <div className={`big ${e.id === 'united' ? 'won' : e.id === 'revenge' || e.id === 'knocked-out' ? 'lost' : ''}`} style={{ fontSize: 32 }}>{e.title}</div>
      </div>
      <div className="card"><p>{e.text}</p></div>
      <div className="stat-grid">
        <div className="stat"><b>{score}</b><span>Score</span></div>
        <div className="stat"><b>{best}</b><span>Best</span></div>
        <div className="stat"><b>{meters.chemistry >= 0 ? '+' : ''}{meters.chemistry}</b><span>Dressing room</span></div>
      </div>
      {choices.length > 0 && (
        <div className="card">
          <h3>Your choices</h3>
          <ul className="small">{choices.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      <button className="btn" onClick={onRestart}>Play again for a different ending</button>
    </div>
  );
}
