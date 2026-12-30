import { loadAyahsForSura, loadTafsirForSura } from './loader';
import { suraList } from './suras';
import { QUOTE_CHUNK_COUNT, quoteChunkOf, quoteKey, type Quote, type QuoteTafsir } from '@/lib/quotes';

// Shorter ayahs, such as "মহাপ্রলয় কী?", say too little on their own.
const MIN_BANGLA_LENGTH = 20;
// Far longer than any ayah that fits the card; the card itself makes the final decision.
const MAX_BANGLA_LENGTH = 600;

/** The translation stores each ayah with its reference in front, e.g. "২-১৫৩ : …". */
function stripReference(bangla: string): string {
  return bangla.replace(/^[০-৯]+-[০-৯]+\s*:\s*/, '').trim();
}

/** False for ayahs whose sentence carries on into the next one, e.g. ending in a comma. */
function endsSentence(bangla: string): boolean {
  return /[।!?.]['’”"\s]*$/.test(bangla);
}

async function buildAllQuotes(): Promise<Quote[][]> {
  const chunks: Quote[][] = Array.from({ length: QUOTE_CHUNK_COUNT }, () => []);
  for (const sura of suraList) {
    for (const item of await loadAyahsForSura(sura.id)) {
      const ayah = Number(item.number);
      const bangla = stripReference(item.bangla);
      // Ayah 0 is the Bismillah that opens each surah.
      if (ayah === 0 || !endsSentence(bangla)) continue;
      if (bangla.length < MIN_BANGLA_LENGTH || bangla.length > MAX_BANGLA_LENGTH) continue;
      chunks[quoteChunkOf(sura.id, ayah)].push({
        suraId: sura.id,
        ayah,
        bangla
      });
    }
  }
  return chunks;
}

let allQuotes: Promise<Quote[][]> | undefined;

export async function loadQuoteChunk(chunk: number): Promise<Quote[]> {
  allQuotes ??= buildAllQuotes();
  return (await allQuotes)[chunk];
}

export async function loadQuoteTafsirChunk(chunk: number): Promise<Record<string, QuoteTafsir>> {
  const result: Record<string, QuoteTafsir> = {};
  for (const quote of await loadQuoteChunk(chunk)) {
    const [ayahs, tafsirs] = await Promise.all([
      loadAyahsForSura(quote.suraId),
      loadTafsirForSura(quote.suraId)
    ]);
    const banglaOf = (ayah: number) => {
      const found = ayah > 0 && ayahs.find((item) => Number(item.number) === ayah);
      return found ? stripReference(found.bangla) : undefined;
    };
    result[quoteKey(quote)] = {
      tafsir: tafsirs[quote.ayah] ?? '',
      previous: banglaOf(quote.ayah - 1),
      next: banglaOf(quote.ayah + 1)
    };
  }
  return result;
}

export function quoteChunkParams() {
  return Array.from({ length: QUOTE_CHUNK_COUNT }, (_, chunk) => ({ chunk: String(chunk) }));
}
