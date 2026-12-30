import { NextResponse } from 'next/server';
import { listQuoteRefs, loadQuoteTafsir } from '@/lib/data/quote-data';
import { parseQuoteKey, quoteKey } from '@/lib/quotes';

// Pre-rendered at build time as small static JSON files.
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return listQuoteRefs().map((ref) => ({ ayah: quoteKey(ref) }));
}

export async function GET(_request: Request, { params }: { params: { ayah: string } }) {
  const ref = parseQuoteKey(params.ayah);
  if (!ref) return NextResponse.json({ error: 'Unknown ayah' }, { status: 404 });
  return NextResponse.json(await loadQuoteTafsir(ref.suraId, ref.ayah));
}
