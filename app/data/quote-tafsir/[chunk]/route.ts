import { NextResponse } from 'next/server';
import { loadQuoteTafsirChunk, quoteChunkParams } from '@/lib/data/quote-chunks';

// Pre-rendered at build time as small static JSON files.
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return quoteChunkParams();
}

export async function GET(_request: Request, { params }: { params: { chunk: string } }) {
  return NextResponse.json(await loadQuoteTafsirChunk(Number(params.chunk)));
}
