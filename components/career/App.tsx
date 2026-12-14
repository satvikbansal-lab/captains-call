'use client';

import { useEffect, useState } from 'react';
import { CareerProvider, useCareer } from '@/lib/career/store';
import { currentFixture } from '@/lib/career/progression';
import type { MatchSpec } from '@/lib/career/matchSetup';
import type { MatchRecord } from '@/lib/career/types';
import { setSound } from '@/lib/client/audio';
import MenuBackground from './MenuBackground';
import Home from './Home';
import CreatePlayer from './CreatePlayer';
import Profile from './Profile';
import NewsScreen from './News';
import WorldTour from './WorldTour';
import PlayMenu from './PlayMenu';
import EventScene from './EventScene';
import DressingRoom from './DressingRoom';
import MatchPlay from './MatchPlay';
import PostMatch from './PostMatch';

export type Screen =
  | { name: 'home' }
  | { name: 'profile'; tab?: 'profile' | 'career' }
  | { name: 'news' }
  | { name: 'tour' }
  | { name: 'play' }
  | { name: 'dressing' }
  | { name: 'event'; eventId: string }
  | { name: 'match'; spec: MatchSpec; resume?: boolean }
  | { name: 'post'; record: MatchRecord; spec: MatchSpec; before: { reputation: number; confidence: number; money: number } };

export default function App() {
  return (
    <CareerProvider>
      <Router />
    </CareerProvider>
  );
}

function Router() {
  const { career, loaded, savedMatch } = useCareer();
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [resumed, setResumed] = useState(false);

  // A match in progress survives a refresh: go straight back into it.
  useEffect(() => {
    if (!loaded || resumed) return;
    setResumed(true);
    if (career && savedMatch) {
      const st = savedMatch.session.setup;
      const fx = currentFixture(career);
      setScreen({
        name: 'match', resume: true,
        spec: { kind: savedMatch.kind, opponentId: st.them.team.id, venueId: st.venueId, fixtureId: st.fixtureId, competition: st.competition, label: st.label, final: fx?.final && fx.id === st.fixtureId },
      });
    }
  }, [loaded, resumed, career, savedMatch]);

  useEffect(() => {
    if (career) setSound(career.settings.sound);
  }, [career?.settings.sound, career]);

  if (!loaded) {
    return (
      <div className="cc">
        <div className="cc-center"><div><div className="cc-spinner" /><p className="dim">Loading your career…</p></div></div>
      </div>
    );
  }

  const go = (s: Screen) => {
    setScreen(s);
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  };
  const home = () => go({ name: 'home' });

  if (!career) {
    return (
      <div className="cc">
        <MenuBackground time="dusk" dim />
        <div className="cc-layer"><CreatePlayer onDone={() => go({ name: 'event', eventId: 'first-day' })} /></div>
      </div>
    );
  }

  // Full-screen scenes with their own 3D canvas.
  if (screen.name === 'match') return <div className="cc"><MatchPlay key={screen.spec.fixtureId + (screen.resume ? 'r' : '')} spec={screen.spec} resume={screen.resume} onExit={home} onFinished={(record, before) => go({ name: 'post', record, spec: screen.spec, before })} /></div>;
  if (screen.name === 'event') return <div className="cc"><EventScene key={screen.eventId} eventId={screen.eventId} onDone={home} /></div>;
  if (screen.name === 'dressing') return <div className="cc"><DressingRoom onBack={home} onEvent={(eventId) => go({ name: 'event', eventId })} /></div>;

  const dim = screen.name !== 'home';
  return (
    <div className="cc">
      <MenuBackground time={screen.name === 'home' ? 'night' : 'dusk'} dim={dim} />
      <div className="cc-layer">
        {screen.name === 'home' && <Home go={go} />}
        {screen.name === 'profile' && <Profile onBack={home} tab={screen.tab ?? 'profile'} />}
        {screen.name === 'news' && <NewsScreen onBack={home} />}
        {screen.name === 'tour' && <WorldTour onBack={home} onPlay={(spec) => go({ name: 'match', spec })} />}
        {screen.name === 'play' && <PlayMenu onBack={home} go={go} />}
        {screen.name === 'post' && <PostMatch record={screen.record} spec={screen.spec} before={screen.before} onContinue={home} onEvent={(eventId) => go({ name: 'event', eventId })} />}
      </div>
    </div>
  );
}
