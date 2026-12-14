import type { Kit } from '@/lib/three/human';
import type { CareerState, CharId, Effects, SceneLine } from './types';

// The people in your career. Each has a personality, a motivation and a memory
// of what you have done; how they talk to you depends on all three.

export interface Character {
  id: CharId;
  name: string;
  role: string;
  personality: string;
  wants: string;
  kit: Kit;
  voice: { lang: string; pitch: number; rate: number };
}

const skin = ['#8d5524', '#c68642', '#e0ac69', '#a86b3c', '#f1c27d'];
const teamKit = (s: CareerState | null, i: number, extra: Partial<Kit> = {}): Kit => {
  const colours = teamColours(s?.teamId ?? 'western');
  return { shirt: colours[0], trousers: colours[1], skin: skin[i % skin.length], cap: colours[0], ...extra };
};
export function teamColours(teamId: string): [string, string] {
  const map: Record<string, [string, string]> = {
    western: ['#0f766e', '#134e4a'], monarchs: ['#0b3d91', '#0a2a5e'], dragons: ['#dc2626', '#1e3a8a'], india: ['#1f4fd1', '#16307a'],
  };
  return map[teamId] ?? ['#1f4fd1', '#16307a'];
}

export const CHARACTERS: Record<CharId, Character> = {
  coach: { id: 'coach', name: 'Anand Varma', role: 'Head coach', personality: 'Calm, data-driven and fair. Hates excuses.', wants: 'Players who follow the plan and own their mistakes.', kit: { shirt: '#111827', trousers: '#111827', skin: '#c68642' }, voice: { lang: 'en-IN', pitch: 0.8, rate: 0.95 } },
  captain: { id: 'captain', name: 'Vikrant Malhotra', role: 'Captain', personality: 'Proud senior pro, protective of his authority.', wants: 'Respect, and one more trophy before he retires.', kit: teamKit(null, 2), voice: { lang: 'en-IN', pitch: 0.75, rate: 1.0 } },
  raghav: { id: 'raghav', name: 'Raghav Iyengar', role: 'Veteran batter', personality: 'Warm, stubborn, the dressing room\'s storyteller.', wants: 'One more season, and to pass on what he knows.', kit: teamKit(null, 3), voice: { lang: 'en-IN', pitch: 0.7, rate: 0.92 } },
  kabir: { id: 'kabir', name: 'Kabir Sethi', role: 'Batter, your age', personality: 'Charming, ambitious, always performing for someone.', wants: 'To be the first name on the team sheet, and the captain one day.', kit: teamKit(null, 0), voice: { lang: 'en-IN', pitch: 0.95, rate: 1.08 } },
  ishaan: { id: 'ishaan', name: 'Ishaan Bhatia', role: 'Young fast bowler', personality: 'Fast, nervous, loyal. Quietly worried about money at home.', wants: 'To make his family proud and pay off his father\'s loan.', kit: teamKit(null, 4), voice: { lang: 'en-IN', pitch: 1.2, rate: 1.1 } },
  priya: { id: 'priya', name: 'Priya Nair', role: 'Journalist, The Cover Drive', personality: 'Sharp and fair, but she wants the story.', wants: 'Exclusives. She remembers who talks to her.', kit: { shirt: '#6b6f78', trousers: '#2a2d33', skin: '#a86b3c', shoes: '#2a2d33' }, voice: { lang: 'en-IN', pitch: 1.25, rate: 1.05 } },
  meera: { id: 'meera', name: 'Meera Kapoor', role: 'Your agent', personality: 'Fast-talking, loyal to her clients, sees money everywhere.', wants: 'Deals, and a client who doesn\'t embarrass her.', kit: { shirt: '#7c2d12', trousers: '#1c1917', skin: '#e0ac69', shoes: '#1c1917' }, voice: { lang: 'en-IN', pitch: 1.2, rate: 1.12 } },
  desai: { id: 'desai', name: 'R. K. Desai', role: 'Chief selector', personality: 'Old-fashioned, values discipline over flair.', wants: 'Players who keep the board out of the newspapers.', kit: { shirt: '#e5e7eb', trousers: '#374151', skin: '#c68642', shoes: '#111111' }, voice: { lang: 'en-IN', pitch: 0.75, rate: 0.9 } },
  fixer: { id: 'fixer', name: 'Unknown caller', role: '???', personality: 'Polite, patient, dangerous.', wants: 'A player who owes him.', kit: { shirt: '#151515', trousers: '#151515', skin: '#c68642', cap: '#0b0b0b', shoes: '#0b0b0b' }, voice: { lang: 'en-GB', pitch: 0.65, rate: 0.9 } },
  acu: { id: 'acu', name: 'Anti-Corruption Unit officer', role: 'Investigator', personality: 'Quiet, thorough, never in a hurry.', wants: 'The truth, and the people behind it.', kit: { shirt: '#1b1b1f', trousers: '#1b1b1f', skin: '#e0ac69', shoes: '#111111' }, voice: { lang: 'en-GB', pitch: 0.85, rate: 0.95 } },
};

