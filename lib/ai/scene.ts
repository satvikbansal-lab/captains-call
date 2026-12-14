import { askClaude, parseJsonObject } from './llm';
import { retrieve } from './retrieve';

// The AI scene writer. Each story event has fixed, rule-based dialogue and fixed
// choices and consequences. Claude rewrites the dialogue so each character speaks
// in their own personality and remembers what the player has done to them. If
// the reply is missing, slow or breaks the rules below, the written lines are used.

export interface SceneCastMember {
  id: string;
  name: string;
  personality: string;
  wants: string;
  memories: string[]; // what this character remembers about the player
  trust: number;
  respect: number;
}

export interface SceneRequest {
  eventId: string;
  title: string;
  place: string;
  playerName: string;
  cast: SceneCastMember[];
  lines: { who: string; text: string }[];
  choices: string[];
  pastDecisions: string[];
}

export interface SceneReply {
  lines: { who: string; text: string }[];
  source: 'ai' | 'rules';
  retrieved: string[];
}

const CORRUPTION = ['fixing-call', 'fixing-pressure', 'acu-question', 'acu-charge', 'sponsor'];

/** Checks a model reply: right speakers, sensible length, nothing outside the scene. */
export function validSceneLines(lines: unknown, allowed: Set<string>): { who: string; text: string }[] | null {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 6) return null;
  const out: { who: string; text: string }[] = [];
  for (const l of lines) {
    if (!l || typeof l !== 'object') return null;
    const { who, text } = l as { who?: unknown; text?: unknown };
    if (typeof who !== 'string' || typeof text !== 'string' || !allowed.has(who)) return null;
    const t = text.replace(/\s+/g, ' ').trim();
    if (t.length < 2 || t.length > 260) return null;
    out.push({ who, text: t });
  }
  return out;
}

export async function aiScene(req: SceneRequest): Promise<SceneReply> {
  const fallback: SceneReply = { lines: req.lines, source: 'rules', retrieved: [] };
  const allowed = new Set(['narrator', ...req.cast.map((c) => c.id)]);
  const docs = CORRUPTION.includes(req.eventId)
    ? retrieve('corrupt approach report offence sanctions anti-corruption', 3, (d) => d.source === 'icc-anti-corruption')
    : [];
  const rules = docs.map((r) => `- ${r.doc.title}: ${r.doc.text}`).join('\n');
  const cast = req.cast.map((c) => `${c.id} = ${c.name}. Personality: ${c.personality} Wants: ${c.wants} Trust in the player ${c.trust}, respect ${c.respect} (-100..100). Remembers that the player: ${c.memories.slice(0, 3).join('; ') || 'nothing yet'}.`).join('\n');
  const reply = await askClaude(
    `You write dialogue for a cricket career game. Every character is fictional; never mention real cricketers or real officials. Rewrite the scene's lines so each character sounds like their personality and, where it fits, refers to what they remember about the player. Keep every fact and every number in the original lines, keep the same speakers, and stay neutral between the player's choices (do not tell the player what to choose). No real-money betting instructions, no slurs. 2 to 5 lines, each under 40 words. Reply with JSON only: {"lines":[{"who":"<speaker id>","text":"..."}]}. Allowed speaker ids: ${[...allowed].join(', ')}.${rules ? `\nAny mention of anti-corruption rules must agree with these real rules:\n${rules}` : ''}`,
    `Scene: ${req.title} (${req.place})\nPlayer: ${req.playerName}\nCast:\n${cast}\nOriginal lines:\n${req.lines.map((l) => `${l.who}: ${l.text}`).join('\n')}\nThe player will then choose one of: ${req.choices.map((c) => `"${c}"`).join(', ')}\nPlayer's earlier decisions: ${req.pastDecisions.slice(-5).join('; ') || 'none yet'}`,
    { maxTokens: 450, timeoutMs: 5000 },
  );
  const parsed = parseJsonObject<{ lines?: unknown }>(reply);
  const lines = parsed ? validSceneLines(parsed.lines, allowed) : null;
  if (!lines) return fallback;
  return { lines, source: 'ai', retrieved: docs.map((d) => d.doc.id) };
}
