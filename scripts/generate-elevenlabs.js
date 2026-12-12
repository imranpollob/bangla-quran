#!/usr/bin/env node

/**
 * Generate the Hafiz Munir Uddin Ahmed Bangla translation audio with ElevenLabs.
 *
 * Reads the speech-prepared text (with [emotion] and [pause] tags) and writes one MP3
 * per ayah in the site's format:  public/audio/bn-munir/{sura}-{ayah}.mp3
 *
 * Setup: create .env.local in the repo root (it is git-ignored):
 *   ELEVENLABS_API_KEY=...
 *   ELEVENLABS_VOICE_ID=8ZamdkVwACT3PpoOpHL9
 *   ELEVENLABS_TEXT_DIR=/Users/you/Coding/quran-text-audio-image-verse-by-verse/text/bangla-translation/Hafiz Munir Uddin Ahmed/elevenlabs
 * Needs Node 18+ and ffmpeg (brew install ffmpeg).
 *
 * Usage:
 *   node scripts/generate-elevenlabs.js --sura=1 --dry-run     # show characters, spend nothing
 *   node scripts/generate-elevenlabs.js --sura=1               # generate Al-Fatiha
 *   node scripts/generate-elevenlabs.js --sura=2 --from=100    # resume a surah from ayah 100
 *   node scripts/generate-elevenlabs.js --only=2-255 --force   # regenerate one ayah
 *
 * Modes:
 *   --mode=stitch   (default) one request per ayah, with request stitching: each request
 *                   passes the request ids of up to 3 previous ayahs and the neighbouring
 *                   ayahs' text, so tone and emotion carry from ayah to ayah.
 *   --mode=passage  the whole surah (or --only range) in one request, then cut into ayahs
 *                   using ElevenLabs' character timestamps. Keeps the most flow; for long
 *                   surahs the text is split into passages under the character limit.
 *
 * Other options:
 *   --context-text=0      don't send previous_text / next_text (request ids only)
 *   --context-chars=200   how much neighbouring text to send
 *   --stability=0.5 --similarity=0.75
 *   --dest=DIR            where processed MP3s go (default public/audio/bn-munir)
 *   --force               regenerate even if the raw file exists
 *
 * Raw ElevenLabs downloads are kept in generated/elevenlabs/ (git-ignored) so an ayah is
 * never paid for twice; reprocessing only re-runs ffmpeg. A manifest records, per ayah,
 * the request id, the billed characters (from the response header) and the settings.
 */

const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = process.cwd();

// ---------- config ----------------------------------------------------------
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnvFile(path.join(ROOT, '.env.local'));

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const API_KEY = process.env.ELEVENLABS_API_KEY;
const VOICE_ID = arg('voice', process.env.ELEVENLABS_VOICE_ID || '8ZamdkVwACT3PpoOpHL9');
const MODEL_ID = arg('model', 'eleven_v4');
const LANGUAGE = 'bn';
const MODE = arg('mode', 'stitch');
const TEXT_DIR =
  arg('text-dir', null) ||
  process.env.ELEVENLABS_TEXT_DIR ||
  path.join(
    ROOT,
    '..',
    'quran-text-audio-image-verse-by-verse',
    'text',
    'bangla-translation',
    'Hafiz Munir Uddin Ahmed',
    'elevenlabs'
  );
const DEST = path.resolve(ROOT, arg('dest', path.join('public', 'audio', 'bn-munir')));
const RAW_DIR = path.join(ROOT, 'generated', 'elevenlabs', MODE);
const MANIFEST = path.join(ROOT, 'generated', 'elevenlabs', 'manifest.json');
const STABILITY = Number(arg('stability', 0.5));
const SIMILARITY = Number(arg('similarity', 0.75));
const CONTEXT_TEXT = arg('context-text', '1') !== '0';
const CONTEXT_CHARS = Number(arg('context-chars', 200));
const PASSAGE_LIMIT = 9000; // stay under the 10,000 character request cap
const FORCE = flag('force');
const DRY = flag('dry-run');
const SURA = arg('sura', null);
const FROM = Number(arg('from', 1));
const ONLY = arg('only', null); // "2-255" or "2-255:260"
const BITRATE = 56; // same as public/audio/bt

