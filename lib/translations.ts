export type TranslationId = 'default' | 'munir';

export interface TranslationOption {
  id: TranslationId;
  label: string;
}

/** Bangla translations a reader can switch between on a surah page. */
export const translationOptions: TranslationOption[] = [
  { id: 'default', label: 'ইসলামিক ফাউন্ডেশন বাংলাদেশ' },
  { id: 'munir', label: 'হাফেজ মুনির উদ্দীন আহমদ' }
];

export const TRANSLATION_STORAGE_KEY = 'banglaTranslation';
export const TRANSLATION_QUERY_KEY = 'tr';

export function isTranslationId(value: unknown): value is TranslationId {
  return translationOptions.some((option) => option.id === value);
}

/** One ayah of an alternative translation, keyed by the site's ayah number. */
export interface TranslatedAyah {
  /** null when this ayah's meaning is included in the previous ayah's translation */
  bangla: string | null;
  audio?: string;
  note?: string;
  /** [start, end] in seconds for each displayed word (text split on spaces), null if unmatched */
  words?: Array<[number, number] | null>;
}

export type TranslationMap = Record<string, TranslatedAyah>;
