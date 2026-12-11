// Behind-the-scenes story: two-option Crossroads choices and their effects.
// The AI rewrites the wording of each card in the voice of the characters
// (see /api/story); the effects below are fixed rules, so the AI can shape the
// story but never hand out unfair rewards.

export interface Meters {
  chemistry: number; // dressing-room chemistry
  image: number; // public image (crowd and press)
  grudge: number; // how much the rivals want to beat you
}

export interface StoryFlags {
  battingOrder: 'legend-first' | 'friend-first';
  reportedApproach?: boolean;
  flaggedTell?: boolean;
  toldInvestigators?: boolean;
  playedInjured?: boolean;
  celebratedInFace?: boolean;
  droppedFriend?: boolean;
}

export interface Choice {
  label: string;
  effect: Partial<Meters>;
  flags?: Partial<StoryFlags>;
  outcome: string; // what happens next, shown after the choice
}

export interface StoryCard {
  id: string;
  level: 1 | 2 | 3;
  when: 'pre' | 'mid' | 'post';
  place: string;
  speaker: string;
  title: string;
  situation: string;
  a: Choice;
  b: Choice;
  /** Only show the card if this returns true. */
  showIf?: (f: StoryFlags) => boolean;
}

export const STORY: StoryCard[] = [
  // ---- Level 1: Group stage vs South Africa ----
  {
    id: 'batting-order', level: 1, when: 'pre', place: 'Dressing room', speaker: 'Kabir Sethi (vice-captain)',
    title: 'Who goes in next?',
    situation: 'Raghav Iyengar, the legend, wants to bat next. Kabir, your vice-captain, says the legend is past it and wants your best friend Tanmay up the order instead. The whole dressing room is watching you.',
    a: { label: 'Back the legend', effect: { chemistry: 1 }, flags: { battingOrder: 'legend-first' }, outcome: 'Raghav nods and pads up. Kabir goes quiet and stares at his phone.' },
    b: { label: 'Back the vice-captain', effect: { chemistry: -1, image: 1 }, flags: { battingOrder: 'friend-first' }, outcome: 'Tanmay pads up. Raghav throws his gloves into his kit bag. The press will hear about this.' },
  },
  {
    id: 'sledge-1', level: 1, when: 'mid', place: 'Mid-pitch', speaker: 'Thabo Nkosi (South Africa)',
    title: 'The sledge',
    situation: 'Before the final over, the South African quick walks right up to you. "You look nervous, captain. Good." The stump mic picks up every word.',
    a: { label: 'Bite back', effect: { grudge: 1, image: 1 }, outcome: 'The crowd roars. Nkosi is fuming, and an angry fast bowler makes mistakes.' },
    b: { label: 'Stay silent and focus', effect: { chemistry: 1 }, outcome: 'You turn away and take guard. Kabir taps your gloves: "That\'s our captain."' },
  },
  {
    id: 'celebration-1', level: 1, when: 'post', place: 'On the field', speaker: 'The crowd',
    title: 'The winning runs',
    situation: 'You have just won it off the bowler who sledged you. He is standing right in front of you.',
    a: { label: 'Celebrate in his face', effect: { grudge: 1, image: -1 }, flags: { celebratedInFace: true }, outcome: 'The clip goes viral. Every rival team has now seen it.' },
    b: { label: 'Shake his hand', effect: { image: 1, chemistry: 1 }, outcome: 'Priya Nair\'s headline: "Captain with class."' },
  },

  // ---- Level 2: Semi-final vs England ----
  {
    id: 'approach', level: 2, when: 'pre', place: 'Team hotel lobby', speaker: 'Ishaan Bhatia (young quick)',
    title: 'The approach',
    situation: 'Ishaan comes to your room, shaking. A stranger in the lobby offered him money to bowl one no-ball in the 3rd over of the semi-final. He begs you not to tell anyone: "I said no. Please, it will finish my career before it starts."',
    a: { label: 'Report it to the anti-corruption unit now', effect: { chemistry: -1 }, flags: { reportedApproach: true }, outcome: 'You call the team\'s anti-corruption officer that night. Ishaan won\'t look at you at breakfast, but the code says an approach must be reported without delay.' },
    b: { label: 'Keep quiet to protect him', effect: { chemistry: 1 }, flags: { reportedApproach: false }, outcome: 'Ishaan hugs you. Under the real code, failing to report an approach is an offence in itself, even if nothing was fixed.' },
  },
  {
    id: 'tell', level: 2, when: 'pre', place: 'Innings break', speaker: 'Coach Anand Varma',
    title: 'The tell',
    situation: 'England batted first. In the 3rd over, Ishaan bowled a no-ball, exactly where the stranger asked. Coach Varma frowns at the replay: "Probably nothing. Shall we just move on?"',
    showIf: (f) => f.reportedApproach === false,
    a: { label: 'Flag it to the anti-corruption officer', effect: { chemistry: -1 }, flags: { flaggedTell: true }, outcome: 'You finally speak up. It is late, but it is not silence.' },
    b: { label: 'Look away', effect: {}, flags: { flaggedTell: false }, outcome: 'You say nothing. The replay stays on loop in your head.' },
  },
  {
    id: 'selection', level: 2, when: 'pre', place: 'Selection meeting', speaker: 'Coach Anand Varma',
    title: 'Drop your best friend?',
    situation: 'The coach\'s data says Tanmay should be dropped for the semi-final. "Numbers don\'t lie, captain." Tanmay is your oldest friend in the team.',
    a: { label: 'Agree with the coach', effect: { chemistry: -1, image: 1 }, flags: { droppedFriend: true }, outcome: 'Tanmay finds out from the team sheet. He does not speak to you all day.' },
    b: { label: 'Fight for your friend', effect: { chemistry: 1, image: -1 }, flags: { droppedFriend: false }, outcome: 'Tanmay plays. The coach tells the press he was "overruled". Awkward.' },
  },
  {
    id: 'sledge-2', level: 2, when: 'mid', place: 'Mid-pitch', speaker: 'Ollie Fenwick (England)',
    title: 'The Showman\'s enforcer',
    situation: '"Hope you brought a helmet, mate. Next one is at your head." Fenwick says it loud enough for the stump mic and grins at the camera.',
    a: { label: 'Bite back', effect: { grudge: 1, image: 1 }, outcome: 'You point at the scoreboard. Fenwick charges in angrier than ever.' },
    b: { label: 'Stay silent and focus', effect: { chemistry: 1 }, outcome: 'You just smile. It drives him mad more than any words could.' },
  },
  {
    id: 'press-2', level: 2, when: 'post', place: 'Press conference', speaker: 'Priya Nair, The Cover Drive',
    title: 'The rift question',
    situation: '"Captain, there are reports of a rift in your dressing room. Is the team falling apart before the final?"',
    a: { label: 'Deny everything', effect: { image: -1 }, outcome: 'Within an hour, a "source close to the team" contradicts you.' },
    b: { label: 'Admit it and own it', effect: { image: 1, chemistry: 1 }, outcome: '"We argue because we care." The quote leads every back page.' },
  },

  // ---- Level 3: Final vs Australia ----
  {
    id: 'investigation', level: 3, when: 'pre', place: 'Team hotel, the morning of the final', speaker: 'ICC anti-corruption officers',
    title: 'The investigation',
    situation: 'Anti-corruption officers want to speak to the squad about the semi-final no-ball. They ask you directly: did anyone report an approach?',
    showIf: (f) => f.reportedApproach === false,
    a: { label: 'Tell them everything', effect: { chemistry: -1, image: 1 }, flags: { toldInvestigators: true }, outcome: 'You tell them about the approach and that you stayed quiet. You will face a hearing after the final, but you told the truth.' },
    b: { label: 'Stand by your silence', effect: { chemistry: 1 }, flags: { toldInvestigators: false }, outcome: 'You say nothing. The officers take notes and leave. The investigation will not stop because of a trophy.' },
  },
  {
    id: 'physio', level: 3, when: 'pre', place: 'Physio room', speaker: 'Team physio',
    title: 'The hidden injury',
    situation: 'Ishaan, your fastest bowler, has been hiding a sore hamstring. He is desperate to play the final. Playing him could win you the final, or break him.',
    a: { label: 'Play him', effect: { chemistry: 1 }, flags: { playedInjured: true }, outcome: 'Ishaan pulls up in his third over. Australia cash in: your target goes up by 5, and he cannot bat.' },
    b: { label: 'Rest him', effect: { image: 1 }, flags: { playedInjured: false }, outcome: 'His replacement goes for a few: your target goes up by 2. But Ishaan will be fit for years.' },
  },
  {
    id: 'sledge-3', level: 3, when: 'mid', place: 'Mid-pitch', speaker: 'Mitch Calder (Australia)',
    title: 'The Professor\'s data',
    situation: '"The numbers say you miss the yorker. Want to prove them wrong?" Calder taps his temple and walks back to his mark.',
    a: { label: 'Bite back', effect: { grudge: 1, image: 1 }, outcome: '"Bowl it then." The final over has become personal.' },
    b: { label: 'Stay silent and focus', effect: { chemistry: 1 }, outcome: 'You breathe, check the field, and take guard.' },
  },
];