// ---------- helpers ---------------------------------------------------------
const stripTags = (t) => t.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seedFor = (sura, ayah) => sura * 1000 + ayah;

function run(cmd, cmdArgs, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, cmdArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('exit', () => clearTimeout(timer));
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('exit', (code) =>
      code === 0 ? resolve(err) : reject(new Error(`${cmd} exited ${code}\n${err.slice(-600)}`))
    );
  });
}

function readSura(sura) {
  const file = path.join(TEXT_DIR, `${String(sura).padStart(3, '0')}.json`);
  if (!fs.existsSync(file)) throw new Error(`Speech text not found: ${file}\nSet ELEVENLABS_TEXT_DIR in .env.local`);
  return JSON.parse(fs.readFileSync(file, 'utf8')).ayahs.map((a) => ({ n: a.ayah_number, text: a.bangla.trim() }));
}

function loadManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  } catch {
    return {};
  }
}
function saveManifest(m) {
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 1));
}

function voiceSettings() {
  return { stability: STABILITY, similarity_boost: SIMILARITY };
}

async function callApi(endpoint, body) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}${endpoint}?output_format=mp3_44100_128`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.ok) return res;
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const wait = 2000 * attempt;
      console.warn(`  ${res.status}, retrying in ${wait / 1000}s…`);
      await sleep(wait);
      continue;
    }
    throw new Error(`ElevenLabs ${res.status}: ${text.slice(0, 500)}`);
  }
}

const billed = (res) =>
  Number(res.headers.get('character-cost') || res.headers.get('x-character-count') || NaN);

// ---------- post-processing: trim, loudness, site format --------------------
const TRIM = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.15:detection=peak';
const PRE = ['highpass=f=60', TRIM, 'areverse', TRIM, 'areverse'].join(',');
const LOUD = 'I=-16:TP=-1.5:LRA=11';

// Trimming and loudness run as separate ffmpeg steps: combining areverse with a
// second loudnorm pass in one filter graph can stall ffmpeg on some clips.
async function toSiteMp3(input, output) {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'el-norm-'));
  try {
    const trimmed = path.join(tmp, 'trimmed.wav');
    await run('ffmpeg', ['-y', '-hide_banner', '-i', input, '-af', PRE, trimmed], 60000);
    const log = await run('ffmpeg', ['-hide_banner', '-i', trimmed, '-af', `loudnorm=${LOUD}:print_format=json`, '-f', 'null', '-'], 60000);
    const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
    const measured = `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
    await fsp.mkdir(path.dirname(output), { recursive: true });
    await run('ffmpeg', [
      '-y', '-hide_banner', '-i', trimmed, '-af', `loudnorm=${LOUD}:${measured}`,
      '-ar', '44100', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', `${BITRATE}k`, output
    ], 60000);
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true });
  }
}

