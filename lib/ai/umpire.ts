import { askClaude } from './llm';
import { corpusDoc, retrieve } from './retrieve';

// The AI umpire: explains a decision by retrieving the matching rule and
// quoting it. The rules engine has already made the decision; the AI only explains.

export interface UmpireRequest {
  description: string;
  ruleRefs: string[];
}

export interface UmpireReply {
  explanation: string;
  rule: { id: string; title: string; text: string; url?: string } | null;
  source: 'ai' | 'rules';
}

export async function aiUmpire(req: UmpireRequest): Promise<UmpireReply> {
  const direct = req.ruleRefs.map((id) => corpusDoc(id)).filter(Boolean);
  const searched = retrieve(req.description, 2, (d) => d.source !== 'persona' && d.source !== 'game').map((r) => r.doc);
  const docs = [...direct, ...searched].filter((d, i, arr) => d && arr.findIndex((x) => x?.id === d.id) === i).slice(0, 3);
  const top = docs[0] ?? null;
  const rule = top ? { id: top.id, title: top.title, text: top.text, url: top.url } : null;

  const fallback: UmpireReply = {
    explanation: top ? `${top.title}: ${top.text}` : 'Play on.',
    rule,
    source: 'rules',
  };
  if (!top) return fallback;

  const reply = await askClaude(
    'You are the on-field umpire in a cricket game. Explain the decision to the batter in at most two short, friendly sentences, using ONLY the rule text given. Do not invent rules. Plain text only.',
    `What happened: ${req.description}\nRules:\n${docs.map((d) => `- ${d!.title}: ${d!.text}`).join('\n')}`,
    { maxTokens: 120, timeoutMs: 3000 },
  );
  if (!reply) return fallback;
  return { explanation: reply, rule, source: 'ai' };
}
