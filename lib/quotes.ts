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

export function quoteKey(quote: Pick<Quote, 'suraId' | 'ayah'>): string {
  return `${quote.suraId}-${quote.ayah}`;
}

export function parseQuoteKey(key: string | null): { suraId: number; ayah: number } | null {
  const match = key?.match(/^(\d{1,3})-(\d{1,3})$/);
  return match ? { suraId: Number(match[1]), ayah: Number(match[2]) } : null;
}
