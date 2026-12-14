import { CHARACTERS } from './characters';
import { EVENTS } from './events';
import type {
  Activity, Attributes, BowlStyle, CareerState, CharId, Difficulty, Effects, Fixture, MatchRecord, NewsItem, Role,
} from './types';
import { teamById, venueById } from './world';

// Career progression: the stages of a career, the fixtures in each, when story
// events fire, how performances change your reputation and form, and the news.

export const STAGES = [
  { n: 1, title: 'Domestic cricketer', detail: 'Domestic T20 Trophy with the Western Lions' },
  { n: 2, title: 'Franchise breakthrough', detail: 'The franchise league with the Mumbai Monarchs' },
  { n: 3, title: 'Established professional', detail: 'A regular in the league' },
  { n: 4, title: 'International debut', detail: 'Playing T20 cricket for India' },
  { n: 5, title: 'Established international', detail: 'Coming soon' },
  { n: 6, title: 'Captain', detail: 'Coming soon' },
  { n: 7, title: 'Legend', detail: 'Coming soon' },
];

export function fixturesFor(stage: number, season = 1): Fixture[] {
  const sfx = season > 1 ? ` (season ${season})` : '';
  if (stage === 1) {
    return [
      { id: `d1-${season}`, stage: 1, competition: `Domestic T20 Trophy${sfx}`, opponentId: 'eastern', venueId: 'pune', label: 'Group match 1' },
      { id: `d2-${season}`, stage: 1, competition: `Domestic T20 Trophy${sfx}`, opponentId: 'northern', venueId: 'pune', label: 'Group match 2' },
      { id: `d3-${season}`, stage: 1, competition: `Domestic T20 Trophy${sfx}`, opponentId: 'southern', venueId: 'pune', label: 'Group match 3' },
    ];
  }
  if (stage <= 3) {
    return [
      { id: `f1-${season}`, stage: 2, competition: `Franchise League${sfx}`, opponentId: 'dragons', venueId: 'wankhede', label: 'League match 1' },
      { id: `f2-${season}`, stage: 2, competition: `Franchise League${sfx}`, opponentId: 'cyclones', venueId: 'wankhede', label: 'League match 2' },
      { id: `f3-${season}`, stage: 2, competition: `Franchise League${sfx}`, opponentId: 'dragons', venueId: 'dubai', label: 'League match 3 (Dubai leg)' },
    ];
  }
  return [
    { id: `i1-${season}`, stage: 4, competition: 'T20I series', opponentId: 'sa', venueId: 'newlands', label: '1st T20I v South Africa' },
    { id: `i2-${season}`, stage: 4, competition: 'T20I series', opponentId: 'aus', venueId: 'mcg', label: 'T20I v Australia' },
    { id: `i3-${season}`, stage: 4, competition: 'T20I series', opponentId: 'eng', venueId: 'lords', label: 'T20I v England' },
  ];
}

const emptyRel = () => ({ trust: 0, respect: 0, memories: [] as string[] });

export interface NewPlayer { name: string; role: Role; bowlStyle: BowlStyle; difficulty: Difficulty }

export function attributesFor(role: Role, bowlStyle: BowlStyle): Attributes {
  const bat = role === 'Batter' ? 70 : role === 'All-rounder' ? 60 : 40;
  const bowl = role === 'Bowler' ? 70 : role === 'All-rounder' ? 60 : 35;
  return { timing: bat, power: bat - 5, technique: bat, pace: bowlStyle === 'pace' ? bowl : bowl - 10, accuracy: bowl, fitness: 65, temperament: 55 };
}

