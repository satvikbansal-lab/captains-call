// How hard is each difficulty for a child? Simulates a player whose timing error
// is roughly normal with the given spread (ms), against the real engine and the
// real control assist, and reports runs and wickets per ball.
import { aimFor, recommend, type Dir, type Kind } from '../lib/engine/controls';
import { shotOutcome } from '../lib/engine/match';
import { FIELD_FOR } from '../lib/engine/presets';
import { mulberry32 } from '../lib/engine/rng';
import { gaussian } from '../lib/engine/ai';
import type { DeliveryId } from '../lib/engine/types';

const PACE: DeliveryId[] = ['good-length', 'yorker', 'short', 'slower-ball', 'wide-yorker', 'bouncer', 'outswinger'];
const SCALE = { easy: Number(process.env.EASY ?? 1.55), normal: 1.0, pro: 0.75 } as const;
const rng = mulberry32(7);
for (const spread of [120, 180, 250]) {
  for (const diff of ['easy', 'normal', 'pro'] as const) {
    let runs = 0, wk = 0, balls = 0;
    for (let i = 0; i < 6000; i++) {
      const d = PACE[Math.floor(rng() * PACE.length)];
      const field = FIELD_FOR[d];
      const follow = rng() < 0.6; // follows the tip 60% of the time
      const r = recommend(d, field);
      const dir: Dir = follow ? r.dir : (['left', 'straight', 'right'] as Dir[])[Math.floor(rng() * 3)];
      const kind: Kind = follow ? r.kind : (['ground', 'loft', 'ground'] as Kind[])[Math.floor(rng() * 3)];
      const aim = aimFor(dir, kind, d, field, diff);
      const err = gaussian(rng) * spread * 0.55;
      const out = shotOutcome(d, field, { angle: aim.angle, lofted: kind === 'loft', defend: kind === 'defend', timingErrMs: err }, 136, false, SCALE[diff] * 1.02);
      balls++;
      runs += out.runsOffBat;
      if (out.wicket || out.lbw?.trackingOut) wk++;
    }
    console.log(`spread ${spread}ms ${diff.padEnd(6)} runs/over ${(runs / balls * 6).toFixed(1)}  balls per wicket ${(balls / Math.max(1, wk)).toFixed(1)}`);
  }
}