export function kitFor(id: CharId, s: CareerState | null, idx = 0): Kit {
  const c = CHARACTERS[id];
  if (['captain', 'raghav', 'kabir', 'ishaan'].includes(id)) return teamKit(s, idx + id.length);
  return c.kit;
}

/** A one-line read of where you stand with someone. */
export function standing(s: CareerState, id: CharId): string {
  const r = s.relationships[id];
  const t = r.trust, p = r.respect;
  if (t >= 40 && p >= 30) return 'Trusts and respects you';
  if (t >= 40) return 'Likes you';
  if (p >= 40) return 'Respects you, keeps his distance';
  if (t <= -30 && p <= -20) return 'Against you';
  if (t <= -30) return 'Doesn\'t trust you';
  if (p <= -30) return 'Not impressed';
  return 'Still making up their mind';
}

// ---------- Dressing-room conversations ----------

export interface Topic {
  id: string;
  label: string;
  available?: (s: CareerState) => boolean;
  talk: (s: CareerState) => { lines: SceneLine[]; effects?: Effects };
}

const remembers = (s: CareerState, id: CharId, text: string) => s.relationships[id].memories.some((m) => m.includes(text));
const sr = (s: CareerState) => (s.stats.balls ? Math.round((s.stats.runs / s.stats.balls) * 100) : 0);

