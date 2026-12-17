'use client';

import { useEffect, useMemo, useState } from 'react';
import { CareerProvider, useCareer } from '@/lib/career/store';
import { current, type Session } from '@/lib/career/session';
import { TEAMS, teamById, venueById } from '@/lib/career/world';
import type { MatchSpec } from '@/lib/career/matchSetup';
import type { MatchRecord, Difficulty } from '@/lib/career/types';
import { setSound, startAudio } from '@/lib/client/audio';
import MenuBackground from '@/components/career/MenuBackground';
import MatchPlay from '@/components/career/MatchPlay';

// Captain's Call: Beach Edition. Quick beach cricket by the sea: pick your side,
// toss, 5 or 10 overs. Play against an AI captain (Claude) that plans every ball
// it bowls at you, or against a friend on the same phone.

const BEACH_TEAMS = ['surfers', 'sharks', 'crabs', 'gulls'];
const BEACHES = ['sunset-cove', 'palm-bay', 'coral-point'];
const NAMES_KEY = 'captains-call-beach-teams-v1';

type Screen =
  | { name: 'menu' }
  | { name: 'setup'; versus: boolean }
  | { name: 'teams' }
  | { name: 'howto' }
  | { name: 'settings' }
  | { name: 'match'; spec: MatchSpec; resume?: boolean }
  | { name: 'result'; spec: MatchSpec; record: MatchRecord; session: Session };

/** Team names the player edited, applied on top of the defaults. */
function applyNames() {
  try {
    const raw = window.localStorage.getItem(NAMES_KEY);
    if (!raw) return;
    const names = JSON.parse(raw) as Record<string, { nation: string; short: string }>;
    for (const [id, n] of Object.entries(names)) if (TEAMS[id] && n.nation) Object.assign(TEAMS[id], { nation: n.nation.slice(0, 22), short: n.short.slice(0, 3).toUpperCase() });
  } catch { /* ignore */ }
}

export default function BeachApp() {
  return (
    <CareerProvider storageKey="captains-call-beach-career-v1">
      <Router />
    </CareerProvider>
  );
}

function Router() {
  const { career, loaded, dispatch, savedMatch } = useCareer();
  const [screen, setScreen] = useState<Screen>({ name: 'menu' });
  const [resumed, setResumed] = useState(false);
  const [, force] = useState(0);

  useEffect(() => { applyNames(); force((n) => n + 1); }, []);
  // A hidden profile holds settings (difficulty, sound, help) and the first-time tips.
  useEffect(() => {
    if (loaded && !career) dispatch({ type: 'new', player: { name: 'Player 1', role: 'All-rounder', bowlStyle: 'pace', difficulty: 'easy' } });
  }, [loaded, career, dispatch]);
  useEffect(() => { if (career) setSound(career.settings.sound); }, [career]);
  // Refresh in the middle of a match: carry on from the same ball.
  useEffect(() => {
    if (!loaded || resumed || !career) return;
    setResumed(true);
    if (savedMatch?.spec) setScreen({ name: 'match', spec: savedMatch.spec, resume: true });
  }, [loaded, resumed, career, savedMatch]);

  if (!loaded || !career) {
    return <div className="cc beach"><div className="cc-center"><div><div className="cc-spinner" /><p className="dim">Loading the beach…</p></div></div></div>;
  }

  const go = (s: Screen) => { setScreen(s); window.scrollTo(0, 0); };
  const menu = () => go({ name: 'menu' });

  if (screen.name === 'match') {
    return (
      <div className="cc beach">
        <MatchPlay key={screen.spec.fixtureId} theme="beach" spec={screen.spec} resume={screen.resume} onExit={menu}
          onFinished={(record, _b, session) => go({ name: 'result', spec: screen.spec, record, session })} />
      </div>
    );
  }

  return (
    <div className="cc beach">
      <MenuBackground theme="beach" time="day" dim={screen.name !== 'menu'} />
      <div className="cc-layer">
        {screen.name === 'menu' && <Menu go={go} resume={savedMatch?.spec ? () => go({ name: 'match', spec: savedMatch.spec!, resume: true }) : undefined} />}
        {screen.name === 'setup' && <Setup versus={screen.versus} onBack={menu} onPlay={(spec) => go({ name: 'match', spec })} />}
        {screen.name === 'teams' && <Teams onBack={menu} onSaved={() => force((n) => n + 1)} />}
        {screen.name === 'howto' && <HowTo onBack={menu} />}
        {screen.name === 'settings' && <Settings onBack={menu} />}
        {screen.name === 'result' && <Result spec={screen.spec} record={screen.record} session={screen.session} onMenu={menu} onAgain={() => go({ name: 'match', spec: { ...screen.spec, fixtureId: `b-${Date.now().toString(36)}` } })} />}
      </div>
    </div>
  );
}

