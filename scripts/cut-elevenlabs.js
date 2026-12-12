#!/usr/bin/env node

/**
 * Cut one ElevenLabs passage (a whole surah, or several ayahs read in one go) into
 * per-ayah MP3s, and save word timings so the site can highlight the word being read.
 *
 *   node scripts/cut-elevenlabs.js --sura=1 --audio=fatiha.mp3 --words=fatiha-words.json
 *   node scripts/cut-elevenlabs.js --sura=2 --first-ayah=20 --audio=p2.mp3 --words=p2.json
 *
 * --words is ElevenLabs' word list for the passage: [{ "text", "start", "end" }, ...],
 * one entry per whitespace-separated token of the speech text, tags included.
 *
 * Writes:
 *   public/audio/bn-munir/{sura}-{ayah}.mp3                 (56 kbps mono, -16 LUFS)
 *   lib/data/translations/munir/timings/{sss}.json          { ayah: [[start,end] | null per displayed word] }
 *
 * Each ayah is cut at the quietest point between the last word of one ayah and the
 * first word of the next. No silence is trimmed afterwards, so the word times stay exact.
 * Needs ffmpeg and Node 18+. Reads ELEVENLABS_TEXT_DIR from .env.local like the generator.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = process.cwd();
for (const line of (fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : '').split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const SURA = Number(arg('sura'));
const FIRST = Number(arg('first-ayah', 1));
const AUDIO = arg('audio');
const WORDS = arg('words');
const TEXT_DIR =
  arg('text-dir', null) ||
  process.env.ELEVENLABS_TEXT_DIR ||
  path.join(ROOT, '..', 'quran-text-audio-image-verse-by-verse', 'text', 'bangla-translation', 'Hafiz Munir Uddin Ahmed', 'elevenlabs');
const DISPLAY_DIR = path.join(ROOT, 'lib', 'data', 'translations', 'munir');
const DEST = path.resolve(ROOT, arg('dest', path.join('public', 'audio', 'bn-munir')));
const TIMINGS_DIR = path.join(DISPLAY_DIR, 'timings');
const SR = 16000;
// Silence added before each ayah (seconds) so playback never starts abruptly;
// word timings are shifted by the same amount.
const LEAD = 0.12;
const pad = (n) => String(n).padStart(3, '0');

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => p.kill('SIGKILL'), 60000);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('exit', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve(err) : reject(new Error(`${cmd} exited ${code}\n${err.slice(-500)}`));
    });
  });
}

const tokens = (text) => text.trim().split(/\s+/);

/** Mark which tokens of the speech text are inside [tags]. */
function tagMask(toks) {
  let inTag = false;
  return toks.map((t) => {
    const starts = t.startsWith('[');
    const isTag = inTag || starts;
    if (starts) inTag = true;
    if (inTag && t.endsWith(']')) inTag = false;
    return isTag;
  });
}

/** Letters only, so "(সরল" , "সরল" and "রব-এর"/"রবের" compare by their letters. */
const letters = (s) => s.normalize('NFD').replace(/[^ঀ-৿\p{L}\p{N}]/gu, '').replace(/[।॥]/g, '');

/**
 * Give each displayed word the time span of the spoken words its letters line up with.
 * Character-level LCS handles joined or split words and removed brackets.
 */
function alignDisplay(displayText, spoken) {
  const dTok = tokens(displayText);
  const dChars = [];
  dTok.forEach((t, i) => [...letters(t)].forEach((c) => dChars.push([c, i])));
  const sChars = [];
  spoken.forEach((w, i) => [...letters(w.text)].forEach((c) => sChars.push([c, i])));
  const n = dChars.length;
  const m = sChars.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = dChars[i][0] === sChars[j][0] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hits = dTok.map(() => new Set());
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (dChars[i][0] === sChars[j][0]) {
      hits[dChars[i][1]].add(sChars[j][1]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return hits.map((set) => {
    if (!set.size) return null;
    const ids = [...set];
    const start = Math.min(...ids.map((k) => spoken[k].start));
    const end = Math.max(...ids.map((k) => spoken[k].end));
    return [Number(start.toFixed(3)), Number(end.toFixed(3))];
  });
}

function decode(file) {
  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], {
    maxBuffer: 1 << 30
  });
  if (out.status !== 0) throw new Error(`ffmpeg could not read ${file}`);
  const pcm = new Int16Array(out.stdout.buffer, out.stdout.byteOffset, out.stdout.length / 2);
  return pcm;
}

