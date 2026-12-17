'use client';

import { useEffect, useMemo, useState } from 'react';
import { CareerProvider, useCareer } from '@/lib/career/store';
import type { Session } from '@/lib/career/session';
import { squadFor, TEAMS, venueById } from '@/lib/career/world';
import type { MatchSpec } from '@/lib/career/matchSetup';
import type { MatchRecord, Difficulty } from '@/lib/career/types';
import { setSound, startAudio } from '@/lib/client/audio';
import MenuBackground from '@/components/career/MenuBackground';
import MatchPlay from '@/components/career/MatchPlay';

// Captain's Call: Beach Cricket. Menu of wooden planks, sand-board panels,
// pick teams and overs, pick the beach, toss, check the player list, then play.
// Against the AI captain (Claude) or a friend on the same phone.

const TEAM_IDS = ['surfers', 'sharks', 'crabs', 'gulls'];
const BEACHES = ['sunset-cove', 'palm-bay', 'coral-point'];
const NAMES_KEY = 'captains-call-beach-names-v2';

interface Names { teams: Record<string, string>; players: Record<string, string[]> }
function loadNames(): Names {
  try {
    const raw = window.localStorage.getItem(NAMES_KEY);
    if (raw) return JSON.parse(raw) as Names;
  } catch { /* ignore */ }
  return { teams: {}, players: {} };
}
function saveNames(n: Names) {
  try { window.localStorage.setItem(NAMES_KEY, JSON.stringify(n)); } catch { /* ignore */ }
}
function applyTeamNames(n: Names) {
  for (const [id, name] of Object.entries(n.teams)) if (TEAMS[id] && name.trim()) {
    TEAMS[id].nation = name.trim().slice(0, 18);
    TEAMS[id].short = name.trim().replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || TEAMS[id].short;
  }
}
/** The same seed the match uses for each side, so the list matches who plays. */
const defaultRoster = (id: string, side: 'us' | 'them') => squadFor(TEAMS[id], side === 'us' ? 31 : 57).map((b) => b.name);

type Screen =
  | { name: 'menu' }
  | { name: 'play'; versus: boolean }
  | { name: 'venue'; versus: boolean; mine: string; opp: string }
  | { name: 'toss'; versus: boolean; mine: string; opp: string; venue: string }
  | { name: 'players'; versus: boolean; mine: string; opp: string; venue: string; batFirst: 'us' | 'them' }
  | { name: 'controls' }
  | { name: 'help' }
  | { name: 'settings' }
  | { name: 'match'; spec: MatchSpec; resume?: boolean }
  | { name: 'result'; spec: MatchSpec; record: MatchRecord; session: Session };

export default function BeachApp() {
  return (
    <CareerProvider storageKey="captains-call-beach-career-v1">
      <Router />
    </CareerProvider>
  );
}

function Logo() {
  return (
    <div className="bc-logo" aria-label="Captain's Call Beach Cricket">
      <svg viewBox="0 0 120 70" className="bc-umbrella" aria-hidden>
        <path d="M8 46 Q58 -12 114 32 Z" fill="#fff" />
        {[0, 1, 2, 3].map((i) => <path key={i} d={`M${14 + i * 24} ${42 - i * 5} Q${30 + i * 22} ${6 + i * 2} ${38 + i * 22} ${30 - i * 2}`} stroke="#1aa34a" strokeWidth="8" fill="none" />)}
        <line x1="60" y1="16" x2="76" y2="70" stroke="#c9a06a" strokeWidth="4" />
      </svg>
      <div className="bc-word1">CAPTAIN&apos;S CALL</div>
      <div className="bc-word2">Beach Cricket <span className="bc-ball" /></div>
    </div>
  );
}

function Board({ title, children, onBack, onNext, nextLabel = 'CONTINUE' }: { title: string; children: React.ReactNode; onBack?: () => void; onNext?: () => void; nextLabel?: string }) {
  return (
    <div className="bc-board-wrap">
      <div className="bc-board">
        <span className="bc-shell" aria-hidden />
        <span className="bc-star a" aria-hidden />
        <span className="bc-star b" aria-hidden />
        <div className="bc-board-title">{title}</div>
        <div className="bc-board-body">{children}</div>
        <div className="bc-board-foot">
          {onBack ? <button className="bc-plank" onClick={onBack}>BACK</button> : <span />}
          {onNext && <button className="bc-plank" onClick={onNext}>{nextLabel}</button>}
        </div>
      </div>
    </div>
  );
}

