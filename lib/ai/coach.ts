import { DELIVERIES } from '@/lib/engine/deliveries';
import { checkField, FIELD_POSITIONS, maxOutsideFielders, repairField } from '@/lib/engine/field';
import type { DeliveryId, Field, FieldPositionId } from '@/lib/engine/types';
import { teamById } from '@/lib/career/world';
import { askClaude, parseJsonObject } from './llm';
import { ruleBasedCoach, type CoachPlan, type CoachRequest } from './fallbackCoach';
import { retrieve } from './retrieve';

// The AI rival coach. Flow: retrieve rules + persona (RAG) → ask Claude for a
// plan as JSON → validate every field against the real rules → fall back to the
// rule-based coach if anything is missing, invalid or slow.

interface ModelPlan {
  bowlerId?: string;
  deliveryId?: string;
  field?: string[];
  reason?: string;
  sledge?: string;
}

export async function aiCoach(req: CoachRequest): Promise<CoachPlan> {
  const team = teamById(req.rivalId);
  const fallback = ruleBasedCoach(req);

  // --- Retrieval: rules that constrain this decision, and this coach's persona ---
  const query = [
    'fielding restrictions outside circle no-ball',
    req.needBowler ? 'bowler limits four overs consecutive overs' : '',
    req.bouncersThisOver > 0 ? 'bouncer short-pitched second no-ball' : 'bouncer one per over',
    req.freeHit ? 'free hit' : '',
    req.lateFinalOverPenalty ? 'slow over-rate penalty four fielders' : '',
    `${team.nation} coach ${team.coach.nickname}`,
  ].join(' ');
  const hits = retrieve(query, 5);
  const persona = retrieve(`${team.nation} coach ${team.coach.name} ${team.coach.nickname}`, 1, (d) => d.source === 'persona');
  const docs = [...persona, ...hits.filter((h) => h.doc.source !== 'persona')].slice(0, 5);
  const context = docs.map((h) => `[${h.doc.id}] ${h.doc.title}: ${h.doc.text}`).join('\n');

  const bowlers = team.bowlers.filter((b) => (req.needBowler ? req.eligibleBowlerIds.includes(b.id) : b.id === req.currentBowlerId));
  const bowlerLines = bowlers.map((b) => {
    const ds = Object.values(DELIVERIES).filter((d) => d.bowler === b.type).map((d) => d.id).join(', ');
    return `- ${b.id}: ${b.name}, ${b.style}, ${b.kmh} km/h${b.enforcer ? ' (enforcer)' : ''}. Deliveries: ${ds}`;
  }).join('\n');

  const system = `You are ${team.coach.name}, "${team.coach.nickname}", coach of the fictional ${team.nation} side in a cricket game. ${team.coach.personality} ${team.coach.tactics}
You decide each ball: ${req.needBowler ? 'which bowler bowls this over, ' : ''}the delivery and the field. Your goal is to stop the batter chasing the target, using what you know about their habits.
Follow the real rules in the CONTEXT. An illegal field is a no-ball. Keep any sledge short, competitive and clean: no swearing, nothing about family, race, religion or appearance.
Reply with JSON only, no other text.`;

  const user = `CONTEXT (retrieved):
${context}

MATCH: over ${req.overNumber}.${req.legalBallsThisOver}, ${req.firstInnings ? `batting side is batting first, about ${req.runsNeeded} short of a par score with ${req.ballsLeft} balls left` : `chasing side needs ${req.runsNeeded} from ${req.ballsLeft} balls`} with ${req.wicketsInHand} wickets in hand.${req.freeHit ? ' This ball is a FREE HIT.' : ''} Bouncers already this over: ${req.bouncersThisOver}. Max fielders outside the circle now: ${maxOutsideFielders(req)}.
BOWLERS YOU MAY USE:
${bowlerLines}
FIELD POSITIONS (pick exactly 9 different ones; "deep" = outside the circle):
${FIELD_POSITIONS.map((p) => `${p.id}${p.deep ? ' (deep)' : ''}`).join(', ')}
BATTER'S HABITS (from their play history): ${JSON.stringify(req.history)}
GRUDGE LEVEL: ${req.grudge} (higher = the batter provoked your team).
${req.wantSledge ? 'Your enforcer may add one sledge line before this ball.' : 'No sledge this ball.'}

Return: {"bowlerId": "...", "deliveryId": "...", "field": ["...", x9], "reason": "one short sentence, in your voice, on why", "sledge": "optional, one short line"}`;

  const raw = await askClaude(system, user, { maxTokens: 350, timeoutMs: 3500 });
  const plan = parseJsonObject<ModelPlan>(raw);
  if (!plan) return fallback;

  // --- Validation against the real rules ---
  const bowler = bowlers.find((b) => b.id === plan.bowlerId) ?? bowlers.find((b) => b.id === fallback.bowlerId)!;
  const deliveryOk = plan.deliveryId && plan.deliveryId in DELIVERIES && DELIVERIES[plan.deliveryId as DeliveryId].bowler === bowler.type;
  const deliveryId = deliveryOk ? (plan.deliveryId as DeliveryId) : fallback.deliveryId;
  const validIds = new Set(FIELD_POSITIONS.map((p) => p.id));
  let field: Field = (plan.field ?? []).filter((f): f is FieldPositionId => validIds.has(f as FieldPositionId));
  let repaired: string | undefined;
  const check = checkField(field, req);
  if (!check.ok) {
    field = repairField(field, req);
    repaired = `AI field broke the rules (${check.problems.join('; ')}), so it was moved to a legal field.`;
  }
  return {
    bowlerId: bowler.id,
    deliveryId,
    field,
    reason: (plan.reason ?? fallback.reason).slice(0, 160),
    sledge: req.wantSledge && bowler.enforcer && plan.sledge ? plan.sledge.slice(0, 120) : undefined,
    source: 'ai',
    retrieved: docs.map((d) => d.doc.id),
    repaired,
  };
}
