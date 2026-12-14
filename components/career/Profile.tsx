'use client';

import { useState } from 'react';
import { useCareer } from '@/lib/career/store';
import { careerLevel, STAGES } from '@/lib/career/progression';
import { CHARACTERS, standing } from '@/lib/career/characters';
import { teamById, venueById } from '@/lib/career/world';
import type { CharId, Difficulty } from '@/lib/career/types';

// My Profile (skills, stats, relationships, settings) and My Career (stages,
// results and every decision you have made).

const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;

export default function Profile({ onBack, tab: initial }: { onBack: () => void; tab: 'profile' | 'career' }) {
  const { career, dispatch } = useCareer();
  const [tab, setTab] = useState(initial);
  if (!career) return null;
  const s = career;
  const st = s.stats;
  const avg = st.outs ? (st.runs / st.outs).toFixed(1) : st.runs ? `${st.runs}*` : '-';
  const sr = st.balls ? ((st.runs / st.balls) * 100).toFixed(0) : '-';
  const econ = st.ballsBowled ? ((st.runsConceded / st.ballsBowled) * 6).toFixed(1) : '-';
  const people: CharId[] = ['coach', 'captain', 'raghav', 'kabir', 'ishaan', 'priya', 'meera', 'desai'];
  const set = (settings: Partial<typeof s.settings>) => dispatch({ type: 'settings', settings });

  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Home</button>
      <div className="sub">
        <div className="sub-head">
          <div><h3>{careerLevel(s)} · {teamById(s.teamId).nation}</h3><h1>{s.player.name}</h1></div>
          <div className="seg">
            <button className={tab === 'profile' ? 'on' : ''} onClick={() => setTab('profile')}>Profile</button>
            <button className={tab === 'career' ? 'on' : ''} onClick={() => setTab('career')}>Career</button>
          </div>
        </div>

        {tab === 'profile' ? (
          <>
            <div className="grid2">
              <div className="cc-panel cc-pad">
                <h3>Skills</h3>
                {(Object.keys(s.player.attributes) as (keyof typeof s.player.attributes)[]).map((k) => (
                  <div className="attr" key={k}><span style={{ textTransform: 'capitalize' }}>{k}</span><div className="cc-bar"><span style={{ width: pct(s.player.attributes[k]) }} /></div><b>{s.player.attributes[k]}</b></div>
                ))}
                <div className="attr"><span>Form</span><div className="cc-bar green"><span style={{ width: pct(s.confidence) }} /></div><b>{s.confidence}</b></div>
                <div className="attr"><span>Fitness</span><div className="cc-bar blue"><span style={{ width: pct(100 - s.fatigue) }} /></div><b>{100 - s.fatigue}</b></div>
                <div className="attr"><span>Reputation</span><div className="cc-bar"><span style={{ width: pct(s.reputation) }} /></div><b>{s.reputation}</b></div>
                <p className="dim small" style={{ marginTop: 8 }}>{s.player.role} · {s.player.bowlStyle === 'spin' ? 'Spin bowler' : 'Fast bowler'} · Age {s.player.age}. Form and fitness change your timing window in matches.</p>
              </div>
              <div className="cc-panel cc-pad">
                <h3>Statistics</h3>
                <div className="statgrid" style={{ marginTop: 10 }}>
                  {[['Matches', st.matches], ['Runs', st.runs], ['Average', avg], ['Strike rate', sr], ['High score', st.highScore], ['4s / 6s', `${st.fours}/${st.sixes}`], ['Wickets', st.wickets], ['Best', st.bestBowling], ['Economy', econ], ['Wins', st.wins], ['Player of match', st.motm], ['Demerits', s.discipline]].map(([k, v]) => (
                    <div className="statbox" key={k as string}><b>{v}</b><span>{k}</span></div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid2">
              <div className="cc-panel cc-pad">
                <h3>Relationships</h3>
                <div style={{ marginTop: 6 }}>
                  {people.map((id) => {
                    const r = s.relationships[id];
                    return (
                      <div className="rel" key={id}>
                        <b>{CHARACTERS[id].name}</b><span className="dim small">{standing(s, id)}</span>
                        <div className="bars">
                          <span>Trust<div className={`cc-bar ${r.trust < 0 ? 'red' : 'green'}`}><span style={{ width: pct(50 + r.trust / 2) }} /></div></span>
                          <span>Respect<div className={`cc-bar ${r.respect < 0 ? 'red' : 'blue'}`}><span style={{ width: pct(50 + r.respect / 2) }} /></div></span>
                        </div>
                        {r.memories[0] && <span className="dim small" style={{ gridColumn: '1 / -1' }}>Remembers: you {r.memories[0]}.</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="cc-panel cc-pad">
                <h3>Settings</h3>
                <div className="toggle"><span>Difficulty</span>
                  <div className="seg">{(['easy', 'normal', 'pro'] as Difficulty[]).map((d) => <button key={d} className={s.settings.difficulty === d ? 'on' : ''} onClick={() => set({ difficulty: d })}>{d}</button>)}</div>
                </div>
                <div className="toggle"><span>Match length</span>
                  <div className="seg">{[5, 10, 20].map((o) => <button key={o} className={s.settings.overs === o ? 'on' : ''} onClick={() => set({ overs: o })}>{o} overs</button>)}</div>
                </div>
                <div className="toggle"><span>Help while playing<br /><small className="dim">Shot advice, timing guide, why a shot failed</small></span>
                  <div className="seg"><button className={s.settings.assist ? 'on' : ''} onClick={() => set({ assist: true })}>On</button><button className={!s.settings.assist ? 'on' : ''} onClick={() => set({ assist: false })}>Off</button></div>
                </div>
                <div className="toggle"><span>Auto-bowl<br /><small className="dim">The game sets up and bowls your deliveries</small></span>
                  <div className="seg"><button className={s.settings.autoBowl ? 'on' : ''} onClick={() => set({ autoBowl: true })}>On</button><button className={!s.settings.autoBowl ? 'on' : ''} onClick={() => set({ autoBowl: false })}>Off</button></div>
                </div>
                <div className="toggle"><span>Sound and voices</span>
                  <div className="seg"><button className={s.settings.sound ? 'on' : ''} onClick={() => set({ sound: true })}>On</button><button className={!s.settings.sound ? 'on' : ''} onClick={() => set({ sound: false })}>Off</button></div>
                </div>
                <div className="toggle"><span>Start again</span>
                  <button className="cc-btn ghost" onClick={() => { if (window.confirm('Delete this career and start a new one?')) dispatch({ type: 'reset' }); }}>New career</button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="cc-panel cc-pad">
              <h3>Career path</h3>
              <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                {STAGES.map((x) => (
                  <div key={x.n} className="attr" style={{ gridTemplateColumns: '34px 1fr auto', opacity: x.n > s.stage ? 0.5 : 1 }}>
                    <b style={{ textAlign: 'left', color: x.n === s.stage ? 'var(--cc-gold)' : undefined }}>{x.n}</b>
                    <span><b style={{ textAlign: 'left' }}>{x.title}</b><br /><span className="dim small">{x.detail}</span></span>
                    <span className={`cc-tag ${x.n < s.stage ? 'green' : x.n === s.stage ? 'gold' : ''}`}>{x.n < s.stage ? 'Done' : x.n === s.stage ? 'Now' : 'Locked'}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid2">
              <div className="cc-panel cc-pad">
                <h3>Results</h3>
                {s.matches.length === 0 ? <div className="cc-empty" style={{ marginTop: 10 }}>No matches yet.</div> : (
                  <div style={{ marginTop: 6 }}>
                    {[...s.matches].reverse().map((m, i) => (
                      <div className="rel" key={i}>
                        <b>{m.result === 'won' ? 'Won' : m.result === 'tied' ? 'Tied' : 'Lost'} v {teamById(m.opponent).nation}</b>
                        <span className="dim small">{venueById(m.venue).name}</span>
                        <span className="dim small" style={{ gridColumn: '1 / -1' }}>{m.ourScore} v {m.theirScore} · You: {m.bat ? `${m.bat.runs}${m.bat.out ? '' : '*'} (${m.bat.balls})` : 'did not bat'}{m.bowl ? `, ${m.bowl.wickets}/${m.bowl.runs}` : ''}{m.motm ? ' · Player of the match' : ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="cc-panel cc-pad">
                <h3>Your decisions</h3>
                {s.decisions.length === 0 ? <div className="cc-empty" style={{ marginTop: 10 }}>No big decisions yet.</div> : (
                  <div style={{ marginTop: 6 }}>
                    {[...s.decisions].reverse().map((d, i) => <div className="rel" key={i}><span>{d.summary}</span><span className="dim small">Day {d.day}</span></div>)}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
