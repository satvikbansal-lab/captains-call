import { NextResponse } from 'next/server';
import { aiCoach } from '@/lib/ai/coach';
import { ruleBasedCoach, type CoachRequest } from '@/lib/ai/fallbackCoach';
import { aiEnabled } from '@/lib/ai/llm';
import { RIVALS } from '@/lib/data/teams';

export async function POST(request: Request) {
  const req = (await request.json()) as CoachRequest;
  if (!req || !(req.rivalId in RIVALS)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const plan = aiEnabled() ? await aiCoach(req) : ruleBasedCoach(req);
  return NextResponse.json(plan);
}
