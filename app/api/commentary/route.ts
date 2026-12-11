import { NextResponse } from 'next/server';
import { aiCommentary } from '@/lib/ai/story';

export async function POST(request: Request) {
  const { moment, situation } = (await request.json()) as { moment?: string; situation?: string };
  if (!moment) return NextResponse.json({ line: null });
  const line = await aiCommentary(String(moment).slice(0, 300), String(situation ?? '').slice(0, 200));
  return NextResponse.json({ line });
}