/**
 * Index of the next card to show, from `from` onwards. Conditions are checked when a
 * card comes up, because a card can depend on the choice made just before it
 * (e.g. "The tell" only appears if you kept quiet about the approach).
 */
export function nextVisibleCard(cards: StoryCard[], from: number, f: StoryFlags): number {
  for (let i = from; i < cards.length; i++) if (!cards[i].showIf || cards[i].showIf!(f)) return i;
  return -1;
}

export const START_METERS: Meters = { chemistry: 0, image: 0, grudge: 0 };

export function applyChoice(m: Meters, c: Choice): Meters {
  return {
    chemistry: m.chemistry + (c.effect.chemistry ?? 0),
    image: m.image + (c.effect.image ?? 0),
    grudge: m.grudge + (c.effect.grudge ?? 0),
  };
}

export function cardsFor(level: 1 | 2 | 3, when: StoryCard['when'], flags: StoryFlags): StoryCard[] {
  return STORY.filter((c) => c.level === level && c.when === when && (!c.showIf || c.showIf(flags)));
}

export interface Ending {
  id: 'united' | 'broken' | 'villain' | 'revenge' | 'knocked-out';
  title: string;
  text: string;
}

export function ending(wonFinal: boolean, reachedFinal: boolean, m: Meters, f: StoryFlags): Ending {
  const hidFixing = f.reportedApproach === false && f.flaggedTell !== true && f.toldInvestigators !== true;
  if (!reachedFinal) {
    return { id: 'knocked-out', title: 'Knocked out', text: 'The flight home is silent. Priya Nair writes that this team had the talent but not the nerve. Play again to change the story.' };
  }
  if (!wonFinal) {
    return {
      id: 'revenge', title: 'Runner-up, swearing revenge',
      text: hidFixing
        ? 'You lose the final, and the anti-corruption hearing is still ahead of you. Silence has a price. You promise yourself the next World Cup will be different.'
        : 'So close. Australia lift the cup, and you stand on the outfield with your team. Four years from now, you swear, it will be you.',
    };
  }
  if (hidFixing) {
    return { id: 'villain', title: 'Champion as the villain', text: 'You lift the cup, but a week later the anti-corruption charge lands: you knew about an approach and stayed silent. Under the real code, that alone is an offence. The trophy photo now runs next to the word "banned".' };
  }
  if (m.chemistry < 0 || m.image < 0) {
    return { id: 'broken', title: 'Champion with a broken dressing room', text: 'You win the World Cup, but half the squad skips the celebration. Kabir announces he wants the captaincy. Winning was the easy part.' };
  }
  return { id: 'united', title: 'Champion with a united team', text: 'You lift the cup with every one of them: the legend, the hothead, your best friend. Priya Nair\'s headline: "Built on trust."' };
}
