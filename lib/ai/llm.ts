import Anthropic from '@anthropic-ai/sdk';

// Thin wrapper around the Claude API. Server-side only: the API key never
// reaches the browser. Returns null when there is no key, on error, or on timeout,
// so callers can fall back to the rule-based versions.

export const MODEL = process.env.COACH_MODEL || 'claude-haiku-5-5';

let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export async function askClaude(system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number } = {}): Promise<string | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const msg = await c.messages.create(
      { model: MODEL, max_tokens: opts.maxTokens ?? 400, system, messages: [{ role: 'user', content: user }] },
      { timeout: opts.timeoutMs ?? 4000, maxRetries: 0 },
    );
    return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
  } catch (e) {
    console.error('Claude call failed:', (e as Error).message);
    return null;
  }
}

/** Pulls the first JSON object out of a model reply. */
export function parseJsonObject<T>(text: string | null): T | null {
  if (!text) return null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
