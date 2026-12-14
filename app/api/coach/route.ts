import { NextResponse } from 'next/server';
import { aiCoach } from '@/lib/ai/coach';
import { ruleBasedCoach, type CoachRequest } from '@/lib/ai/fallbackCoach';
import { aiEnabled } from '@/lib/ai/llm';
import { TEAMS } from '@/lib/career/world';

export async function POST(request: Request) {
  const req = (await request.json()) as CoachRequest;
  if (!req || !(req.rivalId in TEAMS)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const plan = aiEnabled() ? await aiCoach(req) : ruleBasedCoach(req);
  return NextResponse.json(plan);
}
