/** Quotes are served in this many small files, each mixing ayahs from many surahs. */
export const QUOTE_CHUNK_COUNT = 100;

export interface Quote {
  suraId: number;
  ayah: number;
  bangla: string;
}

export interface QuoteTafsir {
  tafsir: string;
  previous?: string;
  next?: string;
}

/** Which file an ayah lives in, so a shared link can find it without an index. */
export function quoteChunkOf(suraId: number, ayah: number): number {
  return (suraId * 31 + ayah) % QUOTE_CHUNK_COUNT;
}

export function quoteKey(quote: Pick<Quote, 'suraId' | 'ayah'>): string {
  return `${quote.suraId}-${quote.ayah}`;
}

export function parseQuoteKey(key: string | null): { suraId: number; ayah: number } | null {
  const match = key?.match(/^(\d{1,3})-(\d{1,3})$/);
  return match ? { suraId: Number(match[1]), ayah: Number(match[2]) } : null;
}
