import type { Batter, Bowler } from '@/lib/engine/types';

// Every player, coach and journalist in the game is fictional.
// The nations and their colours are real; the people are not.

export interface Coach {
  name: string;
  nickname: string;
  personality: string;
  egoTrigger: string;
  tactics: string;
  voiceLang: string; // text-to-speech accent
  sledges: string[]; // spoken by the team's enforcer
  pressLines: string[];
}

export interface RivalTeam {
  id: 'sa' | 'eng' | 'aus';
  nation: string;
  short: string;
  colours: { primary: string; secondary: string };
  coach: Coach;
  bowlers: Bowler[];
}

export interface Scenario {
  level: 1 | 2 | 3;
  stage: string;
  rivalId: RivalTeam['id'];
  target: number;
  overs: number; // overs left in the chase
  wicketsInHand: number;
}

export const PLAYER_TEAM = {
  nation: 'India',
  short: 'IND',
  colours: { primary: '#1f4fd1', secondary: '#ff9933' },
  coach: { name: 'Anand Varma', nickname: 'The System', voiceLang: 'en-IN' },
  journalist: { name: 'Priya Nair', outlet: 'The Cover Drive' },
};

export const INDIA_BATTERS: Batter[] = [
  { id: 'you', name: 'You (captain)', role: 'Top-order batter' },
  { id: 'kabir', name: 'Kabir Sethi', role: 'Vice-captain, finisher' },
  { id: 'raghav', name: 'Raghav Iyengar', role: 'The ageing legend' },
  { id: 'tanmay', name: 'Tanmay Kulkarni', role: 'Your best friend in the side' },
  { id: 'ishaan', name: 'Ishaan Bhatia', role: 'Young fast bowler, bats at 11' },
  { id: 'nikhil', name: 'Nikhil Rana', role: 'Replacement batter' },
];

export const RIVALS: Record<RivalTeam['id'], RivalTeam> = {
  sa: {
    id: 'sa',
    nation: 'South Africa',
    short: 'SA',
    colours: { primary: '#007a4d', secondary: '#ffb612' },
    coach: {
      name: 'Andries Lombard',
      nickname: 'Ice Cold',
      personality: 'Patient and unreadable. Never raises his voice.',
      egoTrigger: 'Being rushed or made to look flustered.',
      tactics: 'Dries up the runs with wide yorkers and hard lengths, and waits for the batter to panic.',
      voiceLang: 'en-ZA',
      sledges: [
        'Take your time, captain. The clock is not on your side.',
        'Every dot ball, the asking rate climbs. Feel it?',
        'You look nervous. Good.',
      ],
      pressLines: ['We do not get excited. We get results.'],
    },
    bowlers: [
      { id: 'nkosi', name: 'Thabo Nkosi', type: 'pace', style: 'Right-arm express', kmh: 148, oversLeft: 1, enforcer: true },
      { id: 'steyl', name: 'Jaco Steyl', type: 'pace', style: 'Left-arm fast-medium', kmh: 136, oversLeft: 1 },
      { id: 'mokoena', name: 'Siya Mokoena', type: 'spin', style: 'Leg-spin', kmh: 92, oversLeft: 1 },
      { id: 'pienaar', name: 'Ryno Pienaar', type: 'pace', style: 'Right-arm medium', kmh: 128, oversLeft: 1 },
    ],
  },
  eng: {
    id: 'eng',
    nation: 'England',
    short: 'ENG',
    colours: { primary: '#0b2d6b', secondary: '#c8102e' },
    coach: {
      name: 'Marcus Pell',
      nickname: 'The Showman',
      personality: 'Loud, flashy, loves the cameras and a big gamble.',
      egoTrigger: 'Being ignored, on the field or in the press.',
      tactics: 'Gambles on bouncers and slower balls to make something happen.',
      voiceLang: 'en-GB',
      sledges: [
        'Hope you brought a helmet, mate. Next one is at your head.',
        'Big crowd tonight. Shame they came to watch you fail.',
        'Go on then, have a swing. I dare you.',
      ],
      pressLines: ['Tonight is a show, and we are the headline act.'],
    },
    bowlers: [
      { id: 'fenwick', name: 'Ollie Fenwick', type: 'pace', style: 'Right-arm express', kmh: 150, oversLeft: 1, enforcer: true },
      { id: 'hartley', name: 'Sam Hartley', type: 'pace', style: 'Left-arm swing', kmh: 138, oversLeft: 1 },
      { id: 'croft', name: 'Danny Croft', type: 'spin', style: 'Off-spin', kmh: 86, oversLeft: 1 },
      { id: 'ashdown', name: 'Ben Ashdown', type: 'pace', style: 'Right-arm fast-medium', kmh: 134, oversLeft: 2 },
    ],
  },
  aus: {
    id: 'aus',
    nation: 'Australia',
    short: 'AUS',
    colours: { primary: '#ffcd00', secondary: '#00843d' },
    coach: {
      name: 'Grant Rourke',
      nickname: 'The Professor',
      personality: 'Data-obsessed. Has a laptop full of your weaknesses.',
      egoTrigger: 'Being called predictable.',
      tactics: 'Studies every shot you have played and bowls exactly to your weakest zone.',
      voiceLang: 'en-AU',
      sledges: [
        'The numbers say you miss that one. Want to prove them wrong?',
        'We have watched every ball you have faced this tournament.',
        'Same shot again? The data loves you.',
      ],
      pressLines: ['Cricket is a game of patterns. They have a few.'],
    },
    bowlers: [
      { id: 'calder', name: 'Mitch Calder', type: 'pace', style: 'Right-arm express', kmh: 152, oversLeft: 2, enforcer: true },
      { id: 'bryce', name: 'Lachie Bryce', type: 'pace', style: 'Left-arm fast', kmh: 145, oversLeft: 1 },
      { id: 'kessler', name: 'Tom Kessler', type: 'spin', style: 'Leg-spin', kmh: 95, oversLeft: 1 },
      { id: 'wren', name: 'Josh Wren', type: 'pace', style: 'Right-arm fast-medium', kmh: 138, oversLeft: 1 },
    ],
  },
};

export const SCENARIOS: Scenario[] = [
  { level: 1, stage: 'Group stage', rivalId: 'sa', target: 19, overs: 2, wicketsInHand: 3 },
  { level: 2, stage: 'Semi-final', rivalId: 'eng', target: 24, overs: 2, wicketsInHand: 3 },
  { level: 3, stage: 'Final', rivalId: 'aus', target: 30, overs: 3, wicketsInHand: 3 },
];
