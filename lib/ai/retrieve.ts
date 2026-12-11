import { KNOWLEDGE, type KnowledgeDoc } from '@/lib/data/knowledge';
import { RIVALS, type RivalTeam } from '@/lib/data/teams';

// Retrieval for RAG. A small BM25 keyword ranker over the knowledge base, plus
// persona chunks built from the team files. No external vector database needed:
// the knowledge base is small, so BM25 is fast, explainable and easy to defend.

const STOP = new Set('a an and are as at be by for from has if in is it its may no not of on or that the this to was when with be can one two'.split(' '));

function tokens(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter((t) => t.length > 1 && !STOP.has(t));
}

function personaDocs(): KnowledgeDoc[] {
  return Object.values(RIVALS).map((t: RivalTeam) => ({
    id: `persona-${t.id}`,
    source: 'persona' as const,
    title: `${t.nation} coach ${t.coach.name}, "${t.coach.nickname}"`,
    text: `${t.coach.personality} Ego trigger: ${t.coach.egoTrigger} Tactics: ${t.coach.tactics} Bowlers: ${t.bowlers.map((b) => `${b.name} (${b.style}, ${b.kmh} km/h${b.enforcer ? ', the enforcer who sledges' : ''})`).join('; ')}.`,
  }));
}

const CORPUS: KnowledgeDoc[] = [...KNOWLEDGE, ...personaDocs()];
const DOC_TOKENS = CORPUS.map((d) => tokens(`${d.title} ${d.title} ${d.text}`));
const AVG_LEN = DOC_TOKENS.reduce((s, t) => s + t.length, 0) / DOC_TOKENS.length;
const DF = new Map<string, number>();
for (const toks of DOC_TOKENS) for (const t of new Set(toks)) DF.set(t, (DF.get(t) ?? 0) + 1);

export interface Retrieved {
  doc: KnowledgeDoc;
  score: number;
}

export function retrieve(query: string, k = 4, filter?: (d: KnowledgeDoc) => boolean): Retrieved[] {
  const q = tokens(query);
  const N = CORPUS.length;
  const k1 = 1.4, b = 0.75;
  const scored: Retrieved[] = CORPUS.map((doc, i) => {
    const toks = DOC_TOKENS[i];
    let score = 0;
    for (const term of q) {
      const tf = toks.filter((t) => t === term).length;
      if (!tf) continue;
      const df = DF.get(term) ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / AVG_LEN)));
    }
    return { doc, score };
  });
  return scored
    .filter((r) => r.score > 0 && (!filter || filter(r.doc)))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export function corpusDoc(id: string): KnowledgeDoc | undefined {
  return CORPUS.find((d) => d.id === id);
}