function Menu({ go, resume }: { go: (s: Screen) => void; resume?: () => void }) {
  return (
    <div className="beach-menu">
      <div className="beach-logo">
        <span className="small-cap">Captain&apos;s Call</span>
        <h1>Beach<br />Edition</h1>
        <p>Sun, sand and sixes. Beat the AI captain or a friend.</p>
      </div>
      <nav className="beach-nav">
        {resume && <button className="beach-btn hot" onClick={resume}>Resume match</button>}
        <button className="beach-btn primary" onClick={() => { startAudio(); go({ name: 'setup', versus: false }); }}>Play vs AI<small>Claude captains the other team</small></button>
        <button className="beach-btn" onClick={() => { startAudio(); go({ name: 'setup', versus: true }); }}>2 Players<small>Bat and bowl against a friend</small></button>
        <button className="beach-btn" onClick={() => go({ name: 'howto' })}>How to play</button>
        <button className="beach-btn" onClick={() => go({ name: 'teams' })}>Teams</button>
        <button className="beach-btn" onClick={() => go({ name: 'settings' })}>Settings</button>
      </nav>
      <p className="beach-foot">All teams and players are made up.</p>
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="seg">{options.map((o) => <button key={String(o.v)} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)} aria-pressed={value === o.v}>{o.label}</button>)}</div>
    </div>
  );
}