function Router() {
  const { career, loaded, dispatch, savedMatch } = useCareer();
  const [screen, setScreen] = useState<Screen>({ name: 'menu' });
  const [names, setNames] = useState<Names>({ teams: {}, players: {} });
  const [resumed, setResumed] = useState(false);
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    const n = loadNames();
    applyTeamNames(n);
    setNames(n);
    const t = setTimeout(() => setSplash(false), 1500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (loaded && !career) dispatch({ type: 'new', player: { name: 'Player 1', role: 'All-rounder', bowlStyle: 'pace', difficulty: 'easy' } });
  }, [loaded, career, dispatch]);
  useEffect(() => { if (career) setSound(career.settings.sound); }, [career]);
  useEffect(() => {
    if (!loaded || resumed || !career) return;
    setResumed(true);
    if (savedMatch?.spec) setScreen({ name: 'match', spec: savedMatch.spec, resume: true });
  }, [loaded, resumed, career, savedMatch]);

  if (!loaded || !career || splash) {
    return (
      <div className="cc beach bc-splash">
        <Logo />
        <p className="bc-loading">Loading….</p>
      </div>
    );
  }

  const go = (sc: Screen) => { setScreen(sc); window.scrollTo(0, 0); };
  const menu = () => go({ name: 'menu' });
  const s = career.settings;
  const set = (x: Partial<typeof s>) => dispatch({ type: 'settings', settings: x });
  const overs = s.overs === 10 ? 10 : 5;
  const roster = (id: string, side: 'us' | 'them') => (names.players[id]?.length === 11 ? names.players[id] : defaultRoster(id, side));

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
      <MenuBackground theme="beach" time="day" dim={false} />
      <div className="cc-layer">
        {screen.name === 'menu' && (
          <div className="bc-menu">
            <Logo />
            <nav className="bc-planks">
              {savedMatch?.spec && <button className="bc-plank hot" onClick={() => go({ name: 'match', spec: savedMatch.spec!, resume: true })}>RESUME</button>}
              <button className="bc-plank" onClick={() => { startAudio(); go({ name: 'play', versus: false }); }}>PLAY</button>
              <button className="bc-plank" onClick={() => { startAudio(); go({ name: 'play', versus: true }); }}>2 PLAYERS</button>
              <button className="bc-plank" onClick={() => go({ name: 'controls' })}>CONTROLS</button>
              <button className="bc-plank" onClick={() => go({ name: 'help' })}>HELP</button>
              <button className="bc-plank" onClick={() => go({ name: 'settings' })}>SETTINGS</button>
            </nav>
          </div>
        )}

        {screen.name === 'play' && <PlayBoard versus={screen.versus} overs={overs} setOvers={(o) => set({ overs: o })} onBack={menu} onNext={(mine, opp) => go({ name: 'venue', versus: screen.versus, mine, opp })} />}

        {screen.name === 'venue' && (
          <Board title="VENUE SELECTION" onBack={() => go({ name: 'play', versus: screen.versus })}>
            <div className="bc-venues">
              {BEACHES.map((b) => (
                <button key={b} className={`bc-venue v-${b}`} onClick={() => go({ name: 'toss', versus: screen.versus, mine: screen.mine, opp: screen.opp, venue: b })}>
                  <span className="pic" aria-hidden><i className="sky" /><i className="sea" /><i className="sand" /><i className="grass" /><i className="pitch" /></span>
                  <b>{venueById(b).name.toUpperCase()}</b>
                </button>
              ))}
            </div>
          </Board>
        )}

        {screen.name === 'toss' && <TossBoard versus={screen.versus} mine={screen.mine} opp={screen.opp} onBack={() => go({ name: 'venue', versus: screen.versus, mine: screen.mine, opp: screen.opp })} onDone={(batFirst) => go({ name: 'players', versus: screen.versus, mine: screen.mine, opp: screen.opp, venue: screen.venue, batFirst })} />}

        {screen.name === 'players' && (
          <PlayerList mine={screen.mine} opp={screen.opp} roster={roster} names={names}
            onChange={(n) => { applyTeamNames(n); setNames(n); saveNames(n); }}
            onBack={menu}
            onNext={() => go({ name: 'match', spec: {
              kind: screen.versus ? 'versus' : 'quick', beach: { ourTeam: screen.mine, rosters: { us: roster(screen.mine, 'us'), them: roster(screen.opp, 'them') } },
              opponentId: screen.opp, venueId: screen.venue, fixtureId: `b-${Date.now().toString(36)}`, competition: screen.versus ? '2 Players' : 'Beach match',
              label: `${TEAMS[screen.mine].nation} v ${TEAMS[screen.opp].nation}`, batFirst: screen.batFirst,
            } })} />
        )}

        {screen.name === 'controls' && (
          <Board title="CONTROLS" onBack={menu}>
            <div className="bc-text">
              <p><b>BATTING</b></p>
              <p>On the left, choose <b>OFF</b> (left side), <b>STR</b> (straight) or <b>LEG</b> (right side), and <b>ATT</b> (attack) or <b>DEF</b> (block).</p>
              <p>On the right, <b>POWER</b> hits the ball in the air for big sixes, but you can be caught.</p>
              <p><b>Tap anywhere on the screen</b> to play the shot, just as the ball reaches the bat. The yellow ring on the pitch shows where it will bounce.</p>
              <p><b>BOWLING</b>: pick your bowler each over, then TYPE, LINE and LENGTH, and press BOWL.</p>
              <p className="dim">Keyboard: A / D direction, W power, S defend, Space hit.</p>
            </div>
          </Board>
        )}

        {screen.name === 'help' && (
          <Board title="HELP" onBack={menu}>
            <div className="bc-text">
              <p><b>PLAY</b>: you against the computer. The other team is captained by an AI (Claude). Before every ball it bowls to you, it looks at how you have been batting and picks the bowler, the delivery and the field. Its plan shows in the top-left corner.</p>
              <p><b>2 PLAYERS</b>: one phone. The bowler picks a ball and presses BOWL, then the other player bats it.</p>
              <p>5 or 10 overs. Real cricket rules: wides and no-balls (free hit), one bouncer an over, LBW with reviews, and a Super Over if the scores are tied.</p>
              <p className="dim">All teams and players are made up. Tap a name on the player list to change it.</p>
            </div>
          </Board>
        )}

        {screen.name === 'settings' && (
          <Board title="SETTINGS" onBack={menu}>
            <div className="bc-settings">
              <Row label="Difficulty" value={s.difficulty} options={['easy', 'normal', 'pro'] as Difficulty[]} onChange={(v) => set({ difficulty: v })} />
              <Row label="Overs" value={String(overs)} options={['5', '10']} onChange={(v) => set({ overs: Number(v) })} />
              <Row label="Timing help" value={s.assist ? 'on' : 'off'} options={['on', 'off']} onChange={(v) => set({ assist: v === 'on' })} />
              <Row label="Auto bowl" value={s.autoBowl ? 'on' : 'off'} options={['on', 'off']} onChange={(v) => set({ autoBowl: v === 'on' })} />
              <Row label="Sound" value={s.sound ? 'on' : 'off'} options={['on', 'off']} onChange={(v) => set({ sound: v === 'on' })} />
            </div>
          </Board>
        )}

        {screen.name === 'result' && <Result spec={screen.spec} record={screen.record} session={screen.session} onMenu={menu} onAgain={() => go({ name: 'match', spec: { ...screen.spec, fixtureId: `b-${Date.now().toString(36)}` } })} />}
      </div>
    </div>
  );
}