export const TOPICS: Partial<Record<CharId, Topic[]>> = {
  coach: [
    {
      id: 'feedback', label: 'Ask for feedback on your game',
      talk: (s) => {
        const lines: SceneLine[] = [];
        if (!s.stats.matches) lines.push({ who: 'coach', text: 'No matches yet, so no numbers. In the nets, you play too early against slower balls. Wait for it.' });
        else {
          lines.push({ who: 'coach', text: `${s.stats.runs} runs at a strike rate of ${sr(s)}, ${s.stats.wickets} wickets. The numbers don't lie.` });
          lines.push({ who: 'coach', text: sr(s) < 110 ? 'You are getting stuck. Rotate the strike: a defensive push into a gap is still a run.' : 'You score quickly. Now cut out the risky lofted shots when there is a deep fielder there.' });
        }
        if (s.fatigue > 40) lines.push({ who: 'coach', text: 'And you look tired. Sleep is part of the plan.' });
        return { lines, effects: { rel: { coach: { respect: 3 } } } };
      },
    },
    {
      id: 'selection', label: 'Ask about selection',
      talk: (s) => ({
        lines: [
          { who: 'coach', text: s.reputation >= 45 ? 'Your name is being discussed above my level. Keep doing what you are doing.' : 'Selectors watch averages and attitude. Right now you need more of the first, and none of the drama.' },
          ...(remembers(s, 'coach', 'dropping Raghav') ? [{ who: 'coach' as const, text: 'And thank you for being honest about Raghav. That took courage, even if he does not see it that way.' }] : []),
          ...(s.flags.sting ? [{ who: 'coach' as const, text: 'The anti-corruption people told me what you did with that phone call. Selectors notice character as well as runs.' }] : []),
          ...(s.flags.liedToAcu ? [{ who: 'coach' as const, text: 'And the selectors know you lied to the investigators. That will follow you for a long time.' }] : []),
          ...(s.flags.confessed ? [{ who: 'coach' as const, text: 'You took their money and then you came clean. I respect the second part. Nobody will forget the first.' }] : []),
        ],
      }),
    },
    {
      id: 'responsibility', label: 'Tell him you want more responsibility',
      available: (s) => s.stats.matches >= 1,
      talk: (s) => {
        const earned = s.stats.motm > 0 || s.stats.runs >= 60 || s.stats.wickets >= 4;
        return earned
          ? { lines: [{ who: 'coach', text: 'You have earned the right to ask. I will move you up when the match needs it.' }], effects: { rel: { coach: { respect: 6, memory: 'asked for responsibility, and had earned it' } }, confidence: 5 } }
          : { lines: [{ who: 'coach', text: 'Responsibility is earned in the middle, not in this room. Score runs, then ask me again.' }], effects: { rel: { coach: { respect: -4, memory: 'asked for more before earning it' } } } };
      },
    },
  ],
  captain: [
    {
      id: 'role', label: 'Ask where you fit in the side',
      talk: (s) => ({
        lines: [
          { who: 'captain', text: remembers(s, 'captain', 'refused') ? 'Where you fit? Wherever I put you. Maybe learn that first.' : `You bat where the team needs you. Right now that is number ${s.player.role === 'Batter' ? 3 : s.player.role === 'All-rounder' ? 5 : 9}.` },
          ...(s.flags.reportedApproach ? [{ who: 'captain' as const, text: 'One more thing. Reporting that call was the right thing. Some players in my time didn\'t.' }] : []),
        ],
      }),
    },
    {
      id: 'help-juniors', label: 'Offer to help the younger players',
      talk: () => ({ lines: [{ who: 'captain', text: 'Good. Ishaan could use someone his age to talk to. Keep him out of trouble.' }], effects: { rel: { captain: { trust: 6, memory: 'offered to look after the juniors' }, ishaan: { trust: 3 } } } }),
    },
    {
      id: 'banter', label: 'Joke about his old haircut photo',
      talk: (s) => s.relationships.captain.trust >= 10
        ? { lines: [{ who: 'captain', text: 'That photo is a national treasure. Respect your elders.' }, { who: 'narrator', text: 'Half the room laughs. Vikrant is grinning.' }], effects: { rel: { captain: { trust: 4 } } } }
        : { lines: [{ who: 'captain', text: 'Funny. Do the same with the bat on Sunday.' }, { who: 'narrator', text: 'Nobody laughs.' }], effects: { rel: { captain: { respect: -4, memory: 'made a joke at his expense' } } } },
    },
  ],
  raghav: [
    {
      id: 'advice', label: 'Ask how to play the short ball',
      talk: () => ({ lines: [
        { who: 'raghav', text: 'The short one climbs at your chest. Get across, go RIGHT, and LOFT it over square leg, but only if there is no man back there.' },
        { who: 'raghav', text: 'If there is, duck. Leaving a ball is also a shot.' },
      ], effects: { rel: { raghav: { trust: 4, memory: 'asked for advice like a student' } } } }),
    },
    {
      id: 'future', label: 'Ask about his future',
      talk: (s) => ({ lines: remembers(s, 'raghav', 'dropping') ? [{ who: 'raghav', text: 'My future? Ask the coach. I hear you have opinions about it.' }] : [{ who: 'raghav', text: 'One more season. Then I will coach kids in Chennai and tell them about the days I faced real fast bowling.' }, { who: 'raghav', text: 'Don\'t let them rush you, okay? Careers are long and memories are longer.' }],
        effects: remembers(s, 'raghav', 'dropping') ? undefined : { rel: { raghav: { trust: 3 } } } }),
    },
  ],
  kabir: [
    {
      id: 'race-check', label: 'Ask how the runs race is going',
      available: (s) => Boolean(s.flags.runsRace) && s.stats.matches > 0,
      talk: (s) => ({ lines: s.stats.runs >= 40
        ? [{ who: 'kabir', text: `${s.stats.runs} runs? Fine. You're ahead. I'll carry the kit. Don't tell anyone.` }]
        : [{ who: 'kabir', text: `${s.stats.runs} runs so far? Better start stretching your arms. That kit bag is heavy.` }],
        effects: { rel: { kabir: { respect: s.stats.runs >= 40 ? 5 : 0 } } } }),
    },
    {
      id: 'race', label: 'Challenge him to a friendly runs race',
      available: (s) => !s.flags.runsRace,
      talk: () => ({ lines: [{ who: 'kabir', text: 'A runs race? Loser carries the kit for a week. You\'re on.' }, { who: 'narrator', text: 'He grins, but he means it. Kabir hates losing at anything.' }], effects: { rel: { kabir: { respect: 4, memory: 'challenged him to a runs race' } }, flags: { runsRace: true } } }),
    },
    {
      id: 'press', label: 'Ask why he talks to journalists so much',
      talk: (s) => ({ lines: [
        { who: 'kabir', text: 'Because the people who write about you decide who gets picked. You should learn that.' },
        ...(s.relationships.kabir.trust < 0 ? [{ who: 'kabir' as const, text: 'Not that you need my help getting into the papers.' }] : []),
        ...(s.flags.choseMoney ? [{ who: 'kabir' as const, text: 'Saw your face on that gaming app billboard. Bold move. The board is furious, you know.' }] : []),
      ] }),
    },
  ],
  ishaan: [
    {
      id: 'check', label: 'Check how he is doing',
      talk: (s) => ({ lines: s.flags.ishaanTold ? [{ who: 'ishaan', text: 'Same as before. Dad\'s loan, the bank calling. I just bowl faster when I am angry.' }] : [
        { who: 'ishaan', text: 'Honestly? My father took a loan for my academy fees. The bank keeps calling home.' },
        { who: 'ishaan', text: 'Don\'t tell anyone. I don\'t want pity, I want wickets.' },
      ], effects: { rel: { ishaan: { trust: 6, memory: 'listened when he talked about the loan' } }, flags: { ishaanTold: true } } }),
    },
    {
      id: 'bowling', label: 'Ask him to bowl at you in the nets',
      talk: () => ({ lines: [{ who: 'ishaan', text: 'Full and fast at your toes, like the death overs. Ready?' }, { who: 'narrator', text: 'Forty minutes of yorkers. Your timing feels sharper.' }], effects: { confidence: 4, fatigue: 6, rel: { ishaan: { trust: 3 } } } }),
    },
  ],
};

export function lineSpeakerName(who: SceneLine['who'], playerName: string): string {
  if (who === 'narrator') return 'Narrator';
  if (who === 'you') return playerName;
  return CHARACTERS[who].name;
}
