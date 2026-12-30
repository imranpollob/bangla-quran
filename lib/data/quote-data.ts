import { loadAyahsForSura, loadTafsirForSura } from './loader';
import { quoteList } from './quote-list';
import type { Quote, QuoteTafsir } from '@/lib/quotes';

/** Drops the reference stored in front of each ayah, e.g. "২-১৫৩ : …". */
function cleanBangla(bangla: string): string {
  return (
    bangla
      .replace(/^[০-৯]+-[০-৯]+\s*:\s*/, '')
      // A few words have the two halves of "ো" typed in the wrong order, which breaks the letter.
      .replace(/\u09be\u09c7/g, '\u09cb')
      .trim()
  );
}

async function banglaOf(suraId: number, ayah: number): Promise<string | undefined> {
  // Ayah 0 is the Bismillah that opens each surah.
  if (ayah < 1) return undefined;
  const found = (await loadAyahsForSura(suraId)).find((item) => Number(item.number) === ayah);
  return found && cleanBangla(found.bangla);
}

export function listQuoteRefs(): { suraId: number; ayah: number }[] {
  return Object.entries(quoteList).flatMap(([suraId, ayahs]) =>
    ayahs.map((ayah) => ({ suraId: Number(suraId), ayah }))
  );
}

export async function loadQuotes(): Promise<Quote[]> {
  return Promise.all(
    listQuoteRefs().map(async ({ suraId, ayah }) => {
      const bangla = await banglaOf(suraId, ayah);
      if (!bangla) throw new Error(`quote-list.ts: ayah ${suraId}:${ayah} does not exist`);
      return { suraId, ayah, bangla };
    })
  );
}

export async function loadQuoteTafsir(suraId: number, ayah: number): Promise<QuoteTafsir> {
  const [tafsirs, previous, next] = await Promise.all([
    loadTafsirForSura(suraId),
    banglaOf(suraId, ayah - 1),
    banglaOf(suraId, ayah + 1)
  ]);
  return { tafsir: tafsirs[ayah] ?? '', previous, next };
}