function TeamPicker({ value, onChange, exclude, label }: { value: string; onChange: (id: string) => void; exclude?: string; label: string }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="team-grid">
        {BEACH_TEAMS.map((id) => {
          const t = TEAMS[id];
          return (
            <button key={id} className={`team-card ${value === id ? 'on' : ''}`} disabled={id === exclude} onClick={() => onChange(id)} style={{ ['--tc' as string]: t.colours.primary, ['--tc2' as string]: t.colours.secondary }}>
              <span className="crest">{t.short}</span>
              <b>{t.nation}</b>
              <small>Captain: {t.coach.name}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Setup({ versus, onBack, onPlay }: { versus: boolean; onBack: () => void; onPlay: (spec: MatchSpec) => void }) {
  const { career, dispatch } = useCareer();
  const [mine, setMine] = useState('surfers');
  const [opp, setOpp] = useState('sharks');
  const [beach, setBeach] = useState('sunset-cove');
  if (!career) return null;
  const s = career.settings;
  const set = (x: Partial<typeof s>) => dispatch({ type: 'settings', settings: x });
  const oppTeam = TEAMS[opp];
  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Menu</button>
      <div className="sub">
        <div><h3>{versus ? '2 Players' : 'Play vs AI'}</h3><h1>Match setup</h1></div>
        <TeamPicker label={versus ? 'Player 1 team' : 'Your team'} value={mine} onChange={(id) => { setMine(id); if (id === opp) setOpp(BEACH_TEAMS.find((x) => x !== id)!); }} />
        <TeamPicker label={versus ? 'Player 2 team' : 'Opponent (AI captain)'} value={opp} exclude={mine} onChange={setOpp} />
        {!versus && (
          <div className="cc-panel cc-pad">
            <h3>Your opponent</h3>
            <p style={{ marginTop: 6 }}><b>{oppTeam.coach.name}</b>, &quot;{oppTeam.coach.nickname}&quot;: {oppTeam.coach.tactics}</p>
            <p className="dim small" style={{ marginTop: 4 }}>Before every ball you face, the AI captain looks at how you have been batting and picks the bowler, the delivery and the field. Its plan shows on screen.</p>
          </div>
        )}
        <div className="field">
          <label>Beach</label>
          <div className="seg">{BEACHES.map((b) => <button key={b} className={beach === b ? 'on' : ''} onClick={() => setBeach(b)}>{venueById(b).name}</button>)}</div>
          <p className="dim small">{venueById(beach).feel}</p>
        </div>
        <Seg label="Overs" value={s.overs === 10 ? 10 : 5} options={[{ v: 5, label: '5 overs' }, { v: 10, label: '10 overs' }]} onChange={(v) => set({ overs: v })} />
        <Seg label="Difficulty" value={s.difficulty} options={(['easy', 'normal', 'pro'] as Difficulty[]).map((d) => ({ v: d, label: d }))} onChange={(v) => set({ difficulty: v })} />
        <button className="beach-btn primary" onClick={() => {
          if (s.overs !== 5 && s.overs !== 10) set({ overs: 5 });
          onPlay({ kind: versus ? 'versus' : 'quick', beach: { ourTeam: mine }, opponentId: opp, venueId: beach, fixtureId: `b-${Date.now().toString(36)}`, competition: versus ? '2 Players' : 'Beach match', label: `${TEAMS[mine].nation} v ${TEAMS[opp].nation}` });
        }}>Start match</button>
      </div>
    </>
  );
}

function Teams({ onBack, onSaved }: { onBack: () => void; onSaved: () => void }) {
  const [names, setNames] = useState(() => Object.fromEntries(BEACH_TEAMS.map((id) => [id, { nation: TEAMS[id].nation, short: TEAMS[id].short }])));
  const [saved, setSaved] = useState(false);
  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Menu</button>
      <div className="sub">
        <div><h3>Teams</h3><h1>Name your sides</h1></div>
        {BEACH_TEAMS.map((id) => (
          <div key={id} className="cc-panel cc-pad" style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 10 }}>
            <div className="field"><label>Team name</label><input className="input" maxLength={22} value={names[id].nation} onChange={(e) => { setSaved(false); setNames({ ...names, [id]: { ...names[id], nation: e.target.value } }); }} /></div>
            <div className="field"><label>Short</label><input className="input" maxLength={3} value={names[id].short} onChange={(e) => { setSaved(false); setNames({ ...names, [id]: { ...names[id], short: e.target.value.toUpperCase() } }); }} /></div>
            <p className="dim small" style={{ gridColumn: '1 / -1' }}>Captain {TEAMS[id].coach.name}: {TEAMS[id].coach.tactics} Bowlers: {TEAMS[id].bowlers.map((b) => b.name.split(' ')[0]).join(', ')}.</p>
          </div>
        ))}
        <button className="beach-btn primary" onClick={() => {
          const clean = Object.fromEntries(Object.entries(names).map(([id, n]) => [id, { nation: n.nation.trim() || TEAMS[id].nation, short: (n.short.trim() || TEAMS[id].short).slice(0, 3) }]));
          try { window.localStorage.setItem(NAMES_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
          applyNames(); setSaved(true); onSaved();
        }}>{saved ? 'Saved' : 'Save names'}</button>
      </div>
    </>
  );
}

function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Menu</button>
      <div className="sub">
        <div><h3>How to play</h3><h1>Beach cricket in a minute</h1></div>
        <div className="cc-panel cc-pad howto">
          <h2>Batting</h2>
          <p>When the bowler lets go, a white marker slides along the bar. Press the big <b>HIT</b> button when it is in the <b className="green">green</b>.</p>
          <p>Tap <b>LEFT</b> or <b>RIGHT</b> first to aim (nothing = straight). <b>LOFT</b> hits it in the air for six, but you can be caught. <b>DEFEND</b> blocks it. Don&apos;t press anything to leave the ball.</p>
          <p className="dim small">Keyboard: A / D aim, W loft, S defend, Space hit.</p>
          <h2>Bowling</h2>
          <p>At the start of each over, pick your bowler. For each ball choose a <b>TYPE</b>, a <b>LINE</b> and a <b>LENGTH</b>, then press <b>BOWL</b>. Gold outlines show a good choice for that batter.</p>
          <p className="dim small">Keyboard: A / D line, W / S length, Space bowl. Auto-bowl in Settings bowls for you.</p>
          <h2>Against the AI</h2>
          <p>The other team is captained by an AI (Claude). Before every ball it bowls to you, it reads how you have been batting (where you hit, early or late) and picks the bowler, the delivery and the field to get you out. Its plan appears in the blue box. When you bowl, its batters attack or defend depending on the score.</p>
          <h2>2 Players</h2>
          <p>One phone, two people. The bowler picks a delivery (no peeking!), presses BOWL, and the batter has to hit it.</p>
          <h2>Rules</h2>
          <p>Real cricket rules: 6 balls an over, wides and no-balls add a run and are bowled again, a free hit after a no-ball, one bouncer an over, LBW, run limits for bowlers, and a Super Over if the scores are tied.</p>
        </div>
      </div>
    </>
  );
}

function Settings({ onBack }: { onBack: () => void }) {
  const { career, dispatch } = useCareer();
  if (!career) return null;
  const s = career.settings;
  const set = (x: Partial<typeof s>) => dispatch({ type: 'settings', settings: x });
  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Menu</button>
      <div className="sub">
        <div><h3>Settings</h3><h1>Settings</h1></div>
        <div className="cc-panel cc-pad">
          <Seg label="Difficulty" value={s.difficulty} options={(['easy', 'normal', 'pro'] as Difficulty[]).map((d) => ({ v: d, label: d }))} onChange={(v) => set({ difficulty: v })} />
          <p className="dim small" style={{ margin: '6px 0 12px' }}>Easy: bigger timing window, slower ball and the game helps you aim. Pro: tight timing, the shot goes exactly where you point.</p>
          <Seg label="Help while playing (tips, why a shot failed)" value={s.assist ? 'on' : 'off'} options={[{ v: 'on', label: 'On' }, { v: 'off', label: 'Off' }]} onChange={(v) => set({ assist: v === 'on' })} />
          <Seg label="Auto-bowl" value={s.autoBowl ? 'on' : 'off'} options={[{ v: 'on', label: 'On' }, { v: 'off', label: 'Off' }]} onChange={(v) => set({ autoBowl: v === 'on' })} />
          <Seg label="Sound and voices" value={s.sound ? 'on' : 'off'} options={[{ v: 'on', label: 'On' }, { v: 'off', label: 'Off' }]} onChange={(v) => set({ sound: v === 'on' })} />
        </div>
      </div>
    </>
  );
}

