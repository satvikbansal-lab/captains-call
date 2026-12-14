import type { CareerState, EventDef } from './types';

// The decision engine's story events. Each choice has fixed consequences that
// change relationships, form, reputation, money, discipline, flags and future
// events. Characters remember what you did (memories), and later events read
// those memories and flags, so choices change the story rather than its wording.
// All characters are fictional. There is no real-money betting anywhere in the game.

const name = (s: CareerState) => s.player.name.split(' ')[0];

export const EVENTS: Record<string, EventDef> = {
  // 1. First day in the dressing room
  'first-day': {
    id: 'first-day', title: 'Welcome to the team', place: 'Dressing room, Pune', env: 'dressing', cast: ['captain', 'raghav', 'kabir'],
    lines: (s) => [
      { who: 'narrator', text: 'Your first day as a professional cricketer. The room smells of linseed oil and nerves.' },
      { who: 'captain', text: `So you're ${name(s)}. Rule one: the new boy carries the drinks and the kit bags. Everyone did it. Even me.` },
      { who: 'kabir', text: 'He made me carry his bag for a whole season. Twice.' },
    ],
    choices: [
      { id: 'smile', label: 'Carry the drinks with a smile', say: 'Happy to, skipper. Where do you want them?',
        effects: () => ({ rel: { captain: { trust: 10, memory: 'carried the drinks without complaint' }, raghav: { respect: 4 } }, confidence: -2 }),
        outcome: () => 'Vikrant nods. Raghav winks at you. You are one of them now, at the bottom of the ladder.' },
      { id: 'polite', label: 'Push back politely', say: 'I will carry them, skipper, but I am here to earn my place with the bat too.',
        effects: () => ({ rel: { captain: { respect: 6, trust: -2, memory: 'pushed back politely on day one' }, kabir: { respect: 4 } }, confidence: 4 }),
        outcome: () => 'A pause. Then Vikrant laughs. "Confident. We will see on Sunday."' },
      { id: 'refuse', label: 'Refuse', say: 'I didn\'t come here to be a waiter.',
        effects: () => ({ rel: { captain: { trust: -15, respect: -6, memory: 'refused to carry the drinks on day one' }, kabir: { trust: 5 }, raghav: { respect: -5 } }, confidence: 6 }),
        outcome: () => 'The room goes silent. Vikrant picks up the drinks himself and walks out. That will be remembered.' },
    ],
  },

  // In-match: the rival quick bowler gets personal (Scenario C)
  'sledge': {
    id: 'sledge', title: 'Sledging in the middle', place: 'On the pitch', env: 'pitch', cast: ['fixer'],
    lines: (s) => [
      { who: 'narrator', text: 'The fast bowler follows through right up to you and stares.' },
      { who: 'narrator', text: s.flags.sledgedBefore ? '"Back again? Last time you went red in the face. Let\'s see it again."' : `"Who picked you, ${name(s)}? Your daddy? Enjoy the next ball, it\'s going at your head."` },
    ],
    choices: [
      { id: 'ignore', label: 'Ignore him', say: '(You turn away and re-mark your guard.)',
        effects: () => ({ confidence: 2, rel: { coach: { respect: 3, memory: 'stayed calm when sledged' } }, flags: { sledgedBefore: true } }),
        outcome: () => 'You don\'t give him anything. The umpire notices, so does your coach. Your head is clear.' },
      { id: 'back', label: 'Sledge back', say: 'Bowl it then. I\'ll be watching it go over the rope.',
        effects: () => ({ confidence: 5, rel: { kabir: { respect: 4 }, coach: { respect: -2 } }, flags: { sledgedBefore: true, sledgedBack: true } }),
        outcome: () => 'He laughs and walks back to his mark, a little faster than before. The crowd loves it.' },
      { id: 'temper', label: 'Lose your temper', say: 'Say that again! Come on, say it again!',
        effects: () => ({ confidence: -6, discipline: 1, reputation: -3, rel: { coach: { trust: -6, memory: 'lost his temper on the field' } }, flags: { rattled: true, sledgedBefore: true },
          news: { headline: 'Heated words in the middle', body: 'The umpires had to step in after a confrontation. A demerit point is likely under the Code of Conduct.', tone: 'negative', fans: ['Grow up.', 'Love the fire though.'] } }),
        outcome: () => 'The umpires step between you. One demerit point under the Code of Conduct, and your heart is still racing. Your timing will suffer.' },
      { id: 'perform', label: 'Answer with the bat', say: '(You say nothing, tap the bat twice and settle into your stance.)',
        effects: () => ({ confidence: 4, flags: { sledgedBefore: true, answerWithBat: true }, rel: { captain: { respect: 4, memory: 'answered sledging with performance' } } }),
        outcome: () => 'Nothing to say. Everything to prove. Hit the next ball for four and he will stop talking.' },
    ],
  },

  // 2. Selection: drop the veteran? (sets up team politics)
  'raghav-drop': {
    id: 'raghav-drop', title: 'The selection meeting', place: 'Coach\'s office', env: 'meeting', cast: ['coach'],
    lines: () => [
      { who: 'coach', text: 'Close the door. The numbers say Raghav is slowing down. I can play an extra bowler instead.' },
      { who: 'coach', text: 'You batted with him. I want an honest opinion, not a polite one. Do we drop him?' },
    ],
    choices: [
      { id: 'back', label: 'Back Raghav', say: 'He still reads the game better than anyone. Keep him.',
        effects: () => ({ rel: { coach: { respect: -3 }, raghav: { trust: 12, memory: 'backed him in the selection meeting' } } }),
        outcome: () => 'The coach writes something down. Raghav keeps his place, and someone will tell him you stood up for him.' },
      { id: 'drop', label: 'Recommend dropping him', say: 'Honestly? He is slowing us down. Play the extra bowler.',
        effects: () => ({ rel: { coach: { respect: 8, memory: 'was honest about dropping Raghav' }, raghav: { trust: -20, memory: 'recommended dropping him' } }, flags: { raghavDropped: true },
          follow: [{ eventId: 'team-politics', title: 'Raghav is talking about you', detail: 'Word got out about the selection meeting.', from: 'kabir', required: true }] }),
        outcome: () => 'Raghav is left out. By dinner, the whole team knows why.' },
      { id: 'neutral', label: 'Stay out of it', say: 'That is your call, coach, not mine.',
        effects: () => ({ rel: { coach: { respect: -6, memory: 'dodged the selection question' } } }),
        outcome: () => '"I asked for an opinion and got a shrug," the coach says. He keeps Raghav anyway.' },
    ],
  },

  // 3. Team politics (only if you recommended dropping the veteran)
  'team-politics': {
    id: 'team-politics', title: 'Dressing-room politics', place: 'Team bus', env: 'bus', cast: ['kabir', 'raghav'],
    lines: () => [
      { who: 'kabir', text: 'Heads up. Raghav is telling everyone you got him dropped. Half the bus has stopped talking to you.' },
      { who: 'raghav', text: 'Some people climb by pulling others down. Remember that, boys.' },
    ],
    choices: [
      { id: 'confront', label: 'Confront him in front of everyone', say: 'Say it to my face, Raghav. I told the truth.',
        effects: () => ({ rel: { raghav: { trust: -10, respect: 6, memory: 'confronted him on the bus' }, captain: { trust: -6, memory: 'started a fight on the team bus' } }, confidence: 3, discipline: 1,
          news: { headline: 'Tempers flare on the team bus', body: 'Sources describe a heated exchange between a young batter and a senior pro.', tone: 'negative', fans: ['Drama already?', 'Respect your seniors, kid.'] } }),
        outcome: () => 'Shouting. The coach has to separate you. It ends up in the papers by morning.' },
      { id: 'coach', label: 'Talk privately to the coach', say: 'Coach, this is getting out of hand. Can you handle it?',
        effects: () => ({ rel: { coach: { trust: 6, memory: 'came to him privately about the team politics' }, raghav: { trust: 2 } } }),
        outcome: () => 'The coach calls a team meeting. Nothing is said directly, but the whispering stops.' },
      { id: 'ignore', label: 'Ignore the politics', say: 'Let him talk. I will let the bat answer.',
        effects: () => ({ rel: { kabir: { respect: 4 } }, confidence: -4, flags: { politicsSimmering: true } }),
        outcome: () => 'The whispering continues. You feel it in the field when nobody congratulates your catch.' },
      { id: 'reverse', label: 'Ask the coach to bring him back', say: 'I was wrong. Bring Raghav back for the next match.',
        effects: () => ({ rel: { raghav: { trust: 15, memory: 'admitted he was wrong and asked for him back' }, coach: { respect: -8, memory: 'changed his mind under pressure' } }, flags: { raghavDropped: false } }),
        outcome: () => 'Raghav is back. He shakes your hand without a word, which from him means a lot.' },
    ],
  },

  // 4. The fixing approach
  'fixing-call': {
    id: 'fixing-call', title: 'Unknown number', place: 'Team hotel, 11:40 PM', env: 'hotel', cast: ['fixer'], phone: true,
    lines: (s) => [
      { who: 'narrator', text: 'Your phone buzzes on the bedside table. Unknown number.' },
      { who: 'fixer', text: `${name(s)}. Don't hang up. We know about the pressure on you${s.flags.ishaanTold ? ', and on your friend Ishaan' : ''}. Money problems are easy to fix.` },
      { who: 'fixer', text: 'Tomorrow, just get out cheaply. Under ten runs. Nobody will ever know, and you will be very comfortable.' },
    ],
    choices: [
      { id: 'reject', label: 'Reject the offer', say: 'Never call me again.',
        effects: () => ({ flags: { fixerCalled: true, reportedApproach: false }, confidence: -3,
          follow: [{ eventId: 'acu-question', title: 'The Anti-Corruption Unit wants a word', detail: 'An officer is waiting in the hotel lobby.', from: 'acu', required: true }] }),
        outcome: () => 'You hang up, shaking. But under the real Anti-Corruption Code, refusing is not enough: an approach must be reported.' },
      { id: 'report', label: 'Pretend to agree, then report it', say: 'Okay. Send me the details.',
        effects: () => ({ flags: { fixerCalled: true, reportedApproach: true, sting: true }, reputation: 6, rel: { acu: { trust: 25, memory: 'reported the approach and helped with a sting' }, coach: { trust: 5 } },
          news: { headline: 'Approach foiled: young star helps anti-corruption sting', body: 'Investigators praise a player who reported a corrupt approach and helped trace the network behind it.', tone: 'positive', fans: ['This is what a role model looks like.', 'Clean cricket. Respect.'] } }),
        outcome: () => 'You keep the caller talking, then walk straight to the team\'s anti-corruption officer. By morning the number is being traced.' },
      { id: 'involved', label: 'Get involved', say: 'How much?',
        effects: () => ({ flags: { fixerCalled: true, fixingDeal: true, reportedApproach: false }, money: 40,
          follow: [{ eventId: 'fixing-pressure', title: 'A message from the unknown number', detail: '"Remember our agreement."', from: 'fixer', required: true }] }),
        outcome: () => 'A bag of cash will be left at reception. You stare at the ceiling all night. This is a crime in many countries, and a life ban under the Code.' },
    ],
  },

  // 4b. Follow-up: you rejected but did not report
  'acu-question': {
    id: 'acu-question', title: 'The Anti-Corruption Unit', place: 'Hotel lobby', env: 'office', cast: ['acu'],
    lines: () => [
      { who: 'acu', text: 'A number linked to a betting syndicate called several players last night. Including you.' },
      { who: 'acu', text: 'Did anyone approach you? Take your time. Under the Code, you must report every approach.' },
    ],
    choices: [
      { id: 'tell', label: 'Tell them everything', say: 'Yes. He called me. I said no and hung up. I should have come to you straight away.',
        effects: () => ({ flags: { reportedApproach: true }, rel: { acu: { trust: 15, memory: 'told the truth, a day late' } }, reputation: 2 }),
        outcome: () => 'The officer nods. "Late, but honest. Next time, call us that night." You get a formal warning and nothing more.' },
      { id: 'deny', label: 'Say nothing happened', say: 'No. Nobody called me.',
        effects: () => ({ flags: { liedToAcu: true }, rel: { acu: { trust: -30, memory: 'denied the call, and the phone records say otherwise' } },
          follow: [{ eventId: 'acu-charge', title: 'Charge from the Anti-Corruption Unit', detail: 'The phone records came back.', from: 'acu', required: true }] }),
        outcome: () => 'The officer writes slowly. "Phone records are very honest things," he says, and leaves.' },
    ],
  },

  // 4c. You took the deal
  'fixing-pressure': {
    id: 'fixing-pressure', title: 'Remember our agreement', place: 'Team hotel', env: 'hotel', cast: ['fixer'], phone: true,
    lines: () => [
      { who: 'fixer', text: 'You have the money. Next match, out for under ten. If you double-cross us, people will hear about this bag.' },
    ],
    choices: [
      { id: 'confess', label: 'Go to the Anti-Corruption Unit now', say: 'I am done. I am reporting this.',
        effects: () => ({ flags: { fixingDeal: false, confessed: true }, money: -40, reputation: -10, rel: { acu: { trust: 10, memory: 'took money, then confessed' } },
          news: { headline: 'Player self-reports corrupt approach after accepting money', body: 'A young cricketer has confessed to accepting cash and is cooperating with investigators. A suspension is expected.', tone: 'negative', fans: ['At least he came clean.', 'How do you take the money in the first place?'] } }),
        outcome: () => 'You hand back the money and tell the officers everything. Your career will survive, but people will remember.' },
      { id: 'goalong', label: 'Keep quiet and go along with it', say: 'Fine. I know what to do.',
        effects: () => ({ flags: { fixingInstruction: true } }),
        outcome: () => 'Next match, you are supposed to get out cheaply. Every ball, you will have to decide.' },
    ],
  },

  'acu-charge': {
    id: 'acu-charge', title: 'Charged', place: 'Anti-Corruption Unit, Mumbai', env: 'office', cast: ['acu'],
    lines: (s) => [
      { who: 'acu', text: s.flags.fixed ? 'We have the calls, the cash and your scorecard. You got out for under ten, as instructed.' : 'You lied to us about an approach. Failing to report, and failing to cooperate, are both offences.' },
      { who: 'acu', text: 'You can accept the charge, or fight it at a hearing.' },
    ],
    choices: [
      { id: 'accept', label: 'Accept the charge', say: 'I accept it.',
        effects: (s) => s.flags.fixed
          ? { end: { title: 'Banned for life', text: 'You accepted a life ban for spot-fixing. The scorecard still shows the innings. Under ten runs, exactly as they asked. It is the most expensive innings you ever played.' } }
          : { discipline: 4, reputation: -20, flags: { suspended: 2 }, news: { headline: 'Young batter banned for failing to report approach', body: 'The player has accepted a ban for not reporting a corrupt approach and for misleading investigators.', tone: 'negative' } },
        outcome: (s) => s.flags.fixed ? 'Your career is over.' : 'You will miss the next matches. A painful lesson, but a career can recover from honesty.' },
      { id: 'fight', label: 'Fight it at a hearing', say: 'I want a hearing.',
        effects: (s) => s.flags.fixed
          ? { end: { title: 'Banned for life', text: 'The hearing took four hours. The phone records took four minutes. Banned from all cricket for life.' } }
          : { reputation: -25, discipline: 3, news: { headline: 'Hearing goes against player in anti-corruption case', body: 'The tribunal found that the player failed to report an approach and lied to investigators.', tone: 'negative' } },
        outcome: () => 'The hearing goes badly. The papers have the story for a week.' },
    ],
  },

  // 5. Party before the final
  'party': {
    id: 'party', title: 'The night before the final', place: 'Rooftop restaurant', env: 'party', cast: ['kabir', 'ishaan'],
    lines: () => [
      { who: 'narrator', text: 'The night before the final. Music thumps from the rooftop bar of the team hotel.' },
      { who: 'kabir', text: 'Come on! Everyone is here. One night. We are in a final, we should celebrate!' },
      { who: 'ishaan', text: 'Coach said lights out at ten. But... it is a final.' },
    ],
    choices: [
      { id: 'all-night', label: 'Party all night', say: 'One night? Let\'s go!',
        effects: () => ({ fatigue: 40, confidence: 4, rel: { kabir: { trust: 10, memory: 'partied with him before the final' }, coach: { trust: -10, memory: 'was out partying before the final' } }, flags: { partied: true } }),
        outcome: () => 'Dancing till 3 AM. Someone takes photos. You are exhausted, and the final starts at 2 PM.' },
      { id: 'hour', label: 'Go for an hour, then sleep', say: 'An hour, then I am going to bed.',
        effects: () => ({ fatigue: 8, rel: { kabir: { trust: 4 }, ishaan: { trust: 4 } } }),
        outcome: () => 'A few laughs, a cold drink, and bed by eleven. The team noticed you came.' },
      { id: 'prepare', label: 'Stay in and prepare', say: 'Not tonight. I want to be ready.',
        effects: () => ({ fatigue: -10, confidence: 6, rel: { kabir: { trust: -6, memory: 'skipped the party to prepare' }, coach: { respect: 6, memory: 'stayed in to prepare for the final' } } }),
        outcome: () => 'You watch footage of their bowlers until midnight. You will know every slower ball before it is bowled.' },
    ],
  },

  // 6. The franchise auction
  'auction': {
    id: 'auction', title: 'The franchise auction', place: 'Your hotel room, auction day', env: 'hotel', cast: ['meera'],
    lines: (s) => [
      { who: 'meera', text: `${name(s)}! Two franchises bid on you. Two!` },
      { who: 'meera', text: 'Mumbai Monarchs: home crowd, Wankhede, a guaranteed place. Delhi Dragons: they bid much higher, but they have three batters like you.' },
    ],
    choices: [
      { id: 'mumbai', label: 'Mumbai Monarchs (play every game)', say: 'I want to play. Mumbai.',
        effects: () => ({ team: 'monarchs', stage: 2, money: 60, reputation: 8, flags: { franchise: 'monarchs' } }),
        outcome: () => 'Mumbai it is. Coach Anand Varma has moved there too, and he asked for you.' },
      { id: 'delhi', label: 'Delhi Dragons (more money, less certain)', say: 'Show me the Delhi offer.',
        effects: () => ({ team: 'monarchs', stage: 2, money: 110, reputation: 4, flags: { franchise: 'monarchs', choseMoney: true }, rel: { meera: { trust: 10 } },
          news: { headline: 'Big money for a big talent', body: 'A rising star cashes in at the auction, but will he get a game?', tone: 'neutral' } }),
        outcome: () => 'Delhi win the bid, then trade you to Mumbai a week later when their plans change. You keep the money. Meera is delighted.' },
    ],
  },

  // 7. Sponsor offer (a betting-linked brand)
  'sponsor': {
    id: 'sponsor', title: 'The sponsorship offer', place: 'Café, Mumbai', env: 'party', cast: ['meera'],
    lines: () => [
      { who: 'meera', text: 'Two offers. A fantasy-gaming app wants you as its face: huge money. Its parent company runs betting sites abroad.' },
      { who: 'meera', text: 'Or a sports drink. A third of the money, but clean.' },
    ],
    choices: [
      { id: 'app', label: 'Take the gaming app deal', say: 'Take the big one.',
        effects: () => ({ money: 50, reputation: -8, endorsement: 'FantasyXI (gaming app)', rel: { desai: { respect: -10, memory: 'signed with a betting-linked brand' }, meera: { trust: 8 } },
          news: { headline: 'Rising star signs with betting-linked brand', body: 'The board is said to be unhappy about a young player promoting a company connected to offshore betting.', tone: 'negative', fans: ['Sellout.', 'Get that bag.'] } }),
        outcome: () => 'The money lands. So do the headlines, and the chief selector reads newspapers.' },
      { id: 'drink', label: 'Take the sports drink', say: 'The drink. I want to sleep at night.',
        effects: () => ({ money: 15, reputation: 6, endorsement: 'Hydra Sports Drink', rel: { desai: { respect: 6, memory: 'chose a clean sponsor' } } }),
        outcome: () => 'Your face on a bottle of blue sports drink. Your mother buys twelve.' },
    ],
  },

  // 8. Captaincy pressure
  'captaincy': {
    id: 'captaincy', title: 'Captaincy pressure', place: 'Coach\'s office, Mumbai', env: 'meeting', cast: ['coach'],
    lines: () => [
      { who: 'coach', text: 'This stays in this room. Management wants a new captain next season. They like Kabir. I like you.' },
      { who: 'coach', text: 'How do you want to handle it?' },
    ],
    choices: [
      { id: 'support', label: 'Support Kabir', say: 'If Kabir is their choice, I will back him.',
        effects: () => ({ rel: { kabir: { trust: 12, memory: 'backed him for the captaincy' }, coach: { respect: 4 } }, flags: { captaincy: 'kabir' } }),
        outcome: () => 'Kabir is named captain. He thanks you in public, which surprises everyone.' },
      { id: 'case', label: 'Make your case to management', say: 'Let me speak to them myself.',
        effects: (s) => s.reputation >= 50 ? { flags: { captaincy: 'you' }, reputation: 8, rel: { kabir: { trust: -12, memory: 'took the captaincy from him' } }, news: { headline: 'New captain named', body: 'A fast-rising star will lead the side next season.', tone: 'positive' } }
          : { flags: { captaincy: 'kabir' }, rel: { kabir: { trust: -8, memory: 'campaigned against him' } }, confidence: -6 },
        outcome: (s) => s.reputation >= 50 ? 'You walk in with your numbers and a plan. You walk out as captain.' : 'They listen politely and choose Kabir anyway. Your numbers were not loud enough yet.' },
      { id: 'leak', label: 'Leak it to Priya Nair', say: 'Priya, I have a story for you.',
        effects: () => ({ rel: { priya: { trust: 15, memory: 'gave her the captaincy story' }, coach: { trust: -20, memory: 'leaked a private conversation' }, kabir: { trust: -10 } }, reputation: -4,
          news: { headline: 'Captain under pressure: management split over leadership', body: 'Sources say the franchise is divided over who should lead the side next season.', tone: 'negative' } }),
        outcome: () => 'It is on every back page. The coach knows exactly where it came from.' },
      { id: 'quiet', label: 'Say nothing and focus on cricket', say: 'I just want to play well.',
        effects: () => ({ rel: { coach: { respect: 2 } }, flags: { captaincy: 'kabir' } }),
        outcome: () => 'Kabir gets the armband. You get a quiet season, and quiet seasons build big careers.' },
    ],
  },

  // 9. Press conference after a big match
  'press': {
    id: 'press', title: 'Press conference', place: 'Media room', env: 'press', cast: ['priya'],
    lines: (s) => {
      const last = s.matches[s.matches.length - 1];
      return [
        { who: 'priya', text: last?.result === 'won' ? `Big win. ${s.flags.partied ? 'There were photos of you at a party before the final. Was that professional?' : 'Are you ready for the national team?'}` : `A tough loss. ${s.flags.politicsSimmering || s.flags.raghavDropped ? 'Are there tensions in the dressing room?' : 'What went wrong?'}` },
        ...(s.flags.liedToAcu || Number(s.flags.suspended ?? 0) > 0 ? [{ who: 'priya' as const, text: 'And people want to know about the anti-corruption charge. Do you have anything to say to the fans?' }] : []),
        ...(s.flags.sting ? [{ who: 'priya' as const, text: 'Also, sources say you helped investigators catch a fixer. Can you tell us about that?' }] : []),
        ...(s.flags.choseMoney ? [{ who: 'priya' as const, text: 'Your sponsor has links to offshore betting. Do you regret signing?' }] : []),
      ];
    },
    choices: [
      { id: 'humble', label: 'Stay humble and credit the team', say: 'It is a team game. I am just happy to contribute.',
        effects: () => ({ reputation: 3, rel: { captain: { trust: 4 }, priya: { respect: 2 } } }),
        outcome: () => 'A safe answer. Nobody quotes it, which is sometimes the point.' },
      { id: 'bold', label: 'Be bold', say: 'I am ready for anything. Pick me and watch.',
        effects: (s) => ({ reputation: s.stats.runs > 80 || s.stats.wickets > 5 ? 6 : -4, confidence: 5, rel: { priya: { trust: 6, memory: 'gave her a bold headline' } },
          news: { headline: '"Pick me and watch": confident youngster lays down a challenge', body: 'Some call it confidence, some call it arrogance.', tone: 'neutral', fans: ['Love the attitude.', 'Talk less, score more.'] } }),
        outcome: () => 'The quote is everywhere by evening. The selectors have certainly read it.' },
      { id: 'deflect', label: 'Shut the question down', say: 'Next question, please.',
        effects: () => ({ rel: { priya: { trust: -6, memory: 'shut her down in a press conference' } }, reputation: -1 }),
        outcome: () => 'Priya smiles and writes something long in her notebook.' },
    ],
  },

  // 10. International call-up
  'india-callup': {
    id: 'india-callup', title: 'The call', place: 'Your hotel room', env: 'hotel', cast: ['desai'], phone: true,
    lines: (s) => [
      { who: 'desai', text: `${s.player.name}? This is R. K. Desai, chief selector.` },
      { who: 'desai', text: s.relationships.desai.respect < -5 ? 'Your sponsor choices worried some of us. Your runs did not. You are in the India squad for the T20 series.' : 'You have been picked for India for the T20 series. Congratulations.' },
    ],
    choices: [
      { id: 'thanks', label: 'Thank him and call your family', say: 'Thank you, sir. I won\'t let you down.',
        effects: () => ({ team: 'india', stage: 4, reputation: 12, confidence: 10, money: 30,
          news: { headline: 'Uncapped star earns India call-up', body: 'After a breakthrough season, the selectors reward one of the country\'s most exciting young cricketers.', tone: 'positive', fans: ['Finally!!! #TeamIndia', 'Deserved every bit of it.'] } }),
        outcome: () => 'You call home. Your mother cries. Your father pretends he isn\'t. Next stop: the World Tour.' },
    ],
  },
};

/** Events that can be pending at the same time, in story order. */
export function eventById(id: string): EventDef | undefined {
  return EVENTS[id];
}
