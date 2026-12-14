import { NextResponse } from 'next/server';
import { aiScene, type SceneRequest } from '@/lib/ai/scene';

export async function POST(request: Request) {
  let req: SceneRequest;
  try {
    req = (await request.json()) as SceneRequest;
  } catch {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  if (!req?.eventId || !Array.isArray(req.lines) || !Array.isArray(req.cast) || req.lines.length > 12 || req.cast.length > 6) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  return NextResponse.json(await aiScene(req));
}
