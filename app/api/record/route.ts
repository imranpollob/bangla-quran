import { promises as fs } from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import {
  isDev,
  listRecorded,
  readTranslation,
  recordingPath,
  recordingsDir,
  toInt
} from '@/lib/record/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const notFound = () => new NextResponse('Not found', { status: 404 });

// GET /api/record?sura=2 -> ayah texts for that sura + which ayahs are recorded
export async function GET(request: Request) {
  if (!isDev) return notFound();
  const sura = toInt(new URL(request.url).searchParams.get('sura'), 1, 114);
  if (!sura) return NextResponse.json({ error: 'bad sura' }, { status: 400 });

  const [translation, recorded] = await Promise.all([readTranslation(sura), listRecorded()]);
  const counts: Record<number, number> = {};
  for (const [s, list] of Object.entries(recorded)) counts[Number(s)] = list.length;

  return NextResponse.json({
    sura,
    name: translation.surah_name,
    ayahs: translation.ayahs.map((a) => ({ n: a.ayah_number, text: a.bangla })),
    recorded: recorded[sura] || [],
    counts
  });
}

// POST multipart: sura, ayah, audio (WAV). Re-recording overwrites the earlier take.
export async function POST(request: Request) {
  if (!isDev) return notFound();
  const form = await request.formData();
  const sura = toInt(form.get('sura'), 1, 114);
  const ayah = toInt(form.get('ayah'), 0, 300);
  const audio = form.get('audio');
  if (!sura || ayah === null || !(audio instanceof Blob) || audio.size < 100) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }

  await fs.mkdir(recordingsDir, { recursive: true });
  const target = recordingPath(sura, ayah);
  await fs.writeFile(target, Buffer.from(await audio.arrayBuffer()));
  return NextResponse.json({
    ok: true,
    file: path.relative(process.cwd(), target)
  });
}
