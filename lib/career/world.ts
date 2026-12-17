import type { AiBatter } from '@/lib/engine/ai';
import { mulberry32 } from '@/lib/engine/rng';
import type { Bowler, DeliveryId } from '@/lib/engine/types';
import { RIVALS, type Coach, type RivalTeam } from '@/lib/data/teams';

// The career world: teams at each level (domestic, franchise, international),
// their fictional squads, and the venues of the World Tour. Every person is
// fictional; nations, cities and grounds are real places.

export interface Team extends RivalTeam {
  level: 'domestic' | 'franchise' | 'international';
  city: string;
}

const IN_FIRST = ['Arjun', 'Rohan', 'Aditya', 'Karan', 'Siddharth', 'Varun', 'Nikhil', 'Pranav', 'Yash', 'Harsh', 'Dev', 'Aakash', 'Sameer', 'Vivek', 'Ankit', 'Gaurav', 'Akshay', 'Tushar', 'Kunal', 'Abhay', 'Neel', 'Om', 'Parth', 'Rehan', 'Sahil', 'Tejas', 'Uday', 'Vedant', 'Zaid', 'Ishan'];
const IN_LAST = ['Mehra', 'Kulkarni', 'Deshpande', 'Rao', 'Pillai', 'Reddy', 'Chauhan', 'Joshi', 'Naik', 'Bhatt', 'Saxena', 'Menon', 'Kapoor', 'Bose', 'Ghosh', 'Arora', 'Bajaj', 'Malik', 'Sinha', 'Trivedi', 'Hegde', 'Iyer', 'Kamath', 'Nair', 'Shetty', 'Wagle', 'Patil', 'Desai', 'Rathi', 'Gokhale'];
const SEA_FIRST = ['K.', 'P.', 'M.', 'O.', 'C.', 'S.', 'R.', 'T.', 'B.', 'L.', 'J.'];
const INTL: Record<string, [string[], string[]]> = {
  nz: [['Liam', 'Jordan', 'Nathan', 'Ethan', 'Riley', 'Callum', 'Oscar', 'Hugo', 'Jared', 'Toby', 'Sam'], ['Harrow', 'Kenning', 'Ashby', 'Ratu', 'Mcleod', 'Fenton', 'Brierley', 'Waititi', 'Ormond', 'Paki', 'Hensley']],
  pak: [['Bilal', 'Kamran', 'Danish', 'Usama', 'Zeeshan', 'Hamza', 'Adnan', 'Waqas', 'Nabeel', 'Omer', 'Talha'], ['Malik', 'Javed', 'Iqbal', 'Sohail', 'Akhtar', 'Rizwan', 'Hafeez', 'Tanvir', 'Qureshi', 'Anwar', 'Mirza']],
  sl: [['Sahan', 'Chamath', 'Isuru', 'Nadeesha', 'Ravindu', 'Gayan', 'Hasitha', 'Lasith', 'Pramod', 'Janith', 'Udara'], ['Wickrama', 'Ratnayake', 'Gunasekara', 'Bandara', 'Herath', 'Samarasinghe', 'Rajapaksha', 'Dissanayake', 'Wijesinghe', 'Liyanage', 'Mendis']],
  wi: [['Jaden', 'Marcus', 'Tyrell', 'Devon', 'Kadeem', 'Jamal', 'Shamar', 'Kevon', 'Akim', 'Rashawn', 'Delano'], ['Charles', 'Bramble', 'Thomas', 'Walcott', 'Phillip', 'Greaves', 'Hinds', 'Motie', 'Carty', 'Edwards', 'Mayers']],
  ban: [['Rakib', 'Sabbir', 'Nahid', 'Tarek', 'Mahin', 'Jubair', 'Riyad', 'Fahim', 'Arafat', 'Saif', 'Hridoy'], ['Das', 'Hasan', 'Shanto', 'Hridoy', 'Ullah', 'Ali', 'Hossain', 'Sakib', 'Sarkar', 'Patwary', 'Rana']],
  afg: [['Sharifullah', 'Bashir', 'Waheed', 'Habib', 'Asad', 'Jawad', 'Yama', 'Zia', 'Ehsan', 'Masood', 'Nasir'], ['Gurbaz', 'Zadran', 'Shahidi', 'Omarzai', 'Ishaq', 'Janat', 'Ahmad', 'Safi', 'Rasooli', 'Atal', 'Alikhil']],
  surfers: [SEA_FIRST, ['Krill', 'Pearl', 'Mackerel', 'Oyster', 'Clam', 'Sardine', 'Reef', 'Tide', 'Barnacle', 'Lobster', 'Jelly']],
  sharks: [SEA_FIRST, ['Prawn', 'Kelp', 'Mussel', 'Anchovy', 'Conch', 'Shoal', 'Ripple', 'Trout', 'Bream', 'Limpet', 'Snapper']],
  crabs: [SEA_FIRST, ['Coralie', 'Plankton', 'Urchin', 'Abalone', 'Cockle', 'Seahorse', 'Shrimpy', 'Turtle', 'Blowfish', 'Lagoon', 'Starfish']],
  gulls: [SEA_FIRST, ['Splash', 'Marlin', 'Pebble', 'Surf', 'Sandy', 'Wave', 'Driftwood', 'Tuna', 'Bubbles', 'Halibut', 'Seaweed']],
  sa: [['Thabo', 'Jaco', 'Siya', 'Ryno', 'Lungi', 'Pieter', 'Kagiso', 'Marco', 'Wian', 'Sizwe', 'Ruan'], ['Mokoena', 'Steyl', 'Nkosi', 'Pienaar', 'Van Wyk', 'Botes', 'Dlamini', 'Venter', 'Coetzer', 'Khumalo', 'Le Roux']],
  eng: [['Ollie', 'Sam', 'Danny', 'Ben', 'Harry', 'Tom', 'Jack', 'Will', 'Archie', 'Freddie', 'Rory'], ['Fenwick', 'Hartley', 'Croft', 'Ashdown', 'Pembury', 'Whitlock', 'Garside', 'Hollins', 'Marlow', 'Thorne', 'Elsworth']],
  aus: [['Mitch', 'Lachie', 'Tom', 'Josh', 'Cam', 'Riley', 'Brodie', 'Hamish', 'Nate', 'Kyle', 'Zac'], ['Calder', 'Bryce', 'Kessler', 'Wren', 'Duggan', 'Petrie', 'Haddon', 'Morrow', 'Sayer', 'Tollner', 'Vickery']],
};


