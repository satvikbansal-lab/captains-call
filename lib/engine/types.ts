// Shared types for the cricket engine. The engine is pure TypeScript with no
// React or network code, so it can be unit-tested and reused on the server.

export type BowlerType = 'pace' | 'spin';

export interface Bowler {
  id: string;
  name: string;
  type: BowlerType;
  style: string; // e.g. "Right-arm express"
  kmh: number; // typical speed
  oversLeft: number; // T20 cap is 4 per bowler; scenarios start part-way through
  enforcer?: boolean; // the rival team's sledging fast bowler
}

export interface Batter {
  id: string;
  name: string;
  role: string;
}

export type DeliveryId =
  | 'yorker'
  | 'wide-yorker'
  | 'good-length'
  | 'short'
  | 'bouncer'
  | 'slower-ball'
  | 'flighted'
  | 'googly'
  | 'quicker-ball'
  | 'outswinger';

export type FieldPositionId =
  | 'slip'
  | 'short-third'
  | 'point'
  | 'cover'
  | 'mid-off'
  | 'mid-on'
  | 'midwicket'
  | 'square-leg'
  | 'short-fine'
  | 'leg-slip'
  | 'third-man'
  | 'deep-point'
  | 'deep-cover'
  | 'long-off'
  | 'long-on'
  | 'deep-midwicket'
  | 'deep-square'
  | 'fine-leg';

/** The nine fielders (keeper and bowler are fixed). */
export type Field = FieldPositionId[];

export interface ShotInput {
  /** Degrees. 0 = straight back past the bowler, positive = off side, negative = leg side. */
  angle: number;
  /** Long swipe = lofted shot, short swipe = along the ground. */
  lofted: boolean;
  /** Milliseconds between the shot and the ball reaching the bat. Negative = early, positive = late. */
  timingErrMs: number;
  /** A forward defensive: safe, soft hands, rarely more than a single. */
  defend?: boolean;
}

export type HowOut = 'bowled' | 'caught' | 'caught behind' | 'lbw' | 'run out';
export type ExtraType = 'wide' | 'no-ball';

export interface LbwAppeal {
  onFieldOut: boolean;
  /** What ball-tracking shows. Used when the batter reviews. */
  trackingOut: boolean;
  reason: string;
}

export interface BallResult {
  runsOffBat: number;
  extras: number;
  extraType?: ExtraType;
  noBallReason?: string;
  wicket?: HowOut;
  fielder?: FieldPositionId | 'keeper';
  freeHitSaved?: boolean; // would have been out, but it was a free hit or a no-ball
  lbw?: LbwAppeal;
  quality?: 'perfect' | 'good' | 'edge' | 'miss' | 'left';
  description: string;
  /** Rule ids from the knowledge base that explain this ball (used by the AI umpire). */
  ruleRefs: string[];
}

export interface BallRecord {
  index: number; // every delivery, including extras
  over: number; // 1-based over number in the innings (e.g. 19)
  legalBallInOver: number; // 0-5 before this ball
  bowlerId: string;
  strikerId: string;
  deliveryId: DeliveryId;
  field: Field;
  shot: ShotInput | null;
  freeHit: boolean;
  result: BallResult;
}

/** 'complete' = a first innings that has ended (no target to chase). */
export type MatchStatus = 'live' | 'won' | 'lost' | 'tied' | 'complete';

export interface MatchState {
  seed: number;
  /** Runs needed to win, or null when batting first. */
  target: number | null;
  runs: number;
  wicketsInHand: number;
  ballsLeft: number; // legal balls left
  overNumber: number; // current over, 1-based
  legalBallsThisOver: number;
  totalOvers: number; // 20 for T20, 1 for a Super Over
  currentBowlerId: string | null;
  lastOverBowlerId: string | null;
  bowlers: Bowler[];
  bouncersThisOver: number;
  freeHit: boolean;
  strikerId: string;
  nonStrikerId: string;
  battingQueue: string[]; // batters still to come in
  batters: Batter[];
  reviewsLeft: number;
  pendingReview: boolean; // an LBW was just given and can be reviewed
  lateFinalOverPenalty: boolean; // slow over-rate: only 4 fielders allowed outside the circle
  deliveries: number; // all deliveries bowled, for the seeded bowler-execution roll
  log: BallRecord[];
  status: MatchStatus;
}