export function newCareer(p: NewPlayer): CareerState {
  const rel = Object.fromEntries((Object.keys(CHARACTERS) as CharId[]).map((id) => [id, emptyRel()])) as CareerState['relationships'];
  const s: CareerState = {
    version: 1,
    createdAt: Date.now(),
    day: 1,
    player: { name: p.name.trim() || 'Arjun Rao', nation: 'India', role: p.role, bowlStyle: p.bowlStyle, age: 19, attributes: attributesFor(p.role, p.bowlStyle) },
    stage: 1,
    teamId: 'western',
    stats: { matches: 0, innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, outs: 0, highScore: 0, fifties: 0, wickets: 0, ballsBowled: 0, runsConceded: 0, bestBowling: '-', wins: 0, motm: 0 },
    reputation: 10,
    confidence: 55,
    fatigue: 0,
    money: 2,
    endorsements: [],
    discipline: 0,
    relationships: rel,
    flags: { season: 1 },
    decisions: [],
    activity: [],
    news: [],
    fixtures: fixturesFor(1),
    fixtureIndex: 0,
    matches: [],
    unlockedVenues: ['pune'],
    settings: { difficulty: p.difficulty, assist: true, sound: true, autoBowl: false, overs: 5 },
    talkedToday: [],
  };
  return addActivity(s, [
    { kind: 'event', title: 'Your captain wants to see you', detail: 'First day in the Western Lions dressing room.', eventId: 'first-day', from: 'captain', required: true },
    { kind: 'message', title: 'Message from Ishaan Bhatia', detail: '"Welcome! Nets at 7 AM. Don\'t be late, Vikrant notices everything."', from: 'ishaan' },
  ]);
}

let uid = 0;
const id = (p: string) => `${p}-${Date.now().toString(36)}-${(uid++).toString(36)}`;

export function addActivity(s: CareerState, items: Omit<Activity, 'id' | 'day'>[]): CareerState {
  return { ...s, activity: [...items.map((a) => ({ ...a, id: id('a'), day: s.day })), ...s.activity].slice(0, 40) };
}