/**
 * World Cup squads: spoof names, one letter or two off the real stars, the way
 * unlicensed cricket games do it. Batting order first (7), then bowlers in the
 * order fast, left-arm swing, medium, leg-spin, off-spin.
 */
export const ROSTERS: Record<string, { bat: string[]; bowl: string[] }> = {
  india: { bat: ['Rohit Sharmi', 'Wirat Kohly', 'Shubhman Gil', 'Suryakumar Yadaw', 'Hardick Pandya', 'Ravindar Jadeja', 'MS Dhonu'], bowl: ['Jasprit Bumra', 'Arshdeep Singhh', 'Mohammad Shammi', 'Yuzvendra Chahul', 'Vashington Sundar'] },
  aus: { bat: ['Travis Hed', 'David Warnar', 'Mitchel Marsh', 'Steve Smit', 'Glen Maxwel', 'Marcus Stoynis', 'Josh Inglees'], bowl: ['Pat Cumins', 'Mitchel Stark', 'Josh Hazelwod', 'Adam Zamper', 'Nathan Lyonn'] },
  eng: { bat: ['Phil Solt', 'Jos Butler', 'Harry Brooke', 'Ben Stoks', 'Liam Livingstun', 'Moeen Alli', 'Jonny Bairstoe'], bowl: ['Jofra Archar', 'Sam Curren', 'Chris Wokes', 'Adil Rashed', 'Will Jaks'] },
  sa: { bat: ['Quinton de Kok', 'Reeza Hendrix', 'Aiden Markrum', 'Heinrich Klassen', 'David Millar', 'Tristan Stubs', 'Ryan Rickleton'], bowl: ['Kagiso Rabadah', 'Marco Jansan', 'Lungi Ngidee', 'Tabraiz Shamsy', 'Keshav Maharaaj'] },
  nz: { bat: ['Finn Alen', 'Devon Conwey', 'Kane Williamsun', 'Rachin Rawindra', 'Daryl Mitchel', 'Glenn Phillipps', 'Mitchel Santnar'], bowl: ['Lockie Fergusson', 'Trent Bolt', 'Tim Southy', 'Ish Sodhee', 'Michael Bracewel'] },
  pak: { bat: ['Saim Ayyub', 'Mohammad Rizwaan', 'Babar Azum', 'Fakhar Zamaan', 'Iftikar Ahmed', 'Shadab Khaan', 'Imaad Waseem'], bowl: ['Haris Rauff', 'Shaheen Afridy', 'Naseem Shaah', 'Usama Mirr', 'Abrar Ahmed'] },
  sl: { bat: ['Pathum Nisanka', 'Kusal Mendiss', 'Kusal Pereira', 'Charith Asalanke', 'Kamindu Mendez', 'Dasun Shanaker', 'Bhanuka Rajapakshe'], bowl: ['Matheesha Patirana', 'Dilshan Madushanke', 'Dushmanta Chamira', 'Wanindu Hasarangha', 'Maheesh Teekshana'] },
  wi: { bat: ['Chris Gayl', 'Shai Hoppe', 'Nicolas Pooraan', 'Shimron Hetmayer', 'Rovman Powel', 'Andre Rusell', 'Kieron Polard'], bowl: ['Alzari Joseph', 'Obed McCoi', 'Jason Holdar', 'Hayden Walshe', 'Roston Chaze'] },
  ban: { bat: ['Liton Dass', 'Tanzid Hassan', 'Najmul Shantoo', 'Towhid Hridoi', 'Shakib Al Hassan', 'Mahmudulla', 'Mushfiqur Raheem'], bowl: ['Taskin Ahmad', 'Mustafizur Rehman', 'Tanzim Sakeeb', 'Rishad Hosain', 'Mehidy Hassan'] },
  afg: { bat: ['Rahmanulla Gurbaaz', 'Ibraheem Zadran', 'Gulbadin Naeb', 'Azmatulla Omarzay', 'Mohammad Nabbi', 'Najibulla Zadraan', 'Kareem Janat'], bowl: ['Naveen ul Huq', 'Fazalhaq Farooqui', 'Fareed Ahmed', 'Rashid Khaan', 'Mujeeb Ur Rehman'] },
};

