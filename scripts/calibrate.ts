// Simulates many T20 innings between computer sides to check scores look like real T20 cricket.
import { simulateBall, type AiBatter } from '../lib/engine/ai';
import { confirmLbw, createMatch } from '../lib/engine/match';
import type { Bowler } from '../lib/engine/types';

const bowlers: Bowler[] = [
  { id: 'b1', name: 'Quick', type: 'pace', style: 'RA fast', kmh: 146, oversLeft: 4, enforcer: true },
  { id: 'b2', name: 'Swing', type: 'pace', style: 'LA swing', kmh: 136, oversLeft: 4 },
  { id: 'b3', name: 'Med', type: 'pace', style: 'RA medium', kmh: 130, oversLeft: 4 },
  { id: 'b4', name: 'Leggie', type: 'spin', style: 'Leg-spin', kmh: 92, oversLeft: 4 },
  { id: 'b5', name: 'Offie', type: 'spin', style: 'Off-spin', kmh: 86, oversLeft: 4 },
];
const skills = [0.62, 0.6, 0.66, 0.6, 0.55, 0.5, 0.45, 0.35, 0.25, 0.2, 0.15];
const aggr = [0.55, 0.5, 0.45, 0.5, 0.6, 0.65, 0.6, 0.5, 0.4, 0.4, 0.3];
const batters: Record<string, AiBatter> = {};
skills.forEach((sk, i) => { batters['p' + i] = { id: 'p' + i, name: 'P' + i, role: 'bat', skill: sk, aggression: aggr[i], weakVs: [] }; });
const overs = Number(process.argv[2] ?? 20);
let totRuns = 0, totWk = 0, n = 200, extras = 0, sixes = 0, fours = 0;
const scores: number[] = [];
for (let k = 0; k < n; k++) {
  let s = createMatch({ seed: 1000 + k, target: null, ballsLeft: overs * 6, wicketsInHand: 10, startOver: 1, totalOvers: overs,
    bowlers: bowlers.map((b) => ({ ...b, oversLeft: Math.ceil(overs / 5) })), batters: Object.values(batters) });
  let guard = 0;
  while (s.status === 'live' && guard++ < 400) {
    const r = simulateBall(s, batters);
    s = r.state.pendingReview ? confirmLbw(r.state) : r.state;
    extras += r.record.result.extras;
    if (r.record.result.runsOffBat === 6) sixes++;
    if (r.record.result.runsOffBat === 4) fours++;
  }
  totRuns += s.runs; totWk += 10 - s.wicketsInHand; scores.push(s.runs);
}
scores.sort((a, b) => a - b);
console.log(`${overs} overs: avg ${(totRuns / n).toFixed(1)}/${(totWk / n).toFixed(1)}  rpo ${(totRuns / n / overs).toFixed(2)}  median ${scores[n / 2]}  p10 ${scores[n / 10]} p90 ${scores[(9 * n) / 10]}  4s ${(fours / n).toFixed(1)} 6s ${(sixes / n).toFixed(1)} extras ${(extras / n).toFixed(1)}`);
