// The RAG knowledge base. Rules are written in our own words, based on the ICC
// men's T20I playing conditions (October 2026), the MCC Laws of Cricket (2026
// edition) and the ICC Anti-Corruption Code. Each entry is one retrievable chunk.

export interface KnowledgeDoc {
  id: string;
  source: 'icc-t20i' | 'mcc-laws' | 'icc-anti-corruption' | 'persona' | 'game';
  title: string;
  text: string;
  url?: string;
}

const ICC_PC = 'https://www.icc-cricket.com/about/cricket/rules-and-regulations/playing-conditions';
const ICC_FIELD = 'https://icc-cricket.com/news/mens-t20i-match-clause-28-the-fielder';
const ICC_ACU = 'https://www.icc-cricket.com/news/icc-anti-corruption-code-for-participants';
const MCC = 'https://www.lords.org/getmedia/72990a68-98cd-4c6e-89ac-a2dce54533ad/Ten-major-changes-to-Laws-for-2026-edition_5.pdf';

export const KNOWLEDGE: KnowledgeDoc[] = [
  {
    id: 'fielding-restrictions', source: 'icc-t20i', url: ICC_FIELD,
    title: 'Fielding restrictions (powerplay and after)',
    text: 'In a men\'s T20I, overs 1 to 6 are the powerplay: at the moment the ball is bowled, no more than two fielders may be outside the 30-yard fielding restriction area. After the powerplay, no more than five fielders may be outside it. If a fielding restriction is broken, the square leg umpire calls and signals a no-ball.',
  },
  {
    id: 'slow-over-rate', source: 'icc-t20i', url: 'https://www.espncricinfo.com/page2/content/story/1295812.html',
    title: 'Slow over-rate fielding penalty',
    text: 'If the fielding side is not ready to start the final over of the innings by the scheduled time, it is allowed only four fielders outside the 30-yard circle, instead of five, for the rest of the innings.',
  },
  {
    id: 'leg-side-behind-square', source: 'mcc-laws', url: MCC,
    title: 'Fielders behind square on the leg side',
    text: 'At the moment of delivery, no more than two fielders, not counting the wicket-keeper, may be behind the popping crease on the leg side. A breach is a no-ball.',
  },
  {
    id: 'stop-clock', source: 'icc-t20i', url: 'https://www.icc-cricket.com/news/stop-clock-set-to-become-a-permanent-fixture-in-white-ball-internationals-from-t20-world-cup-2024',
    title: 'Stop clock between overs',
    text: 'In ODIs and T20Is, a stop clock counts 60 seconds between overs. The fielding side must be ready to start the next over within that time, or face warnings and then a run penalty.',
  },
  {
    id: 'bowler-limits', source: 'icc-t20i', url: ICC_PC,
    title: 'Bowler limits in a T20',
    text: 'In a 20-over innings each bowler may bowl at most four overs. Under the Laws, no bowler may bowl two consecutive overs.',
  },
  {
    id: 'one-bouncer', source: 'icc-t20i', url: ICC_PC,
    title: 'Short-pitched balls in a T20I',
    text: 'In a T20I a bowler may bowl one fast short-pitched ball (a bouncer) per over. A second bouncer in the same over is called a no-ball.',
  },
  {
    id: 'wide', source: 'mcc-laws', url: MCC,
    title: 'Wide ball',
    text: 'The umpire calls a wide when the ball passes too wide of the batter to be hit with a normal cricket stroke. A wide adds one run to the batting side and the ball must be bowled again: it is not one of the six legal balls in the over.',
  },
  {
    id: 'wide-bouncer', source: 'icc-t20i', url: ICC_PC,
    title: 'Bouncer above head height',
    text: 'In limited-overs internationals, a short ball that passes above the batter\'s head height while standing upright is called a wide.',
  },
  {
    id: 'front-foot-no-ball', source: 'mcc-laws', url: MCC,
    title: 'Front-foot no-ball',
    text: 'When the bowler delivers the ball, some part of the front foot must be behind the popping crease. If not, it is a no-ball: one extra run, the ball is bowled again, and the batter cannot be out bowled, caught or LBW from that ball.',
  },
  {
    id: 'free-hit', source: 'icc-t20i', url: ICC_PC,
    title: 'Free hit',
    text: 'In white-ball internationals, the delivery after any no-ball is a free hit. On a free hit the batter cannot be out bowled, caught, LBW or stumped, but can still be run out. If the free hit is itself a wide or a no-ball, the next ball is also a free hit.',
  },
  {
    id: 'lbw', source: 'mcc-laws', url: MCC,
    title: 'Leg before wicket (LBW)',
    text: 'A batter is out LBW when the ball would have hit the stumps after hitting the pad. The batter cannot be out LBW if the ball pitched outside the line of leg stump. Ball-tracking in DRS shows where the ball pitched, where it hit the pad and whether it would have hit the stumps.',
  },
  {
    id: 'drs', source: 'icc-t20i', url: ICC_PC,
    title: 'Decision Review System (DRS)',
    text: 'A batter given out can ask for the on-field decision to be reviewed by the third umpire using replays and ball-tracking. If the review shows the decision was wrong, it is overturned and the team keeps the review. If the decision stands, the team loses that review. (In this game, you start each match with one review.)',
  },
  {
    id: 'boundary-catch', source: 'mcc-laws', url: MCC,
    title: 'Boundary catches (2026 Law)',
    text: 'Under the 2026 Laws of Cricket, the "bunny hop" boundary catch is no longer allowed. To complete a legal catch near the rope, a fielder who first touches the ball must stay grounded inside the boundary for the rest of the delivery.',
  },
  {
    id: 'super-over', source: 'icc-t20i', url: ICC_PC,
    title: 'Super Over',
    text: 'If a T20I ends in a tie, the result is decided by a Super Over: each side bats one over with two wickets. The team with more runs in its Super Over wins.',
  },
  {
    id: 'acu-offences', source: 'icc-anti-corruption', url: ICC_ACU,
    title: 'Anti-Corruption Code: the offences',
    text: 'Under the ICC Anti-Corruption Code it is an offence to fix a match or part of a match (spot-fixing), to bet on cricket, to misuse inside information, to fail to report an approach or corrupt conduct to the Anti-Corruption Unit, and to fail to cooperate with an investigation.',
  },
  {
    id: 'acu-report', source: 'icc-anti-corruption', url: ICC_ACU,
    title: 'The duty to report an approach',
    text: 'Any player who is approached to fix, or who learns of an approach to a teammate, must report it to the Anti-Corruption Unit without delay. Failing to report is an offence on its own, even if the player never fixed anything. Players have been banned for years only for reporting late.',
  },
  {
    id: 'acu-sanctions', source: 'icc-anti-corruption', url: 'https://www.outlookindia.com/sports/cricket/match-fixing-at-t20-world-cup-2024-icc-warns-teams-against-potential-corrupt-approach-fromformerplayer',
    title: 'Anti-Corruption Code: sanctions',
    text: 'The most serious breaches of the Anti-Corruption Code carry a life ban from all cricket. In some countries, criminal sanctions can apply too.',
  },
  {
    id: 'game-skill', source: 'game',
    title: 'How batting works in Captain\'s Call',
    text: 'Every result off the bat depends only on the player\'s timing, shot direction and choice of a lofted or ground shot, against the delivery and the field. Faster bowlers give a smaller timing window. A slower ball looks fast early and then arrives late. The bowler\'s execution (a front-foot no-ball, a ball drifting too wide) uses a seeded roll.',
  },
];

export function docById(id: string): KnowledgeDoc | undefined {
  return KNOWLEDGE.find((d) => d.id === id);
}
