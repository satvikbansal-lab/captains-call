import { NextResponse } from 'next/server';
import { aiUmpire, type UmpireRequest } from '@/lib/ai/umpire';

export async function POST(request: Request) {
  const req = (await request.json()) as UmpireRequest;
  if (!req?.description) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  return NextResponse.json(await aiUmpire({ description: String(req.description).slice(0, 400), ruleRefs: (req.ruleRefs ?? []).slice(0, 5) }));
}