const WEAKNESSES: DeliveryId[][] = [['short', 'bouncer'], ['yorker'], ['googly'], ['slower-ball'], ['outswinger'], ['wide-yorker'], []];

/** A fictional XI, generated the same way every time for a team. */
export function squadFor(team: Team, seed: number): AiBatter[] {
  const rng = mulberry32(seed);
  const names = INTL[team.id] ?? [IN_FIRST, IN_LAST];
  const used = new Set<string>(team.bowlers.map((b) => b.name));
  // Beach sides: every player gets his own sea name (initial + surname, no repeats).
  if (names[0] === SEA_FIRST) {
    let k = 0;
    const order = names[1].map((n, i) => ({ n, r: rng() + i * 0 })).sort((a, b) => a.r - b.r).map((x) => x.n);
    const pickSea = () => { const i = k++; return `${SEA_FIRST[(i * 7 + seed) % SEA_FIRST.length]} ${order[i % order.length]}`; };
    for (const b of team.bowlers) used.add(b.name);
    return finish(pickSea);
  }
  const roster = ROSTERS[team.id];
  if (roster) { let i = 0; return finish(() => roster.bat[i++] ?? pick()); }
  return finish(() => pick());
  function finish(namer: () => string): AiBatter[] {
    const roles = ['Opener', 'Opener', 'Top order', 'Top order', 'Finisher', 'All-rounder', 'Wicket-keeper'];
    const skill = [0.62, 0.6, 0.66, 0.6, 0.55, 0.5, 0.45];
    const aggression = [0.55, 0.5, 0.45, 0.5, 0.65, 0.6, 0.55];
    const top: AiBatter[] = roles.map((role, i) => ({
      id: `${team.id}-bat${i}`, name: namer(), role, skill: Math.min(0.85, skill[i] + (rng() - 0.5) * 0.12 + (team.level === 'international' ? 0.04 : team.level === 'franchise' ? 0.02 : 0)),
      aggression: aggression[i] + (rng() - 0.5) * 0.15, weakVs: WEAKNESSES[Math.floor(rng() * WEAKNESSES.length)],
    }));
    const tail: AiBatter[] = team.bowlers.slice(0, 4).map((b, i) => ({
      id: b.id, name: b.name, role: 'Bowler', skill: 0.35 - i * 0.06, aggression: 0.45, weakVs: ['short', 'bouncer'],
    }));
    return [...top, ...tail];
  }
  function pick() {
    for (let i = 0; i < 50; i++) {
      const n = `${names[0][Math.floor(rng() * names[0].length)]} ${names[1][Math.floor(rng() * names[1].length)]}`;
      if (!used.has(n)) { used.add(n); return n; }
    }
    return `Player ${used.size}`;
  }
}

