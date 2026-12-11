import { promises as fs } from 'fs';
import path from 'path';

/** Which translation the recorder is for. Recordings live in recordings/<id>/. */
export const TRANSLATION_ID = 'munir';

export const isDev = process.env.NODE_ENV === 'development';

export const translationDir = path.join(process.cwd(), 'lib', 'data', 'translations', TRANSLATION_ID);
export const recordingsDir = path.join(process.cwd(), 'recordings', TRANSLATION_ID);
export const takesDir = path.join(recordingsDir, 'takes');

export interface TranslationFile {
  surah_number: number;
  surah_name: string;
  total_ayah: number;
  ayahs: { ayah_number: number; bangla: string }[];
}

export function toInt(value: unknown, min: number, max: number): number | null {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export async function readTranslation(sura: number): Promise<TranslationFile> {
  const file = path.join(translationDir, `${String(sura).padStart(3, '0')}.json`);
  return JSON.parse(await fs.readFile(file, 'utf8')) as TranslationFile;
}

export function recordingPath(sura: number, ayah: number): string {
  return path.join(recordingsDir, `${sura}-${ayah}.wav`);
}

/** Map of sura -> recorded ayah numbers, from the files on disk. */
export async function listRecorded(): Promise<Record<number, number[]>> {
  const out: Record<number, number[]> = {};
  let names: string[] = [];
  try {
    names = await fs.readdir(recordingsDir);
  } catch {
    return out;
  }
  for (const name of names) {
    const m = /^(\d+)-(\d+)\.wav$/.exec(name);
    if (!m) continue;
    const s = Number(m[1]);
    (out[s] ||= []).push(Number(m[2]));
  }
  for (const s of Object.keys(out)) out[Number(s)].sort((a, b) => a - b);
  return out;
}
