import { promises as fs } from 'fs';
import { NextResponse } from 'next/server';
import { isDev, recordingPath, toInt } from '@/lib/record/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET /api/record/audio?sura=2&ayah=5 -> the current WAV take
export async function GET(request: Request) {
  if (!isDev) return new NextResponse('Not found', { status: 404 });
  const params = new URL(request.url).searchParams;
  const sura = toInt(params.get('sura'), 1, 114);
  const ayah = toInt(params.get('ayah'), 0, 300);
  if (!sura || ayah === null) return new NextResponse('bad request', { status: 400 });

  try {
    const data = await fs.readFile(recordingPath(sura, ayah));
    return new NextResponse(data, {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' }
    });
  } catch {
    return new NextResponse('Not recorded', { status: 404 });
  }
}
