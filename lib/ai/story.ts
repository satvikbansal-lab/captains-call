import type { Meters, StoryCard, StoryFlags } from '@/lib/data/story';
import { askClaude } from './llm';
import { retrieve } from './retrieve';

// The AI storyteller: rewrites a Crossroads card's situation in the voice of the
// character speaking, reacting to what the player has done so far. The choices
// and their effects stay fixed.

export interface StoryRequest {
  card: Pick<StoryCard, 'id' | 'place' | 'speaker' | 'title' | 'situation'> & { a: string; b: string };
  meters: Meters;
  flags: StoryFlags;
  pastChoices: string[]; // e.g. "Backed the legend", "Bit back at the sledge"
}

export async function aiStory(req: StoryRequest): Promise<{ situation: string; source: 'ai' | 'rules' }> {
  const isCorruption = ['approach', 'tell', 'investigation'].includes(req.card.id);
  const context = isCorruption
    ? retrieve('anti-corruption report approach offence sanctions', 2, (d) => d.source === 'icc-anti-corruption').map((r) => `- ${r.doc.title}: ${r.doc.text}`).join('\n')
    : '';
  const reply = await askClaude(
    `You write the behind-the-scenes story for a cricket game. All characters are fictional. Rewrite the situation in 2-3 vivid sentences, in present tense, keeping every fact in it and keeping it neutral between the two choices. You may refer to the player's past choices to show the characters remember. Do not mention the meters or game mechanics. Plain text only.${context ? '\nStay accurate to these real rules:\n' + context : ''}`,
    `Place: ${req.card.place}\nSpeaker: ${req.card.speaker}\nSituation: ${req.card.situation}\nChoices: "${req.card.a}" or "${req.card.b}"\nPlayer's past choices: ${req.pastChoices.join('; ') || 'none yet'}\nDressing-room chemistry ${req.meters.chemistry}, public image ${req.meters.image}, rival grudge ${req.meters.grudge}.`,
    { maxTokens: 200, timeoutMs: 4000 },
  );
  if (!reply) return { situation: req.card.situation, source: 'rules' };
  return { situation: reply, source: 'ai' };
}

export async function aiCommentary(moment: string, situation: string): Promise<string | null> {
  return askClaude(
    'You are a lively TV cricket commentator. Give ONE short line (max 18 words) of commentary on the moment. Do not invent statistics, records or real players. Plain text only.',
    `Moment: ${moment}\nSituation: ${situation}`,
    { maxTokens: 60, timeoutMs: 2500 },
  );
}