function addNews(s: CareerState, n: Omit<NewsItem, 'id' | 'day' | 'outlet' | 'author'> & Partial<NewsItem>): CareerState {
  const item: NewsItem = { id: id('n'), day: s.day, outlet: 'The Cover Drive', author: 'Priya Nair', ...n } as NewsItem;
  return { ...s, news: [item, ...s.news].slice(0, 40) };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Applies a choice's consequences to the career. */
export function applyEffects(s0: CareerState, e: Effects, source?: string): CareerState {
  let s = { ...s0, relationships: { ...s0.relationships }, flags: { ...s0.flags } };
  if (e.rel) {
    for (const [cid, d] of Object.entries(e.rel) as [CharId, NonNullable<Effects['rel']>[CharId]][]) {
      if (!d) continue;
      const r = s.relationships[cid];
      s.relationships[cid] = {
        trust: clamp(r.trust + (d.trust ?? 0), -100, 100),
        respect: clamp(r.respect + (d.respect ?? 0), -100, 100),
        memories: d.memory ? [d.memory, ...r.memories].slice(0, 8) : r.memories,
      };
    }
  }
  s.reputation = clamp(s.reputation + (e.reputation ?? 0), 0, 100);
  s.confidence = clamp(s.confidence + (e.confidence ?? 0), 0, 100);
  s.fatigue = clamp(s.fatigue + (e.fatigue ?? 0), 0, 100);
  s.money = Math.max(0, Math.round((s.money + (e.money ?? 0)) * 10) / 10);
  s.discipline = Math.max(0, s.discipline + (e.discipline ?? 0));
  if (e.flags) Object.assign(s.flags, e.flags);
  if (e.endorsement) s.endorsements = [...s.endorsements, e.endorsement];
  if (e.team && e.team !== s.teamId) s.teamId = e.team;
  if (e.stage && e.stage !== s.stage) {
    s.stage = e.stage;
    s.fixtures = fixturesFor(e.stage);
    s.fixtureIndex = 0;
    s.flags.season = 1;
    s.unlockedVenues = Array.from(new Set([...s.unlockedVenues, ...s.fixtures.map((f) => f.venueId)]));
  }
  if (e.news) s = addNews(s, { ...e.news });
  if (e.follow) s = addActivity(s, e.follow.map((f) => ({ kind: 'event' as const, title: f.title, detail: f.detail, eventId: f.eventId, from: f.from, required: f.required })));
  if (e.end) s.ended = e.end;
  void source;
  return s;
}

export function resolveEvent(s: CareerState, eventId: string, choiceId: string): CareerState {
  const ev = EVENTS[eventId];
  const choice = ev?.choices.find((c) => c.id === choiceId);
  if (!ev || !choice) return s;
  let next = applyEffects(s, choice.effects(s), eventId);
  next = {
    ...next,
    decisions: [...next.decisions, { eventId, choiceId, day: s.day, summary: `${ev.title}: ${choice.label}` }],
    activity: next.activity.map((a) => (a.eventId === eventId && !a.done ? { ...a, done: true } : a)),
  };
  return next;
}

/** Events that must be handled before playing. */
export function blockingEvents(s: CareerState): Activity[] {
  return s.activity.filter((a) => a.kind === 'event' && a.required && !a.done);
}

export function currentFixture(s: CareerState): Fixture | null {
  return s.fixtures[s.fixtureIndex] ?? null;
}

// ---------- Gameplay effects of the career ----------

const DIFFICULTY_SCALE: Record<Difficulty, number> = { easy: 1.55, normal: 1.0, pro: 0.75 };

/** How generous the timing window is: difficulty × form (confidence, fatigue) × skill. */
export function windowScale(s: CareerState, rattled = false): number {
  const form = clamp(1 + (s.confidence - 50) / 260 - s.fatigue / 260 - (rattled ? 0.12 : 0), 0.7, 1.2);
  const skill = 0.9 + s.player.attributes.timing / 500;
  return DIFFICULTY_SCALE[s.settings.difficulty] * form * skill;
}

export function bowlerSpeed(s: CareerState): number {
  return s.player.bowlStyle === 'spin' ? 82 + Math.round(s.player.attributes.pace / 8) : 118 + Math.round(s.player.attributes.pace * 0.3);
}

// ---------- After a match ----------

export function afterMatch(s0: CareerState, rec: MatchRecord): CareerState {
  const st = { ...s0.stats };
  const sat = Number(s0.flags.suspended ?? 0) > 0; // suspended: the team played without you
  if (!sat) st.matches += 1;
  if (rec.result === 'won' && !sat) st.wins += 1;
  if (rec.motm) st.motm += 1;
  if (rec.bat) {
    st.innings += 1;
    st.runs += rec.bat.runs;
    st.balls += rec.bat.balls;
    st.fours += rec.bat.fours;
    st.sixes += rec.bat.sixes;
    if (rec.bat.out) st.outs += 1;
    st.highScore = Math.max(st.highScore, rec.bat.runs);
    if (rec.bat.runs >= 50) st.fifties += 1;
  }
  if (rec.bowl && rec.bowl.balls) {
    st.wickets += rec.bowl.wickets;
    st.ballsBowled += rec.bowl.balls;
    st.runsConceded += rec.bowl.runs;
    const [bw, br] = st.bestBowling === '-' ? [-1, 999] : st.bestBowling.split('/').map(Number);
    if (rec.bowl.wickets > bw || (rec.bowl.wickets === bw && rec.bowl.runs < br)) st.bestBowling = `${rec.bowl.wickets}/${rec.bowl.runs}`;
  }

  const runs = rec.bat?.runs ?? 0;
  const wk = rec.bowl?.wickets ?? 0;
  const good = runs >= 30 || wk >= 2 || rec.motm;
  const bad = (rec.bat && rec.bat.out && runs < 8) && wk === 0;
  const a = { ...s0.player.attributes };
  if (rec.bat) { a.timing = Math.min(95, a.timing + (runs >= 30 ? 2 : runs >= 15 ? 1 : 0)); a.power = Math.min(95, a.power + Math.min(2, rec.bat.sixes)); }
  if (rec.bowl?.balls) { a.accuracy = Math.min(95, a.accuracy + (wk >= 2 ? 2 : wk ? 1 : 0)); }
  a.temperament = Math.min(95, a.temperament + (rec.motm ? 2 : 0));

  const fee = s0.stage >= 4 ? 6 : s0.stage >= 2 ? 3 : 0.5;
  let s: CareerState = {
    ...s0,
    day: s0.day + 2,
    stats: st,
    player: { ...s0.player, attributes: a },
    matches: [...s0.matches, rec],
    fixtureIndex: s0.fixtureIndex + 1,
    talkedToday: [],
    reputation: clamp(s0.reputation + Math.round(runs / 12) + wk * 2 + (rec.motm ? 5 : 0) + (rec.result === 'won' ? 2 : 0) - (bad ? 3 : 0), 0, 100),
    confidence: clamp(s0.confidence + (good ? 8 : bad ? -8 : 0) + (rec.result === 'won' ? 3 : -2), 0, 100),
    fatigue: clamp(s0.fatigue - 25 + 10, 0, 100),
    money: Math.round((s0.money + fee + (rec.motm ? fee : 0)) * 10) / 10,
    flags: { ...s0.flags, partied: false, rattled: false, suspended: Math.max(0, Number(s0.flags.suspended ?? 0) - 1) },
  };
  s.flags.lastMatchGood = good;

  // Fixing consequences: did you follow the instruction?
  if (s0.flags.fixingInstruction) {
    s.flags.fixingInstruction = false;
    s.flags.fixed = Boolean(rec.bat && runs < 10);
    s = addActivity(s, [{ kind: 'event', title: 'Investigators are waiting for you', detail: 'Someone talked. Or the scorecard did.', eventId: 'acu-charge', from: 'acu', required: true }]);
  }

  if (s.settings.difficulty === 'easy' && s.stats.motm >= 3 && !s.flags.suggestedNormal) {
    s = addActivity({ ...s, flags: { ...s.flags, suggestedNormal: true } }, [{ kind: 'info', title: 'Too easy?', detail: 'You are dominating on Easy. Try Normal difficulty in My Profile for a real challenge.' }]);
  }
  s = addNews(s, matchNews({ ...s, flags: { ...s.flags, partied: s0.flags.partied } }, rec));
  s = scheduleEvents(s);
  return s;
}

export function matchNews(s: CareerState, rec: MatchRecord): Omit<NewsItem, 'id' | 'day' | 'outlet' | 'author'> & Partial<NewsItem> {
  const n = s.player.name;
  const surname = n.split(' ').slice(-1)[0];
  const runs = rec.bat?.runs ?? 0;
  const wk = rec.bowl?.wickets ?? 0;
  const v = venueById(rec.venue).name;
  const opp = teamById(rec.opponent)?.nation ?? rec.opponent;
  if (rec.bat && runs >= 50) return { headline: `${surname} lights up ${v} with a blazing ${runs}`, body: `${n} hit ${rec.bat.fours} fours and ${rec.bat.sixes} sixes off ${rec.bat.balls} balls against ${opp}. ${rec.result === 'won' ? 'It set up a famous win.' : 'It was not quite enough.'}`, tone: 'positive', fans: ['What a knock!!', `${surname} for India! #TeamIndia`, 'Generational talent?'] };
  if (wk >= 3) return { headline: `${surname} rips through ${opp}`, body: `Figures of ${wk}/${rec.bowl!.runs} from ${Math.floor(rec.bowl!.balls / 6)}.${rec.bowl!.balls % 6} overs at ${v}.`, tone: 'positive', fans: ['Unplayable today.', 'Wicket machine.'] };
  if (rec.bat && rec.bat.out && runs <= 2) return { headline: `Nightmare at ${v} for ${surname}`, body: `${n} fell for ${runs} as ${rec.result === 'won' ? 'teammates bailed the side out' : opp + ' cruised home'}.${s.flags.partied ? ' Questions will be asked about the late night before.' : ''}`, tone: 'negative', fans: ['Overrated.', 'Everyone has bad days, chin up.'] };
  if (rec.result === 'won') return { headline: `${teamById(s.teamId).nation} beat ${opp} at ${v}`, body: `${rec.ourScore} beat ${rec.theirScore}. ${n} made ${runs}${wk ? ` and took ${wk} wicket${wk > 1 ? 's' : ''}` : ''}.`, tone: 'positive', fans: ['On to the next one!', 'Team effort!'] };
  return { headline: `${opp} too strong at ${v}`, body: `${rec.theirScore} was too much. ${n} contributed ${runs}${wk ? ` and ${wk} wicket${wk > 1 ? 's' : ''}` : ''}.`, tone: 'neutral', fans: ['We go again.', 'Bowling needs work.'] };
}

/** Decides which story events and opportunities come next. */
export function scheduleEvents(s0: CareerState): CareerState {
  let s = s0;
  const played = s.fixtureIndex; // fixtures completed in this season
  const has = (eid: string) => s.activity.some((a) => a.eventId === eid);
  const add = (eventId: string, title: string, detail: string, from: CharId, required = true) => {
    if (!has(eventId)) s = addActivity(s, [{ kind: 'event', title, detail, eventId, from, required }]);
  };
  if (s.stage === 1) {
    if (played === 1) add('raghav-drop', 'The coach wants your opinion', 'A selection decision, behind closed doors.', 'coach');
    if (played === 2) add('fixing-call', 'Missed call: unknown number', 'Late at night. They are calling again.', 'fixer');
    if (played === 3) {
      const wins = s.matches.filter((m) => m.fixtureId.startsWith('d') && m.fixtureId.endsWith(`-${s.flags.season}`) && m.result === 'won').length;
      if (wins >= 2 && !s.fixtures.some((f) => f.final)) {
        s = { ...s, fixtures: [...s.fixtures, { id: `final-${s.flags.season}`, stage: 1, competition: 'Domestic T20 Trophy', opponentId: 'northern', venueId: 'eden', label: 'FINAL', final: true }] };
        s.unlockedVenues = Array.from(new Set([...s.unlockedVenues, 'eden']));
        add('party', 'Kabir: "Party tonight!!"', 'The night before the final.', 'kabir');
        s = addActivity(s, [{ kind: 'info', title: 'You are in the final!', detail: 'Domestic T20 Trophy final at Eden Gardens.' }]);
      } else seasonReview(true);
    }
    if (played === 4) seasonReview(false);
  } else if (s.stage <= 3) {
    if (played === 1 && !has('sponsor')) add('sponsor', 'Meera has two sponsor offers', 'Big money, or a clean name?', 'meera', false);
    if (played === 2) add('captaincy', 'Coach: "Can we talk privately?"', 'About next season\'s captaincy.', 'coach');
    if (played === 3) {
      const st = s.matches.filter((m) => m.fixtureId.startsWith('f'));
      const runs = st.reduce((a, m) => a + (m.bat?.runs ?? 0), 0), wk = st.reduce((a, m) => a + (m.bowl?.wickets ?? 0), 0);
      if (s.reputation >= 40 || runs >= 90 || wk >= 6) add('india-callup', 'Call from the chief selector', 'R. K. Desai is on the line.', 'desai');
      else nextSeason('Not quite enough for India yet. A new franchise season begins.');
    }
  } else {
    if (played >= 1) add('press', 'Press conference request', 'Priya Nair has questions.', 'priya', false);
    if (played === 3) s = addActivity(s, [{ kind: 'info', title: 'Series complete', detail: 'More of your international career is coming in future updates. Replay any venue from World Tour.' }]);
  }
  return s;

  function seasonReview(missedFinal: boolean) {
    const runs = s.matches.reduce((a, m) => a + (m.bat?.runs ?? 0), 0), wk = s.matches.reduce((a, m) => a + (m.bowl?.wickets ?? 0), 0);
    add('press', 'Press conference request', missedFinal ? 'The season is over. Priya Nair wants a word.' : 'After the final. The media room is packed.', 'priya', false);
    if (runs >= 70 || wk >= 5 || s.stats.motm >= 1 || s.reputation >= 30) add('auction', 'Meera: "Pick up the phone!!!"', 'Franchise auction day.', 'meera');
    else nextSeason('The scouts were not convinced yet. A new domestic season begins: prove them wrong.');
  }
  function nextSeason(note: string) {
    const season = Number(s.flags.season ?? 1) + 1;
    s = { ...s, fixtures: fixturesFor(s.stage, season), fixtureIndex: 0, flags: { ...s.flags, season } };
    s = addActivity(s, [{ kind: 'info', title: 'New season', detail: note }]);
  }
}

export function careerLevel(s: CareerState): string {
  return STAGES.find((x) => x.n === s.stage)?.title ?? 'Cricketer';
}

/** Where you bat. In shorter matches you move up the order so you still get a proper innings. */
export function battingPosition(role: Role, overs = 20): number {
  if (overs <= 10) return role === 'Batter' ? 1 : role === 'All-rounder' ? 2 : 6;
  return role === 'Batter' ? 3 : role === 'All-rounder' ? 5 : 9;
}

/** Overs the player bowls in a 20-over innings (1-based). */
export function myOvers(role: Role, overs: number): number[] {
  if (overs < 20) {
    const per = Math.max(1, Math.ceil(overs / 5));
    if (role === 'Bowler') return per >= 2 ? [2, overs] : [overs];
    if (role === 'All-rounder') return per >= 2 ? [3, overs - 2] : [Math.max(1, overs - 2)];
    return [];
  }
  if (role === 'Bowler') return [2, 7, 16, 19];
  if (role === 'All-rounder') return [5, 9, 13, 17];
  return [12];
}