function Row<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: T[]; onChange: (v: T) => void }) {
  return (
    <div className="bc-row">
      <span>{label.toUpperCase()}</span>
      <div>{options.map((o) => <button key={o} className={`bc-pill ${value === o ? 'on' : ''}`} onClick={() => onChange(o)}>{o.toUpperCase()}</button>)}</div>
    </div>
  );
}

function PlayBoard({ versus, overs, setOvers, onBack, onNext }: { versus: boolean; overs: number; setOvers: (o: number) => void; onBack: () => void; onNext: (mine: string, opp: string) => void }) {
  const [mine, setMine] = useState(0);
  const [opp, setOpp] = useState(1);
  const cycle = (i: number, other: number) => { let n = (i + 1) % TEAM_IDS.length; if (n === other) n = (n + 1) % TEAM_IDS.length; return n; };
  const oppTeam = TEAMS[TEAM_IDS[opp]];
  return (
    <Board title={versus ? '2 PLAYERS' : 'PLAY'} onBack={onBack} onNext={() => onNext(TEAM_IDS[mine], TEAM_IDS[opp])}>
      <p className="bc-instr">CHOOSE YOUR TEAM AND CLICK<br />CONTINUE TO PROCEED</p>
      <button className="bc-pill big" onClick={() => setMine(cycle(mine, opp))}>{TEAMS[TEAM_IDS[mine]].nation.toUpperCase()}</button>
      <div className="bc-vs">Vs</div>
      <button className="bc-pill big" onClick={() => setOpp(cycle(opp, mine))}>{oppTeam.nation.toUpperCase()}</button>
      <p className="bc-small">{versus ? 'Player 1 v Player 2. Tap a team to change it.' : `AI captain ${oppTeam.coach.name}: ${oppTeam.coach.tactics}`}</p>
      <div className="bc-label">OVERS</div>
      <button className="bc-pill num" onClick={() => setOvers(overs === 5 ? 10 : 5)}>{String(overs).padStart(2, '0')}</button>
    </Board>
  );
}

