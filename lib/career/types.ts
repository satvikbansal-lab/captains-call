import type { Env } from '@/lib/data/scenes';

// The saved career. Everything the game remembers lives here and is persisted
// to the browser, so refreshing never loses progress.

export type Role = 'Batter' | 'Bowler' | 'All-rounder';
export type BowlStyle = 'pace' | 'spin';
export type Difficulty = 'easy' | 'normal' | 'pro';

export type CharId = 'coach' | 'captain' | 'raghav' | 'kabir' | 'ishaan' | 'priya' | 'meera' | 'desai' | 'fixer' | 'acu';

export interface Attributes {
  timing: number; // 0-100
  power: number;
  technique: number;
  pace: number; // bowling speed / spin bite
  accuracy: number;
  fitness: number;
  temperament: number;
}

export interface PlayerStats {
  matches: number;
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  outs: number;
  highScore: number;
  fifties: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  bestBowling: string;
  wins: number;
  motm: number;
}

export interface Relationship {
  trust: number; // -100..100
  respect: number; // -100..100
  memories: string[]; // most recent first
}

export interface NewsItem {
  id: string;
  day: number;
  headline: string;
  body: string;
  outlet: string;
  author: string;
  tone: 'positive' | 'negative' | 'neutral';
  fans?: string[]; // fan reactions
}

export interface Activity {
  id: string;
  day: number;
  kind: 'event' | 'message' | 'match' | 'info';
  title: string;
  detail: string;
  eventId?: string;
  from?: CharId;
  required?: boolean; // must be handled before the next match
  done?: boolean;
}

export interface Decision {
  eventId: string;
  choiceId: string;
  day: number;
  summary: string;
}

export interface MatchRecord {
  fixtureId: string;
  day: number;
  competition: string;
  opponent: string;
  venue: string;
  result: 'won' | 'lost' | 'tied';
  margin: string;
  ourScore: string;
  theirScore: string;
  bat: { runs: number; balls: number; fours: number; sixes: number; out: boolean; how?: string } | null;
  bowl: { balls: number; runs: number; wickets: number } | null;
  motm: boolean;
}

export interface Fixture {
  id: string;
  stage: number;
  competition: string;
  opponentId: string;
  venueId: string;
  label: string; // e.g. "Group match 1"
  final?: boolean;
}

export interface Settings {
  difficulty: Difficulty;
  assist: boolean;
  sound: boolean;
  autoBowl: boolean;
  overs: number; // match length: 5, 10 or 20 overs a side
}

export interface CareerState {
  version: 1;
  createdAt: number;
  day: number;
  player: {
    name: string;
    nation: string;
    role: Role;
    bowlStyle: BowlStyle;
    age: number;
    attributes: Attributes;
  };
  stage: number; // 1..7
  teamId: string;
  stats: PlayerStats;
  reputation: number; // 0-100
  confidence: number; // 0-100
  fatigue: number; // 0-100
  money: number; // ₹ lakh
  endorsements: string[];
  discipline: number; // demerit points (Code of Conduct)
  relationships: Record<CharId, Relationship>;
  flags: Record<string, string | number | boolean>;
  decisions: Decision[];
  activity: Activity[];
  news: NewsItem[];
  fixtures: Fixture[];
  fixtureIndex: number;
  matches: MatchRecord[];
  unlockedVenues: string[];
  settings: Settings;
  talkedToday: string[]; // "charId:topicId" used today
  ended?: { title: string; text: string };
}

// ---------- Story events (the decision engine) ----------

export interface Effects {
  rel?: Partial<Record<CharId, { trust?: number; respect?: number; memory?: string }>>;
  reputation?: number;
  confidence?: number;
  fatigue?: number;
  money?: number;
  discipline?: number;
  flags?: Record<string, string | number | boolean>;
  endorsement?: string;
  team?: string;
  stage?: number;
  news?: { headline: string; body: string; tone: NewsItem['tone']; fans?: string[] };
  follow?: { eventId: string; title: string; detail: string; from?: CharId; required?: boolean }[];
  end?: { title: string; text: string };
}

export interface ChoiceDef {
  id: string;
  label: string;
  say: string; // what you say out loud
  effects: (s: CareerState) => Effects;
  outcome: (s: CareerState) => string; // what happens next (narration)
}

export interface SceneLine {
  who: CharId | 'narrator' | 'you';
  text: string;
}

export interface EventDef {
  id: string;
  title: string;
  place: string;
  env: Env;
  cast: CharId[]; // first is the main speaker
  phone?: boolean; // a phone call: the caller is heard, not seen
  lines: (s: CareerState) => SceneLine[];
  choices: ChoiceDef[];
}
