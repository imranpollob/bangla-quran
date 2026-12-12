import { NextResponse } from 'next/server';
import { loadAyahsForSura } from '@/lib/data/loader';
import { suraList } from '@/lib/data/suras';
import { buildMunirMap } from '@/lib/data/translation-map';

// Pre-rendered at build time: one small JSON file per surah, fetched only when a
// reader switches to this translation, so normal page size stays the same.
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return suraList.map((sura) => ({ tr: 'munir', id: String(sura.id) }));
}

export async function GET(_request: Request, { params }: { params: { tr: string; id: string } }) {
  const suraId = Number(params.id);
  if (params.tr !== 'munir' || !suraList.some((s) => s.id === suraId)) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const ayahs = await loadAyahsForSura(suraId);
  return NextResponse.json(buildMunirMap(suraId, ayahs));
}