/** Time of the quietest 20 ms window between from and to (seconds). */
function quietest(pcm, from, to) {
  const hop = SR / 100;
  let best = from;
  let bestE = Infinity;
  for (let t = Math.max(0, from); t + 0.02 <= to; t += 0.01) {
    const a = Math.floor(t * SR);
    let e = 0;
    for (let k = a; k < a + 2 * hop && k < pcm.length; k++) e += pcm[k] * pcm[k];
    if (e < bestE) {
      bestE = e;
      best = t + 0.01;
    }
  }
  return best;
}

async function encode(input, start, end, output) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-'));
  try {
    const piece = path.join(tmp, 'piece.wav');
    await run('ffmpeg', ['-y', '-i', input, '-ss', start.toFixed(3), '-to', end.toFixed(3), '-af', `highpass=f=60,afade=t=in:d=0.01,adelay=${Math.round(LEAD * 1000)}:all=1,apad=pad_dur=0.15`, piece]);
    const LOUD = 'I=-16:TP=-1.5:LRA=11';
    const log = await run('ffmpeg', ['-i', piece, '-af', `loudnorm=${LOUD}:print_format=json`, '-f', 'null', '-']);
    const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
    const measured = `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
    fs.mkdirSync(path.dirname(output), { recursive: true });
    await run('ffmpeg', ['-y', '-i', piece, '-af', `loudnorm=${LOUD}:${measured}`, '-ar', '44100', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '56k', output]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  if (!SURA || !AUDIO || !WORDS) throw new Error('Usage: --sura=N --audio=file.mp3 --words=words.json [--first-ayah=N]');
  const speech = JSON.parse(fs.readFileSync(path.join(TEXT_DIR, `${pad(SURA)}.json`), 'utf8')).ayahs;
  const display = new Map(
    JSON.parse(fs.readFileSync(path.join(DISPLAY_DIR, `${pad(SURA)}.json`), 'utf8')).ayahs.map((a) => [a.ayah_number, a.bangla])
  );
  const words = JSON.parse(fs.readFileSync(WORDS, 'utf8'));

  // Assign the passage's words to consecutive ayahs, starting at --first-ayah.
  const ayahs = [];
  let w = 0;
  for (const a of speech.filter((x) => x.ayah_number >= FIRST)) {
    if (w >= words.length) break;
    const toks = tokens(a.bangla);
    const mask = tagMask(toks);
    const mine = words.slice(w, w + toks.length);
    mine.forEach((word, k) => {
      if (letters(word.text) !== letters(toks[k]) && !mask[k])
        throw new Error(`Ayah ${a.ayah_number}: word "${word.text}" does not match text "${toks[k]}" — check --first-ayah`);
    });
    ayahs.push({ n: a.ayah_number, spoken: mine.filter((_, k) => !mask[k]) });
    w += toks.length;
  }
  if (w !== words.length) throw new Error(`Used ${w} of ${words.length} words; the passage and the text don't line up`);

  const pcm = decode(AUDIO);
  const duration = pcm.length / SR;
  const timingsFile = path.join(TIMINGS_DIR, `${pad(SURA)}.json`);
  const timings = fs.existsSync(timingsFile) ? JSON.parse(fs.readFileSync(timingsFile, 'utf8')) : {};

  for (let i = 0; i < ayahs.length; i++) {
    const a = ayahs[i];
    const first = a.spoken[0];
    const last = a.spoken[a.spoken.length - 1];
    const prev = ayahs[i - 1];
    const next = ayahs[i + 1];
    const start = prev ? quietest(pcm, prev.spoken[prev.spoken.length - 1].end - 0.15, first.start) : Math.max(0, first.start - 0.2);
    const end = next ? quietest(pcm, last.end - 0.15, next.spoken[0].start) : Math.min(duration, last.end + 0.4);
    await encode(AUDIO, start, end, path.join(DEST, `${SURA}-${a.n}.mp3`));

    const rel = a.spoken.map((x) => ({ text: x.text, start: Math.max(0, x.start - start) + LEAD, end: Math.max(0, x.end - start) + LEAD }));
    const shown = display.get(a.n);
    timings[a.n] = shown ? alignDisplay(shown, rel) : [];
    const matched = timings[a.n].filter(Boolean).length;
    console.log(`${SURA}-${a.n}: ${start.toFixed(2)}s → ${end.toFixed(2)}s, ${matched}/${timings[a.n].length} displayed words timed`);
  }

  fs.mkdirSync(TIMINGS_DIR, { recursive: true });
  fs.writeFileSync(timingsFile, JSON.stringify(timings));
  console.log(`Saved ${path.relative(ROOT, timingsFile)}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