interface Line { id: string; name: string; runs: number; balls: number; out: boolean }
interface BLine { id: string; name: string; balls: number; runs: number; wickets: number }

function card(session: Session, inningsIdx: number) {
  const inn = session.innings[inningsIdx];
  const side = inn.batting === 'us' ? session.setup.us : session.setup.them;
  const field = inn.batting === 'us' ? session.setup.them : session.setup.us;
  const bat = new Map<string, Line>(), bowl = new Map<string, BLine>();
  const name = (id: string) => [...side.xi, ...field.xi].find((b) => b.id === id)?.name ?? field.bowlers.find((b) => b.id === id)?.name ?? id;
  for (const r of inn.state.log) {
    const b = bat.get(r.strikerId) ?? { id: r.strikerId, name: name(r.strikerId), runs: 0, balls: 0, out: false };
    b.runs += r.result.runsOffBat;
    if (!r.result.extraType) b.balls++;
    if (r.result.wicket || r.result.lbw?.onFieldOut) b.out = true;
    bat.set(r.strikerId, b);
    const w = bowl.get(r.bowlerId) ?? { id: r.bowlerId, name: name(r.bowlerId), balls: 0, runs: 0, wickets: 0 };
    w.runs += r.result.runsOffBat + r.result.extras;
    if (!r.result.extraType) w.balls++;
    if (r.result.wicket || r.result.lbw?.onFieldOut) w.wickets++;
    bowl.set(r.bowlerId, w);
  }
  return { team: side.team, st: inn.state, bat: [...bat.values()], bowl: [...bowl.values()] };
}

function Result({ spec, record, session, onMenu, onAgain }: { spec: MatchSpec; record: MatchRecord; session: Session; onMenu: () => void; onAgain: () => void }) {
  const versus = spec.kind === 'versus';
  const us = session.setup.us.team, them = session.setup.them.team;
  const cards = useMemo(() => [0, 1].map((i) => card(session, i)), [session]);
  const winner = record.result === 'won' ? us : record.result === 'lost' ? them : null;
  const headline = record.result === 'tied' ? 'Tied!' : versus ? `Player ${record.result === 'won' ? 1 : 2} wins!` : record.result === 'won' ? 'You win!' : 'The AI wins';
  void current;
  return (
    <div className="post">
      <div className="post-hero">
        <h3>{venueById(spec.venueId).name} · {session.setup.overs} overs</h3>
        <h1 className={record.result === 'won' || versus ? 'won' : record.result === 'lost' ? 'lost' : ''} style={{ fontSize: 'clamp(40px, 9vw, 72px)' }}>{headline}</h1>
        <p className="dim">{winner ? `${winner.nation} won ${record.margin}` : record.margin}</p>
      </div>
      <div className="grid2">
        {cards.map((c, i) => (
          <div key={i} className="cc-panel cc-pad">
            <h3 style={{ color: c.team.colours.primary === '#f2f2f2' ? 'var(--cc-gold)' : c.team.colours.primary }}>{c.team.nation}</h3>
            <h2 style={{ margin: '4px 0 8px' }}>{c.st.runs}/{10 - c.st.wicketsInHand} <span className="dim small">({Math.floor((c.st.totalOvers * 6 - c.st.ballsLeft) / 6)}.{(c.st.totalOvers * 6 - c.st.ballsLeft) % 6} overs)</span></h2>
            {c.bat.sort((a, b) => b.runs - a.runs).slice(0, 4).map((b) => <div key={b.id} className="scoreline" style={{ fontSize: 15 }}><span>{b.name}</span><b>{b.runs}{b.out ? '' : '*'} ({b.balls})</b></div>)}
            <p className="dim small" style={{ marginTop: 8 }}>Bowling: {c.bowl.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3).map((b) => `${b.name.split(' ').slice(-1)[0]} ${b.wickets}/${b.runs}`).join(' · ')}</p>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="beach-btn primary" onClick={onAgain}>Play again</button>
        <button className="beach-btn" onClick={onMenu}>Menu</button>
      </div>
      {!versus && <p className="dim small">The AI captain ({them.coach.name}) planned every ball it bowled to you. Play again and it starts fresh.</p>}
      <p className="dim small">Teams: {teamById(session.setup.us.team.id).nation} v {teamById(session.setup.them.team.id).nation}</p>
    </div>
  );
}
