import fs from 'fs';
import path from 'path';
import { padSuraId } from './suras';
import type { Ayah } from './types';
import type { TranslatedAyah, TranslationMap } from '@/lib/translations';

interface MunirFile {
  ayahs: { ayah_number: number; bangla: string }[];
}

const munirDir = path.join(process.cwd(), 'lib', 'data', 'translations', 'munir');
const munirAudioDir = path.join(process.cwd(), 'public', 'audio', 'bn-munir');

function readMunir(suraId: number): Map<number, string> {
  const file = path.join(munirDir, `${padSuraId(suraId)}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as MunirFile;
  return new Map(data.ayahs.map((a) => [a.ayah_number, a.bangla]));
}

/** Audio path, only when the MP3 has actually been generated. */
function munirAudio(suraId: number, ayah: number): string | undefined {
  const name = `${suraId}-${ayah}.mp3`;
  return fs.existsSync(path.join(munirAudioDir, name)) ? `/audio/bn-munir/${name}` : undefined;
}

type Timings = Record<string, Array<[number, number] | null>>;
const timingsCache = new Map<number, Timings>();

/** Word timings written by scripts/cut-elevenlabs.js, if this surah has them. */
function readTimings(suraId: number): Timings {
  if (!timingsCache.has(suraId)) {
    const file = path.join(munirDir, 'timings', `${padSuraId(suraId)}.json`);
    timingsCache.set(suraId, fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Timings) : {});
  }
  return timingsCache.get(suraId)!;
}

function entry(suraId: number, ayah: number, texts: Map<number, string>): TranslatedAyah {
  const audio = munirAudio(suraId, ayah);
  const words = audio ? readTimings(suraId)[String(ayah)] : undefined;
  return { bangla: texts.get(ayah) ?? null, audio, ...(words && words.length ? { words } : {}) };
}

/**
 * Map the Munir translation onto the site's ayah numbering.
 *
 * - Every surah except At-Tawbah starts with Bismillah as ayah "0" on the site. Munir
 *   translates Bismillah only once, as Al-Fatiha 1:1, so that text and audio are reused.
 * - Al-Fatiha: Munir counts Bismillah as ayah 1 (7 ayahs), while the site shows it as
 *   ayah 0 and splits the last ayah into 6 and 7. So site n → Munir n+1 for 0–5,
 *   site 6 → Munir 7, and site 7 is covered by that same translation.
 */
export function buildMunirMap(suraId: number, siteAyahs: Ayah[]): TranslationMap {
  const texts = readMunir(suraId);
  const fatiha = suraId === 1 ? texts : readMunir(1);
  const map: TranslationMap = {};

  for (const ayah of siteAyahs) {
    const n = Number(ayah.number);
    if (suraId === 1) {
      if (n <= 5) map[ayah.number] = entry(1, n + 1, texts);
      else if (n === 6) map[ayah.number] = entry(1, 7, texts);
      else map[ayah.number] = { bangla: null, note: 'এই অংশের অনুবাদ আগের আয়াতের সাথে দেওয়া হয়েছে' };
    } else if (n === 0) {
      map[ayah.number] = entry(1, 1, fatiha);
    } else {
      map[ayah.number] = entry(suraId, n, texts);
    }
  }
  return map;
}