// ---------- stitch mode -----------------------------------------------------
async function generateStitched(sura, ayahs, targets, manifest) {
  const recentIds = []; // request ids of the ayahs just before, in order
  let totalBilled = 0;
  for (let i = 0; i < ayahs.length; i++) {
    const a = ayahs[i];
    const key = `${sura}-${a.n}`;
    const raw = path.join(RAW_DIR, `${key}.mp3`);
    const entry = manifest[key];
    const reusable =
      !FORCE && fs.existsSync(raw) && entry && entry.hash === sha(a.text) && entry.mode === MODE && entry.model === MODEL_ID;

    if (!targets.has(a.n)) {
      // not generating this one, but its request id (if recent) can still give context
      if (entry && entry.requestId && Date.now() - entry.at < 110 * 60 * 1000) recentIds.push(entry.requestId);
      continue;
    }
    if (reusable) {
      console.log(`${key}: already generated, reprocessing`);
      if (entry.requestId && Date.now() - entry.at < 110 * 60 * 1000) recentIds.push(entry.requestId);
    } else {
      const body = {
        text: a.text,
        model_id: MODEL_ID,
        language_code: LANGUAGE,
        seed: seedFor(sura, a.n),
        voice_settings: voiceSettings()
      };
      const prevIds = recentIds.slice(-3);
      if (prevIds.length) body.previous_request_ids = prevIds;
      if (CONTEXT_TEXT) {
        const prev = ayahs[i - 1] && stripTags(ayahs[i - 1].text);
        const next = ayahs[i + 1] && stripTags(ayahs[i + 1].text);
        if (prev) body.previous_text = prev.slice(-CONTEXT_CHARS);
        if (next) body.next_text = next.slice(0, CONTEXT_CHARS);
      }
      const res = await callApi('', body);
      const audio = Buffer.from(await res.arrayBuffer());
      await fsp.mkdir(RAW_DIR, { recursive: true });
      await fsp.writeFile(raw, audio);
      const requestId = res.headers.get('request-id');
      const cost = billed(res);
      totalBilled += Number.isFinite(cost) ? cost : 0;
      manifest[key] = {
        mode: MODE, model: MODEL_ID, voice: VOICE_ID, seed: body.seed, hash: sha(a.text),
        chars: a.text.length, billed: cost, requestId, at: Date.now(),
        stitched: { previousIds: prevIds.length, contextText: CONTEXT_TEXT }
      };
      saveManifest(manifest);
      if (requestId) recentIds.push(requestId);
      console.log(`${key}: ${a.text.length} chars sent, billed ${cost}, context ids ${prevIds.length}`);
    }
    await toSiteMp3(raw, path.join(DEST, `${key}.mp3`));
  }
  return totalBilled;
}

// ---------- passage mode ----------------------------------------------------
function passages(ayahs) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const a of ayahs) {
    if (cur.length && len + a.text.length + 2 > PASSAGE_LIMIT) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(a);
    len += a.text.length + 2;
  }
  if (cur.length) out.push(cur);
  return out;
}

// Find each ayah's start time in the alignment by matching its first spoken characters.
function ayahBoundaries(group, alignment) {
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  const spoken = chars.join('');
  const times = [];
  let from = 0;
  for (const a of group) {
    const probe = stripTags(a.text).replace(/\s+/g, ' ').slice(0, 12);
    const idx = spoken.indexOf(probe, from);
    if (idx === -1) throw new Error(`could not align ayah ${a.n} (probe "${probe}")`);
    times.push({ n: a.n, startIdx: idx });
    from = idx + probe.length;
  }
  // cut in the middle of the silence before each ayah
  return times.map((t, i) => {
    const startChar = t.startIdx;
    const prevEnd = i === 0 ? 0 : ends[Math.max(0, startChar - 1)];
    const cutStart = i === 0 ? 0 : (prevEnd + starts[startChar]) / 2;
    const next = times[i + 1];
    const cutEnd = next ? (ends[Math.max(0, next.startIdx - 1)] + starts[next.startIdx]) / 2 : null;
    return { n: t.n, start: cutStart, end: cutEnd };
  });
}

