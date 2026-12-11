import { NextResponse } from 'next/server';
import { aiStory, type StoryRequest } from '@/lib/ai/story';

export async function POST(request: Request) {
  const req = (await request.json()) as StoryRequest;
  if (!req?.card?.situation) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  return NextResponse.json(await aiStory(req));
}
