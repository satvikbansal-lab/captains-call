'use client';

import { ruleBasedCoach, type CoachPlan, type CoachRequest } from '@/lib/ai/fallbackCoach';
import type { UmpireReply } from '@/lib/ai/umpire';
import { corpusDoc } from '@/lib/ai/retrieve';

// Browser-side calls to our own API routes. Every call has a timeout and a
// local fallback, so the game keeps going even offline.

// The single-file build (a playable page with no server) sets this, and uses the
// rule-based coach, umpire and story text directly.
const OFFLINE = process.env.NEXT_PUBLIC_OFFLINE === '1';

async function post<T>(url: string, body: unknown, timeoutMs: number): Promise<T | null> {
  if (OFFLINE) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function fetchCoachPlan(req: CoachRequest): Promise<CoachPlan> {
  return (await post<CoachPlan>('/api/coach', req, 5000)) ?? ruleBasedCoach(req);
}

export async function fetchUmpire(description: string, ruleRefs: string[]): Promise<UmpireReply> {
  const r = await post<UmpireReply>('/api/umpire', { description, ruleRefs }, 4500);
  if (r) return r;
  const d = ruleRefs.map((id) => corpusDoc(id)).find(Boolean);
  return { explanation: d ? `${d.title}: ${d.text}` : '', rule: d ? { id: d.id, title: d.title, text: d.text, url: d.url } : null, source: 'rules' };
}

export async function fetchStory(body: unknown): Promise<{ situation: string; source: 'ai' | 'rules' } | null> {
  return post('/api/story', body, 5000);
}

export async function fetchCommentary(moment: string, situation: string): Promise<string | null> {
  const r = await post<{ line: string | null }>('/api/commentary', { moment, situation }, 3000);
  return r?.line ?? null;
}

export async function fetchScene(body: import('@/lib/ai/scene').SceneRequest): Promise<{ lines: { who: string; text: string }[]; source: 'ai' | 'rules' }> {
  const r = await post<{ lines: { who: string; text: string }[]; source: 'ai' | 'rules' }>('/api/scene', body, 6000);
  return r ?? { lines: body.lines, source: 'rules' };
}
