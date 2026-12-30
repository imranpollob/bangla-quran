import { NextResponse } from 'next/server';
import { loadQuotes } from '@/lib/data/quote-data';

// Pre-rendered at build time as one small static JSON file.
export const dynamic = 'force-static';

export async function GET() {
  return NextResponse.json(await loadQuotes());
}
