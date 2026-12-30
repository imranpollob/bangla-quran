import type { SuraMeta } from '@/lib/data/suras';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function toLatinDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BN_DIGITS.indexOf(digit)));
}

// "য়" can be typed as one character or as য + nukta; NFC makes both the same.
function normalize(text: string): string {
  return text.normalize('NFC').toLowerCase();
}

/**
 * Finds suras by name or number, in Bangla or English.
 * Numbers match by prefix: "6" gives 6 and 60-69. Leading zeros and a
 * leading "সূরা" / "surah" are ignored, so "006" and "সূরা ৬" work too.
 */
export function searchSuras(suras: SuraMeta[], query: string): SuraMeta[] {
  const q = normalize(toLatinDigits(query.trim()));
  if (!q) return suras;

  const number = q.match(/^(?:(?:সূরা|সুরা|surah?)\s*)?0*(\d+)$/)?.[1];
  if (number) return suras.filter((sura) => String(sura.id).startsWith(number));

  return suras.filter(
    (sura) =>
      normalize(sura.nameBn).includes(q) ||
      normalize(sura.nameAr).includes(q) ||
      sura.slug.includes(q) ||
      sura.keywords.some((keyword) => normalize(keyword).includes(q))
  );
}