function TossBoard({ versus, mine, opp, onBack, onDone }: { versus: boolean; mine: string; opp: string; onBack: () => void; onDone: (batFirst: 'us' | 'them') => void }) {
  const won = useMemo(() => Math.random() < 0.5, []);
  const cpuChoice = useMemo<'bat' | 'bowl'>(() => (Math.random() < 0.55 ? 'bat' : 'bowl'), []);
  const human = won || versus; // in 2 players, whoever wins chooses
  return (
    <Board title="TOSS" onBack={onBack} onNext={human ? undefined : () => onDone(cpuChoice === 'bat' ? 'them' : 'us')}>
      <div className="bc-pill big static">{TEAMS[mine].nation.toUpperCase()}</div>
      <div className="bc-vs">Vs</div>
      <div className="bc-pill big static">{TEAMS[opp].nation.toUpperCase()}</div>
      {human ? (
        <>
          <p className="bc-instr" style={{ marginTop: 14 }}>{versus ? `Player ${won ? 1 : 2} has won the toss.` : 'You have won the toss.'}<br />Please choose to…</p>
          <div className="bc-choice">
            <button className="bc-pill" onClick={() => onDone(won ? 'us' : 'them')}>BAT</button>
            <span>or</span>
            <button className="bc-pill" onClick={() => onDone(won ? 'them' : 'us')}>BOWL</button>
          </div>
        </>
      ) : (
        <p className="bc-instr" style={{ marginTop: 14 }}>{TEAMS[opp].nation} won the toss<br />and chose to {cpuChoice}.</p>
      )}
    </Board>
  );
}

function PlayerList({ mine, opp, roster, names, onChange, onBack, onNext }: {
  mine: string; opp: string; roster: (id: string, side: 'us' | 'them') => string[]; names: Names; onChange: (n: Names) => void; onBack: () => void; onNext: () => void;
}) {
  const [edit, setEdit] = useState<{ team: string; side: 'us' | 'them'; idx: number | null; value: string } | null>(null);
  const save = () => {
    if (!edit) return;
    const v = edit.value.trim();
    if (edit.idx === null) onChange({ ...names, teams: { ...names.teams, [edit.team]: v || TEAMS[edit.team].nation } });
    else {
      const list = [...roster(edit.team, edit.side)];
      list[edit.idx] = v || list[edit.idx];
      onChange({ ...names, players: { ...names.players, [edit.team]: list } });
    }
    setEdit(null);
  };
  const col = (id: string, side: 'us' | 'them') => (
    <div className="bc-col">
      <button className="bc-pill" onClick={() => setEdit({ team: id, side, idx: null, value: TEAMS[id].nation })}>{TEAMS[id].nation.toUpperCase()}</button>
      <ol>
        {roster(id, side).map((n, i) => (
          <li key={i}><button onClick={() => setEdit({ team: id, side, idx: i, value: n })}>{n.toUpperCase()}{i === 6 ? ' (WK)' : i === 2 ? ' (C)' : ''}</button><i className={i < 7 ? 'bat' : 'ball'} /></li>
        ))}
      </ol>
    </div>
  );
  return (
    <Board title="PLAYER LIST" onBack={onBack} onNext={onNext}>
      <p className="bc-small">Tap on a player to change his name. Tap on the team name to change it.</p>
      {edit ? (
        <div className="bc-edit">
          <input className="input" autoFocus maxLength={18} value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
          <button className="bc-pill" onClick={save}>OK</button>
          <button className="bc-pill" onClick={() => setEdit(null)}>CANCEL</button>
        </div>
      ) : (
        <div className="bc-players">{col(mine, 'us')}<div className="bc-vs">Vs</div>{col(opp, 'them')}</div>
      )}
    </Board>
  );
}