async function generatePassages(sura, ayahs, targets, manifest) {
  const wanted = ayahs.filter((a) => targets.has(a.n));
  let totalBilled = 0;
  for (const group of passages(wanted)) {
    const key = `${sura}-${group[0].n}_${group[group.length - 1].n}`;
    const text = group.map((a) => a.text).join('\n\n');
    const raw = path.join(RAW_DIR, `${key}.mp3`);
    const alignFile = path.join(RAW_DIR, `${key}.json`);
    let alignment;
    if (!FORCE && fs.existsSync(raw) && fs.existsSync(alignFile) && manifest[key]?.hash === sha(text)) {
      alignment = JSON.parse(fs.readFileSync(alignFile, 'utf8'));
      console.log(`${key}: already generated, re-cutting`);
    } else {
      const res = await callApi('/with-timestamps', {
        text,
        model_id: MODEL_ID,
        language_code: LANGUAGE,
        seed: seedFor(sura, group[0].n),
        voice_settings: voiceSettings()
      });
      const data = await res.json();
      alignment = data.normalized_alignment || data.alignment;
      if (!alignment) throw new Error('No timestamps returned; this model may not support /with-timestamps');
      await fsp.mkdir(RAW_DIR, { recursive: true });
      await fsp.writeFile(raw, Buffer.from(data.audio_base64, 'base64'));
      await fsp.writeFile(alignFile, JSON.stringify(alignment));
      const cost = billed(res);
      totalBilled += Number.isFinite(cost) ? cost : 0;
      manifest[key] = { mode: MODE, model: MODEL_ID, voice: VOICE_ID, hash: sha(text), chars: text.length, billed: cost, requestId: res.headers.get('request-id'), at: Date.now() };
      saveManifest(manifest);
      console.log(`${key}: ${text.length} chars sent, billed ${cost}`);
    }
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'el-'));
    try {
      for (const cut of ayahBoundaries(group, alignment)) {
        const piece = path.join(tmp, `${sura}-${cut.n}.wav`);
        const range = ['-ss', cut.start.toFixed(3)];
        if (cut.end !== null) range.push('-to', cut.end.toFixed(3));
        await run('ffmpeg', ['-y', '-hide_banner', '-i', raw, ...range, piece]);
        await toSiteMp3(piece, path.join(DEST, `${sura}-${cut.n}.mp3`));
        console.log(`  ${sura}-${cut.n}: ${cut.start.toFixed(2)}s → ${cut.end === null ? 'end' : cut.end.toFixed(2) + 's'}`);
      }
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  }
  return totalBilled;
}

// ---------- main ------------------------------------------------------------
async function main() {
  if (!['stitch', 'passage'].includes(MODE)) throw new Error(`Unknown --mode=${MODE}`);
  if (!SURA && !ONLY) throw new Error('Pass --sura=N or --only=S-A (one surah per run keeps stitching context fresh)');

  let sura;
  let targets;
  if (ONLY) {
    const m = /^(\d+)-(\d+)(?::(\d+))?$/.exec(ONLY);
    if (!m) throw new Error('--only must look like 2-255 or 2-255:260');
    sura = Number(m[1]);
    const a = Number(m[2]);
    const b = Number(m[3] || m[2]);
    targets = new Set(Array.from({ length: b - a + 1 }, (_, i) => a + i));
  } else {
    sura = Number(SURA);
  }
  const ayahs = readSura(sura);
  if (!targets) targets = new Set(ayahs.filter((a) => a.n >= FROM).map((a) => a.n));

  const chars = ayahs.filter((a) => targets.has(a.n)).reduce((s, a) => s + a.text.length, 0);
  console.log(
    `Surah ${sura}: ${targets.size} ayahs, ${chars} characters (tags included) · ${MODEL_ID} · voice ${VOICE_ID} · mode ${MODE}` +
      (MODE === 'stitch' ? ` · context text ${CONTEXT_TEXT ? 'on' : 'off'}` : '')
  );
  console.log(`Output: ${path.relative(ROOT, DEST)}/`);
  if (DRY) return;
  if (!API_KEY) throw new Error('ELEVENLABS_API_KEY missing. Add it to .env.local');

  const manifest = loadManifest();
  const total =
    MODE === 'stitch'
      ? await generateStitched(sura, ayahs, targets, manifest)
      : await generatePassages(sura, ayahs, targets, manifest);
  console.log(`\nDone. Characters sent ${chars}, billed ${total} (0 means everything was reused).`);
  if (MODE === 'stitch' && total > chars) console.log('Billed more than the ayah text: the context text is being charged. Consider --context-text=0.');
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