function coach(name: string, nickname: string, personality: string, tactics: string, sledges: string[]): Coach {
  return { name, nickname, personality, egoTrigger: 'Being out-thought', tactics, voiceLang: 'en-IN', sledges, pressLines: [] };
}

function bowlers(prefix: string, base: number, names: string[]): Bowler[] {
  return [
    { id: `${prefix}-q`, name: names[0], type: 'pace', style: 'Right-arm fast', kmh: base + 8, oversLeft: 4, enforcer: true },
    { id: `${prefix}-s`, name: names[1], type: 'pace', style: 'Left-arm swing', kmh: base, oversLeft: 4 },
    { id: `${prefix}-m`, name: names[2], type: 'pace', style: 'Right-arm medium', kmh: base - 8, oversLeft: 4 },
    { id: `${prefix}-l`, name: names[3], type: 'spin', style: 'Leg-spin', kmh: 90, oversLeft: 4 },
    { id: `${prefix}-o`, name: names[4], type: 'spin', style: 'Off-spin', kmh: 85, oversLeft: 4 },
  ];
}

const T = (t: Team) => t;

export const TEAMS: Record<string, Team> = {
  // ---- Domestic T20 Trophy ----
  western: T({ id: 'western', nation: 'Western Lions', short: 'WL', city: 'Pune', level: 'domestic', colours: { primary: '#0f766e', secondary: '#f59e0b' },
    coach: coach('Anand Varma', 'The System', 'Calm, data-driven, fair.', 'Plans every ball from the numbers.', []),
    bowlers: bowlers('wl', 132, ['Ishaan Bhatia', 'Om Patil', 'Sahil Naik', 'Rehan Malik', 'Tejas Iyer']) }),
  eastern: T({ id: 'eastern', nation: 'Eastern Tigers', short: 'ET', city: 'Kolkata', level: 'domestic', colours: { primary: '#b45309', secondary: '#111827' },
    coach: coach('Subroto Dey', 'The Grinder', 'Old-school and stubborn.', 'Dries up the runs and waits for mistakes.', ['First season? It shows.', 'Big crowd today. Try not to embarrass yourself.']),
    bowlers: bowlers('et', 130, ['Arka Bose', 'Neel Ghosh', 'Uday Sinha', 'Parth Trivedi', 'Abhay Saxena']) }),
  northern: T({ id: 'northern', nation: 'Northern Hawks', short: 'NH', city: 'Chandigarh', level: 'domestic', colours: { primary: '#1d4ed8', secondary: '#e5e7eb' },
    coach: coach('Gurmeet Sandhu', 'The Hammer', 'Loud and aggressive.', 'Bouncers and pace, every over.', ['Bring a helmet, kid.', 'You won\'t last an over.']),
    bowlers: bowlers('nh', 136, ['Harsh Malik', 'Karan Arora', 'Yash Bajaj', 'Vivek Rathi', 'Dev Kapoor']) }),
  southern: T({ id: 'southern', nation: 'Southern Stars', short: 'SS', city: 'Chennai', level: 'domestic', colours: { primary: '#7c3aed', secondary: '#fde047' },
    coach: coach('K. Raman', 'The Professor', 'Quiet and clever.', 'Spin in the middle, yorkers at the death.', ['We have studied you.', 'Same shot again? We are waiting.']),
    bowlers: bowlers('ss', 128, ['Vedant Iyer', 'Kunal Menon', 'Akshay Hegde', 'Sameer Kamath', 'Tushar Nair']) }),
  // ---- Beach cricket sides (Beach Edition): sea creatures ----
  surfers: T({ id: 'surfers', nation: 'Barracudas', short: 'BAR', city: 'Sunny Shore', level: 'domestic', colours: { primary: '#1f5fbf', secondary: '#f2f2f2' },
    coach: coach('B. Bluefin', 'Big Swing', 'Loud, flashy, loves a short ball.', 'Bangs it in short, then surprises you with a yorker.', ['Duck!', 'Too quick for you?']),
    bowlers: bowlers('sur', 132, ['B.Bluefin', 'T.Tarpon', 'G.Grouper', 'P.Pike', 'C.Carp']) }),
  sharks: T({ id: 'sharks', nation: 'Stingrays', short: 'STR', city: 'Palm Bay', level: 'domestic', colours: { primary: '#c8202f', secondary: '#1b2a4a' },
    coach: coach('S.Sting', 'The Sting', 'Patient and ruthless.', 'Studies where you hit it, then takes that shot away and waits for a mistake.', ['Smell that? Fear.', 'Circling...']),
    bowlers: bowlers('shk', 130, ['S.Sting', 'M.Manta', 'E.Eel', 'R.Ray', 'S.Skate']) }),
  crabs: T({ id: 'crabs', nation: 'Octopuses', short: 'OCT', city: 'Coral Point', level: 'domestic', colours: { primary: '#7b3fa0', secondary: '#f6d55c' },
    coach: coach('O.Inky', 'Eight Arms', 'Tricky, loves variations.', 'Never bowls the same ball twice: slower balls, wide yorkers and spin.', ['Read that one?', 'Inked!']),
    bowlers: bowlers('crb', 126, ['O.Inky', 'S.Squid', 'C.Cuttle', 'N.Nautilus', 'K.Kraken']) }),
  gulls: T({ id: 'gulls', nation: 'Dolphins', short: 'DOL', city: 'Lighthouse Beach', level: 'domestic', colours: { primary: '#0fa3a3', secondary: '#ff8c1a' },
    coach: coach('D.Flipper', 'High Flyer', 'Bold and attacking.', 'Attacks the stumps and dares you to hit over the top.', ['Up and away!', 'Swing and a miss!']),
    bowlers: bowlers('sgl', 134, ['D.Flipper', 'P.Porpoise', 'W.Wavey', 'O.Orca', 'B.Beluga']) }),

  // ---- Franchise league ----
  monarchs: T({ id: 'monarchs', nation: 'Mumbai Monarchs', short: 'MUM', city: 'Mumbai', level: 'franchise', colours: { primary: '#0b3d91', secondary: '#d4af37' },
    coach: coach('Anand Varma', 'The System', 'Calm, data-driven, fair.', 'Plans every ball from the numbers.', []),
    bowlers: bowlers('mm', 138, ['Ishaan Bhatia', 'Gaurav Deshpande', 'Zaid Malik', 'Pranav Joshi', 'Ankit Shetty']) }),
  dragons: T({ id: 'dragons', nation: 'Delhi Dragons', short: 'DEL', city: 'Delhi', level: 'franchise', colours: { primary: '#dc2626', secondary: '#1e3a8a' },
    coach: coach('Rajiv Khanna', 'The Showman', 'Flashy and loud.', 'Gambles on bouncers and slower balls.', ['Lights, camera, out!', 'This is a big boys\' league.']),
    bowlers: bowlers('dd', 140, ['Rohan Chauhan', 'Varun Wagle', 'Nikhil Gokhale', 'Aakash Reddy', 'Siddharth Rao']) }),
  cyclones: T({ id: 'cyclones', nation: 'Chennai Cyclones', short: 'CHE', city: 'Chennai', level: 'franchise', colours: { primary: '#facc15', secondary: '#1e3a8a' },
    coach: coach('S. Venkat', 'Ice Cold', 'Unreadable and patient.', 'Squeezes with spin and waits.', ['Patience, captain. Patience.', 'The pitch is turning. So is the match.']),
    bowlers: bowlers('cc', 136, ['Arjun Pillai', 'Kunal Iyer', 'Sameer Menon', 'Om Kamath', 'Neel Nair']) }),
  // ---- International ----
  india: T({ id: 'india', nation: 'India', short: 'IND', city: 'India', level: 'international', colours: { primary: '#1f4fd1', secondary: '#16307a' },
    coach: coach('Anand Varma', 'The System', 'Calm, data-driven, fair.', 'Plans every ball from the numbers.', []),
    bowlers: bowlers('in', 142, ['Ishaan Bhatia', 'Varun Deshpande', 'Karan Rao', 'Pranav Hegde', 'Ankit Joshi']) }),
  ...Object.fromEntries(Object.values(RIVALS).map((r) => [r.id, { ...r, level: 'international' as const, city: r.nation, bowlers: r.bowlers.map((b) => ({ ...b, oversLeft: 4 })) }])),
  // ---- More World Cup nations (real countries, made-up players and coaches; shirts in their real colours) ----
  nz: T({ id: 'nz', nation: 'New Zealand', short: 'NZ', city: 'New Zealand', level: 'international', colours: { primary: '#141414', secondary: '#3c3c3c' },
    coach: coach('Grant Hollis', 'Quiet Storm', 'Polite, relentless, never rattled.', 'Tight lines and swing up front, then cutters.', []),
    bowlers: bowlers('nz', 140, ['Tama Rawiri', 'Blair Kettle', 'Hamish Pryde', 'Corey Lund', 'Reece Ansell']) }),
  pak: T({ id: 'pak', nation: 'Pakistan', short: 'PAK', city: 'Pakistan', level: 'international', colours: { primary: '#0b7a3e', secondary: '#9fd356' },
    coach: coach('Tariq Sheraz', 'Raw Pace', 'Fiery, loves fast bowling.', 'Express pace and reverse-swinging yorkers.', []),
    bowlers: bowlers('pak', 146, ['Adeel Qadir', 'Zubair Khalil', 'Nouman Rauf', 'Salman Nazir', 'Faisal Junaid']) }),
  sl: T({ id: 'sl', nation: 'Sri Lanka', short: 'SL', city: 'Sri Lanka', level: 'international', colours: { primary: '#1c3f94', secondary: '#ffcc00' },
    coach: coach('Ruwan Peiris', 'The Slinger', 'Crafty and unorthodox.', 'Slingy yorkers, slower balls and mystery spin.', []),
    bowlers: bowlers('sl', 136, ['Nuwan Kumarage', 'Lakmal Fonseka', 'Kasun Rodrigo', 'Tharindu Senaratne', 'Asela Jayasena']) }),
  wi: T({ id: 'wi', nation: 'West Indies', short: 'WI', city: 'West Indies', level: 'international', colours: { primary: '#7b1e3a', secondary: '#f2b705' },
    coach: coach('Desmond Clarke', 'Calypso', 'Loud, fun, loves the short ball.', 'Bouncers and pace, then the slower ball.', []),
    bowlers: bowlers('wi', 142, ['Marlon Pascal', 'Dwayne Fortune', 'Tevin Baptiste', 'Kerron Lashley', 'Andre Mcintyre']) }),
  ban: T({ id: 'ban', nation: 'Bangladesh', short: 'BAN', city: 'Bangladesh', level: 'international', colours: { primary: '#006a4e', secondary: '#e4002b' },
    coach: coach('Rafiq Hossain', 'Spin Web', 'Patient, spin-first.', 'Spin from both ends, cutters at the death.', []),
    bowlers: bowlers('ban', 134, ['Arif Chowdhury', 'Imran Kabir', 'Sohel Rahim', 'Nayeem Talukder', 'Rubel Mridha']) }),
  afg: T({ id: 'afg', nation: 'Afghanistan', short: 'AFG', city: 'Afghanistan', level: 'international', colours: { primary: '#1d5fd1', secondary: '#d32011' },
    coach: coach('Nabi Zadran', 'Wrist Magic', 'Bold and fearless.', 'Wrist spin to strangle you, then a quick yorker.', []),
    bowlers: bowlers('afg', 136, ['Zubaid Naveed', 'Farid Popal', 'Hamid Wardak', 'Sami Shinwari', 'Omar Stanikzai']) }),
};

