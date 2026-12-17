'use client';

import { useState } from 'react';
import { useCareer } from '@/lib/career/store';
import { blockingEvents, currentFixture } from '@/lib/career/progression';
import { TEAMS, VENUES } from '@/lib/career/world';
import type { Screen } from './App';

// Play Cricket: a quick match where you bat and bowl every ball, or your next
// career fixture.

export default function PlayMenu({ onBack, go }: { onBack: () => void; go: (s: Screen) => void }) {
  const { career } = useCareer();
  const [opp, setOpp] = useState('eastern');
  const [venue, setVenue] = useState('pune');
  if (!career) return null;
  const fx = currentFixture(career);
  const blocked = blockingEvents(career).length > 0;
  const teams = Object.values(TEAMS).filter((t) => t.id !== career.teamId && !['surfers', 'sharks', 'crabs', 'gulls'].includes(t.id) && (t.level === 'domestic' || career.stage >= (t.level === 'franchise' ? 2 : 4)));
  const venues = VENUES.filter((v) => career.unlockedVenues.includes(v.id));

  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Home</button>
      <div className="sub">
        <div className="sub-head"><div><h3>Play Cricket</h3><h1>Pick a match</h1></div></div>
        <div className="grid2">
          <div className="cc-panel cc-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3>Quick match</h3>
            <p className="dim small">You bat every ball and set every delivery when bowling. Real T20 rules, {career.settings.overs} overs a side. Doesn&apos;t count for your career.</p>
            <div className="field"><label>Opponent</label>
              <div className="seg">{teams.map((t) => <button key={t.id} className={opp === t.id ? 'on' : ''} onClick={() => setOpp(t.id)}>{t.nation}</button>)}</div>
            </div>
            <div className="field"><label>Ground</label>
              <div className="seg">{venues.map((v) => <button key={v.id} className={venue === v.id ? 'on' : ''} onClick={() => setVenue(v.id)}>{v.city}</button>)}</div>
            </div>
            <button className="cc-btn big" onClick={() => go({ name: 'match', spec: { kind: 'quick', opponentId: opp, venueId: venue, fixtureId: `q-${Date.now().toString(36)}`, competition: 'Quick match', label: 'Quick match' } })}>Play quick match</button>
          </div>
          <div className="cc-panel cc-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3>Career</h3>
            {fx ? (
              <>
                <h2>{fx.label} v {TEAMS[fx.opponentId].nation}</h2>
                <p className="dim small">{fx.competition}. You bat when it is your turn and bowl your own overs; your teammates play the rest.</p>
                {blocked ? (
                  <button className="cc-btn ghost" onClick={() => go({ name: 'event', eventId: blockingEvents(career)[0].eventId! })}>Story first: {blockingEvents(career)[0].title}</button>
                ) : (
                  <button className="cc-btn big" onClick={() => go({ name: 'match', spec: { kind: 'career', opponentId: fx.opponentId, venueId: fx.venueId, fixtureId: fx.id, competition: fx.competition, label: fx.label, final: fx.final } })}>Play career match</button>
                )}
              </>
            ) : <div className="cc-empty">No career match scheduled. Check your feed on the home screen.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