function card(session: Session, i: number) {
  const inn = session.innings[i];
  const side = inn.batting === 'us' ? session.setup.us : session.setup.them;
  const field = inn.batting === 'us' ? session.setup.them : session.setup.us;
  const nm = (id: string) => [...side.xi, ...field.xi].find((b) => b.id === id)?.name ?? field.bowlers.find((b) => b.id === id)?.name ?? id;
  const bat = new Map<string, { name: string; runs: number; balls: number; out: boolean }>();
  const bowl = new Map<string, { name: string; runs: number; wk: number }>();
  for (const r of inn.state.log) {
    const b = bat.get(r.strikerId) ?? { name: nm(r.strikerId), runs: 0, balls: 0, out: false };
    b.runs += r.result.runsOffBat; if (!r.result.extraType) b.balls++; if (r.result.wicket || r.result.lbw?.onFieldOut) b.out = true;
    bat.set(r.strikerId, b);
    const w = bowl.get(r.bowlerId) ?? { name: nm(r.bowlerId), runs: 0, wk: 0 };
    w.runs += r.result.runsOffBat + r.result.extras; if (r.result.wicket || r.result.lbw?.onFieldOut) w.wk++;
    bowl.set(r.bowlerId, w);
  }
  const balls = inn.state.totalOvers * 6 - inn.state.ballsLeft;
  return {
    team: side.team, st: inn.state, overs: `${Math.floor(balls / 6)}.${balls % 6}`,
    bat: [...bat.values()].sort((a, b) => b.runs - a.runs).slice(0, 3),
    bowl: [...bowl.values()].sort((a, b) => b.wk - a.wk || a.runs - b.runs).slice(0, 2),
  };
}

function Result({ spec, record, session, onMenu, onAgain }: { spec: MatchSpec; record: MatchRecord; session: Session; onMenu: () => void; onAgain: () => void }) {
  const versus = spec.kind === 'versus';
  const us = session.setup.us.team, them = session.setup.them.team;
  const cards = [0, 1].map((i) => card(session, i));
  const winner = record.result === 'won' ? us : record.result === 'lost' ? them : null;
  const title = record.result === 'tied' ? 'MATCH TIED' : versus ? `PLAYER ${record.result === 'won' ? 1 : 2} WINS!` : record.result === 'won' ? 'YOU WIN!' : 'YOU LOSE';
  return (
    <Board title="MATCH RESULT" onBack={onMenu} onNext={onAgain} nextLabel="PLAY AGAIN">
      <div className="bc-result-title">{title}</div>
      <p className="bc-instr">{winner ? `${winner.nation.toUpperCase()} WON ${record.margin.toUpperCase()}` : record.margin.toUpperCase()}</p>
      <div className="bc-cards">
        {cards.map((c, i) => (
          <div key={i} className="bc-card">
            <div className="bc-card-head"><b>{c.team.nation.toUpperCase()}</b><b>{c.st.runs}/{10 - c.st.wicketsInHand} ({c.overs})</b></div>
            {c.bat.map((b, j) => <div key={j} className="bc-line"><span>{b.name}</span><span>{b.runs}{b.out ? '' : '*'} ({b.balls})</span></div>)}
            {c.bowl.map((b, j) => <div key={`w${j}`} className="bc-line dim"><span>{b.name}</span><span>{b.wk}/{b.runs}</span></div>)}
          </div>
        ))}
      </div>
      {!versus && <p className="bc-small">The AI captain {them.coach.name} planned every ball bowled to you.</p>}
    </Board>
  );
}