export function teamById(id: string): Team {
  return TEAMS[id];
}

// ---------- Venues (the World Tour) ----------

export interface Venue {
  id: string;
  name: string;
  city: string;
  country: string;
  /** Position on the world map, 0..100. */
  map: { x: number; y: number };
  time: 'day' | 'night' | 'dusk';
  crowd: string[]; // crowd shirt colours
  boundary: number; // metres
  feel: string;
  unlock: string; // what unlocks it
}

export const VENUES: Venue[] = [
  { id: 'pune', name: 'Pune Cricket Ground', city: 'Pune', country: 'India', map: { x: 68.2, y: 50 }, time: 'day', crowd: ['#0f766e', '#f59e0b', '#ffffff'], boundary: 64, feel: 'A small home crowd that knows your name.', unlock: 'Your domestic home ground' },
  { id: 'wankhede', name: 'Wankhede Stadium', city: 'Mumbai', country: 'India', map: { x: 67.6, y: 49 }, time: 'night', crowd: ['#0b3d91', '#d4af37', '#1f4fd1', '#ffffff'], boundary: 64, feel: 'Sea breeze, short boundaries and a deafening crowd.', unlock: 'Join the Mumbai Monarchs' },
  { id: 'eden', name: 'Eden Gardens', city: 'Kolkata', country: 'India', map: { x: 72.2, y: 47.5 }, time: 'night', crowd: ['#b45309', '#1f4fd1', '#facc15'], boundary: 66, feel: 'Sixty thousand voices. The loudest ground in cricket.', unlock: 'Reach the Domestic T20 final' },
  { id: 'dubai', name: 'Dubai International Cricket Stadium', city: 'Dubai', country: 'UAE', map: { x: 61.5, y: 45 }, time: 'night', crowd: ['#ffffff', '#1f4fd1', '#16a34a'], boundary: 68, feel: 'A ring of lights in the desert, neutral and electric.', unlock: 'Play for India' },
  { id: 'lords', name: "Lord's", city: 'London', country: 'England', map: { x: 48.8, y: 28 }, time: 'day', crowd: ['#c8102e', '#f4f1e6', '#0b2d6b'], boundary: 66, feel: 'The Home of Cricket. Polite applause, until it isn\'t.', unlock: 'Play for India' },
  { id: 'oval', name: 'The Oval', city: 'London', country: 'England', map: { x: 49.3, y: 28.6 }, time: 'dusk', crowd: ['#0b2d6b', '#c8102e', '#ffffff'], boundary: 68, feel: 'Gas holders on the skyline and a pitch that rewards pace.', unlock: 'Play for India' },
  { id: 'newlands', name: 'Newlands', city: 'Cape Town', country: 'South Africa', map: { x: 53.5, y: 77 }, time: 'day', crowd: ['#007a4d', '#ffb612', '#ffffff'], boundary: 66, feel: 'Table Mountain behind the bowler\'s arm.', unlock: 'Play for India' },
  { id: 'mcg', name: 'Melbourne Cricket Ground', city: 'Melbourne', country: 'Australia', map: { x: 88.5, y: 79 }, time: 'night', crowd: ['#ffcd00', '#00843d', '#1f4fd1'], boundary: 72, feel: 'The biggest ground of all. Ninety thousand seats.', unlock: 'Play for India' },
  { id: 'scg', name: 'Sydney Cricket Ground', city: 'Sydney', country: 'Australia', map: { x: 90.5, y: 76 }, time: 'day', crowd: ['#ffcd00', '#00843d', '#ffffff'], boundary: 68, feel: 'Old stands, harbour light and a pitch that helps spin.', unlock: 'Play for India' },
  { id: 'sunset-cove', name: 'Sunset Cove', city: 'Sunset Cove', country: 'Beach', map: { x: 0, y: 0 }, time: 'day', crowd: [], boundary: 60, feel: 'Soft sand, a lazy sea breeze and a crowd on towels.', unlock: '' },
  { id: 'palm-bay', name: 'Palm Bay', city: 'Palm Bay', country: 'Beach', map: { x: 0, y: 0 }, time: 'dusk', crowd: [], boundary: 60, feel: 'Golden hour. The ball is hard to pick against the sunset.', unlock: '' },
  { id: 'coral-point', name: 'Coral Point', city: 'Coral Point', country: 'Beach', map: { x: 0, y: 0 }, time: 'day', crowd: [], boundary: 60, feel: 'Bright midday sun and short boundaries by the water.', unlock: '' },
];

export function venueById(id: string): Venue {
  return VENUES.find((v) => v.id === id) ?? VENUES[0];
}

// World Cup nations bowl with their spoof-named attack.
for (const [id, r] of Object.entries(ROSTERS)) {
  const t = TEAMS[id];
  if (t) t.bowlers = t.bowlers.map((b, i) => ({ ...b, name: r.bowl[i] ?? b.name }));
}
