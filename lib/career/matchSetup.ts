import type { AiBatter } from '@/lib/engine/ai';
import type { Bowler } from '@/lib/engine/types';
import { battingPosition, bowlerSpeed, myOvers } from './progression';
import { ME, type SessionSetup, type Side } from './session';
import type { CareerState } from './types';
import { squadFor, teamById, type Team } from './world';

// Builds the two sides for a match from the career: your team's XI (with you in
// it, and your teammates from the story), the opposition, and who bowls when.

export interface MatchSpec {
  kind: 'career' | 'exhibition' | 'quick' | 'versus';
  /** Beach Edition: you control a whole team (no career player), against the AI or a friend. */
  beach?: { ourTeam: string; rosters?: { us?: string[]; them?: string[] } };
  /** Decided before the match (Beach Edition does the toss on its own screen). */
  batFirst?: 'us' | 'them';
  opponentId: string;
  venueId: string;
  fixtureId: string;
  competition: string;
  label: string;
  final?: boolean;
}

/** Every side needs at least five bowlers to get through its overs under the 1-in-5 cap. */
function fiveBowlers(team: Team, xi: AiBatter[]): Bowler[] {
  const out = team.bowlers.map((b) => ({ ...b }));
  const allRounder = xi.find((b) => b.role === 'All-rounder' && b.id !== ME);
  if (out.length < 5 && allRounder) out.push({ id: allRounder.id, name: allRounder.name, type: 'pace', style: 'Right-arm medium', kmh: 124, oversLeft: 4 });
  return out;
}

/** Player names the user typed on the player list (same order as the XI). */
function rename(xi: AiBatter[], _bowlers: Bowler[], names?: string[]): AiBatter[] {
  if (!names) return xi;
  return xi.map((b, i) => ({ ...b, name: (names[i] ?? '').trim().slice(0, 18) || b.name }));
}

export function meAsBatter(s: CareerState): AiBatter {
  return { id: ME, name: s.player.name, role: s.player.role, skill: s.player.attributes.timing / 100, aggression: 0.5, weakVs: [] };
}

export function meAsBowler(s: CareerState): Bowler {
  const spin = s.player.bowlStyle === 'spin';
  return { id: ME, name: s.player.name, type: spin ? 'spin' : 'pace', style: spin ? 'Right-arm leg-spin' : 'Right-arm fast-medium', kmh: bowlerSpeed(s), oversLeft: 4 };
}

export function buildSetup(s: CareerState, spec: MatchSpec, batFirst: 'us' | 'them', seed: number): SessionSetup {
  const overs = s.settings.overs;
  if (spec.beach) {
    const ours = teamById(spec.beach.ourTeam), theirs = teamById(spec.opponentId);
    const xi = rename(squadFor(ours, 31), ours.bowlers, spec.beach.rosters?.us);
    const theirXi = rename(squadFor(theirs, 57), theirs.bowlers, spec.beach.rosters?.them);
    return {
      mode: spec.kind === 'versus' ? 'versus' : 'quick', overs, venueId: spec.venueId, fixtureId: spec.fixtureId, competition: spec.competition, label: spec.label,
      us: { team: ours, xi, bowlers: fiveBowlers(ours, xi).map((b) => ({ ...b, name: xi.find((x) => x.id === b.id)?.name ?? b.name })) },
      them: { team: theirs, xi: theirXi, bowlers: fiveBowlers(theirs, theirXi).map((b) => ({ ...b, name: theirXi.find((x) => x.id === b.id)?.name ?? b.name })) },
      playerBowls: true, myOvers: [], batFirst, seed,
    };
  }
  const ours = teamById(s.teamId);
  const theirs = teamById(spec.opponentId);
  const xi = squadFor(ours, 77 + s.stage);
  // Teammates from the story take the top-order places.
  const story = ['Kabir Sethi', 'Vikrant Malhotra', ...(s.flags.raghavDropped ? [] : ['Raghav Iyengar'])];
  if (s.teamId !== 'india') xi.filter((b) => b.role !== 'Bowler').slice(0, story.length).forEach((b, i) => { b.name = story[i]; });
  // A suspended player watches: the team plays without you.
  const suspended = spec.kind === 'career' && Number(s.flags.suspended ?? 0) > 0;
  const pos = spec.kind === 'quick' ? 1 : battingPosition(s.player.role, overs);
  if (!suspended) xi.splice(Math.min(10, pos - 1), 1, meAsBatter(s));
  const plan = suspended ? [] : myOvers(s.player.role, overs);
  const playerBowls = !suspended && (spec.kind === 'quick' || plan.length > 0);
  const us: Side = { team: ours, xi, bowlers: [...fiveBowlers(ours, xi), ...(playerBowls && spec.kind !== 'quick' ? [meAsBowler(s)] : [])] };
  const theirXi = squadFor(theirs, 501 + seed % 7);
  const them: Side = { team: theirs, xi: theirXi, bowlers: fiveBowlers(theirs, theirXi) };
  return {
    mode: spec.kind === 'quick' ? 'quick' : 'career',
    overs,
    venueId: spec.venueId,
    fixtureId: spec.fixtureId,
    competition: spec.competition,
    label: spec.label,
    us,
    them,
    playerBowls,
    myOvers: plan,
    batFirst,
    seed,
  };
}

export function battersOf(setup: SessionSetup): Record<string, AiBatter> {
  return Object.fromEntries([...setup.us.xi, ...setup.them.xi].map((b) => [b.id, b]));
}
