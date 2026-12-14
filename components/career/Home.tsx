'use client';

import { useCareer } from '@/lib/career/store';
import { blockingEvents, careerLevel, currentFixture } from '@/lib/career/progression';
import { CHARACTERS } from '@/lib/career/characters';
import { teamById, venueById } from '@/lib/career/world';
import type { Activity } from '@/lib/career/types';
import type { Screen } from './App';

// The career hub: the stadium turning behind, your next match, where to go, and
// everything that has happened to you lately.

export default function Home({ go }: { go: (s: Screen) => void }) {
  const { career, dispatch, savedMatch } = useCareer();
  if (!career) return null;
  const s = career;
  const fx = currentFixture(s);
  const block = blockingEvents(s);
  const team = teamById(s.teamId);
  const opp = fx ? teamById(fx.opponentId) : null;
  const venue = fx ? venueById(fx.venueId) : null;
  const initials = s.player.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const unreadNews = s.news.length;

  const openActivity = (a: Activity) => {
    if (a.kind === 'event' && a.eventId && !a.done) go({ name: 'event', eventId: a.eventId });
    else if (a.kind === 'match') go({ name: 'news' });
    else if (!a.done) dispatch({ type: 'read', id: a.id });
  };

  if (s.ended) {
    return (
      <div className="create">
        <h3>Career over</h3>
        <h1>{s.ended.title}</h1>
        <p style={{ fontSize: 18 }}>{s.ended.text}</p>
        <div className="cc-panel cc-pad"><p className="dim small">{s.stats.matches} matches · {s.stats.runs} runs · {s.stats.wickets} wickets · {s.decisions.length} decisions</p></div>
        <button className="cc-btn big" onClick={() => { if (window.confirm('Start a new career? This one will be deleted.')) dispatch({ type: 'reset' }); }}>Start a new career</button>
      </div>
    );
  }

  return (
    <div className="home">
      <header className="home-top">
        <div className="brandmark">Captain&apos;s <span>Call</span></div>
        <div className="home-stats">
          <span className="chip">Reputation<b>{s.reputation}</b></span>
          <span className="chip">Form<b>{s.confidence}</b></span>
          <span className="chip">Fitness<b>{100 - s.fatigue}</b></span>
          <span className="chip">Earnings<b>₹{s.money}L</b></span>
          <span className="chip">Day<b>{s.day}</b></span>
        </div>
      </header>

      <nav className="home-nav" aria-label="Main menu">
        {savedMatch ? (
          <button className="nav-item primary" onClick={() => {
            const st = savedMatch.session.setup;
            go({ name: 'match', resume: true, spec: { kind: savedMatch.kind, opponentId: st.them.team.id, venueId: st.venueId, fixtureId: st.fixtureId, competition: st.competition, label: st.label } });
          }}>
            <span>Resume match<br /><small>{savedMatch.session.setup.label} v {savedMatch.session.setup.them.team.nation}</small></span><span className="nav-dot" />
          </button>
        ) : block.length ? (
          <button className="nav-item primary dup" onClick={() => go({ name: 'event', eventId: block[0].eventId! })}>
            <span>Continue story<br /><small>{block[0].title}</small></span><span className="nav-dot" />
          </button>
        ) : fx ? (
          <button className="nav-item primary dup" onClick={() => go({ name: 'match', spec: { kind: 'career', opponentId: fx.opponentId, venueId: fx.venueId, fixtureId: fx.id, competition: fx.competition, label: fx.label, final: fx.final } })}>
            <span>Play next match<br /><small>{fx.label} v {opp?.nation}</small></span>
          </button>
        ) : (
          <button className="nav-item primary" onClick={() => go({ name: 'tour' })}><span>World Tour<br /><small>Play any ground you have unlocked</small></span></button>
        )}
        <button className="nav-item" onClick={() => go({ name: 'profile', tab: 'career' })}><span>My Career<br /><small>{careerLevel(s)}</small></span></button>
        <button className="nav-item" onClick={() => go({ name: 'play' })}><span>Play Cricket<br /><small>Quick match, you control everything</small></span></button>
        <button className="nav-item" onClick={() => go({ name: 'tour' })}><span>World Tour<br /><small>{s.unlockedVenues.length} of 9 grounds</small></span></button>
        <button className="nav-item" onClick={() => go({ name: 'dressing' })}><span>Dressing Room<br /><small>Talk to your teammates</small></span></button>
        <button className="nav-item" onClick={() => go({ name: 'news' })}><span>News &amp; Media<br /><small>{unreadNews ? `${unreadNews} stories` : 'No stories yet'}</small></span></button>
        <button className="nav-item" onClick={() => go({ name: 'profile', tab: 'profile' })}><span>My Profile<br /><small>Stats, skills, settings</small></span></button>
      </nav>

      <section className="home-hero">
        <div className="player-card">
          <div className="avatar" style={{ background: `linear-gradient(135deg, ${team.colours.primary}, #0b0e10)` }}>{initials}</div>
          <div>
            <div className="cond" style={{ fontSize: 22, fontWeight: 900 }}>{s.player.name}</div>
            <div className="dim small">{s.player.role} · {team.nation} · {careerLevel(s)}</div>
          </div>
        </div>
        {block.length > 0 ? (
          <div className="cc-panel cc-pad alert">
            <h3>Before your next match</h3>
            <h2 style={{ marginTop: 6 }}>{block[0].title}</h2>
            <p className="dim" style={{ marginTop: 4 }}>{block[0].detail}</p>
            <div style={{ marginTop: 12 }}><button className="cc-btn" onClick={() => go({ name: 'event', eventId: block[0].eventId! })}>Go</button></div>
          </div>
        ) : fx && opp && venue ? (
          <>
            <div className="hero-kicker"><span className="cc-tag gold">{fx.final ? 'Final' : 'Next match'}</span><span className="cc-tag">{fx.competition}</span>{Number(s.flags.suspended ?? 0) > 0 && <span className="cc-tag red">Suspended: {String(s.flags.suspended)} match{Number(s.flags.suspended) > 1 ? 'es' : ''}</span>}</div>
            <h1>{team.short} <span className="dim">v</span> {opp.short}</h1>
            <div className="hero-meta">
              <span><b>{venue.name}</b>, {venue.city}</span>
              <span><b>{s.settings.overs}</b> overs a side</span>
              <span>Difficulty <b>{s.settings.difficulty}</b></span>
            </div>
            <p className="dim">{venue.feel}</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="cc-btn big" onClick={() => go({ name: 'match', spec: { kind: 'career', opponentId: fx.opponentId, venueId: fx.venueId, fixtureId: fx.id, competition: fx.competition, label: fx.label, final: fx.final } })}>Play</button>
              {s.fatigue >= 30 && <button className="cc-btn ghost" onClick={() => dispatch({ type: 'rest' })}>Rest day</button>}
            </div>
          </>
        ) : (
          <div className="cc-panel cc-pad"><h3>Season complete</h3><p style={{ marginTop: 6 }}>Check the feed for what happens next, or play any ground on the World Tour.</p></div>
        )}
      </section>

      <aside className="home-feed cc-panel" aria-label="Activity">
        <div className="cc-pad" style={{ paddingBottom: 8 }}><h3>Live feed</h3></div>
        <div className="feed-list">
          {s.activity.length === 0 && <div className="cc-empty" style={{ margin: 12 }}>Nothing yet. Your story starts with your first day.</div>}
          {s.activity.map((a) => (
            <button key={a.id} className={`feed-item ${a.kind} ${a.required && !a.done ? 'required' : ''} ${a.done ? 'done' : ''}`} onClick={() => openActivity(a)}>
              <span className="ic" />
              <span>
                <b>{a.title}</b>
                <p>{a.from ? `${CHARACTERS[a.from].name}: ` : ''}{a.detail}</p>
                <p style={{ marginTop: 2 }}>Day {a.day}{a.kind === 'event' && !a.done ? ' · tap to respond' : ''}</p>
              </span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}
