#!/usr/bin/env node

/**
 * Turn raw WAV takes from the /record page into clean, consistent MP3s.
 *
 *   recordings/munir/{sura}-{ayah}.wav  ->  public/audio/bn-munir/{sura}-{ayah}.mp3
 *
 * Usage:
 *   node scripts/process-recordings.js                 # all new or changed takes
 *   node scripts/process-recordings.js --sura=1        # one sura
 *   node scripts/process-recordings.js --only=2-255    # one ayah (handy for tuning)
 *   node scripts/process-recordings.js --force         # redo everything
 *
 * Options:
 *   --denoise=afftdn      ffmpeg's built-in FFT denoiser (default, no install)
 *   --denoise=deepfilter  DeepFilterNet (better); needs the `deep-filter` binary on PATH
 *                         https://github.com/Rikorose/DeepFilterNet/releases
 *   --denoise=none        skip noise reduction
 *   --bitrate=56          MP3 bitrate in kbps (mono, matches existing audio/bt)
 *   --jobs=4              files processed in parallel
 *
 * Chain: high-pass -> denoise -> trim silence at both ends -> gentle compression
 *        -> two-pass loudness normalise to -16 LUFS (podcast level) -> mono MP3.
 * Takes that are silent are reported as failed; quiet takes are listed as warnings.
 */

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const m = args.find((a) => a.startsWith(`--${name}=`));
  return m ? m.split('=')[1] : fallback;
};
const hasFlag = (name) => args.includes(`--${name}`);

const TRANSLATION = getArg('translation', 'munir');
const SRC = path.join(process.cwd(), 'recordings', TRANSLATION);
const DEST = path.join(process.cwd(), 'public', 'audio', `bn-${TRANSLATION}`);
const DENOISE = getArg('denoise', 'afftdn');
const BITRATE = Number(getArg('bitrate', 56));
const JOBS = Number(getArg('jobs', Math.max(1, Math.min(4, os.cpus().length - 1))));
const SURA = getArg('sura', null);
const ONLY = getArg('only', null);
const FORCE = hasFlag('force');

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, cmdArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('exit', (code) =>
      code === 0 ? resolve(err) : reject(new Error(`${cmd} exited ${code}\n${err.slice(-800)}`))
    );
  });
}

// Trim leading/trailing silence but keep ~0.25 s of air at each end.
const trim =
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25:detection=peak';

const LOUDNORM = 'I=-16:TP=-1.5:LRA=11';

// Everything before loudness normalisation.
function cleanupChain(useAfftdn) {
  return [
    'highpass=f=75',
    useAfftdn ? 'afftdn=nf=-30:tn=1' : null,
    trim,
    'areverse',
    trim,
    'areverse',
    'acompressor=threshold=-20dB:ratio=3:attack=10:release=150:makeup=2'
  ]
    .filter(Boolean)
    .join(',');
}

async function peakDb(file) {
  const log = await run('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  const m = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(log);
  return m ? Number(m[1] === '-inf' ? -Infinity : m[1]) : -Infinity;
}

async function deepFilter(input, tmpDir) {
  // DeepFilterNet works at 48 kHz.
  const resampled = path.join(tmpDir, 'in48k.wav');
  await run('ffmpeg', ['-y', '-i', input, '-ac', '1', '-ar', '48000', resampled]);
  const outDir = path.join(tmpDir, 'df');
  await fs.mkdir(outDir, { recursive: true });
  await run('deep-filter', ['-o', outDir, resampled]);
  const produced = (await fs.readdir(outDir)).filter((f) => f.endsWith('.wav'));
  if (!produced.length) throw new Error('deep-filter produced no output');
  return path.join(outDir, produced[0]);
}

const warnings = [];

async function processOne(name) {
  const input = path.join(SRC, name);
  const output = path.join(DEST, name.replace(/\.wav$/, '.mp3'));

  const peak = await peakDb(input);
  if (peak < -45) throw new Error(`take is nearly silent (peak ${peak.toFixed(1)} dB), re-record it`);
  if (peak < -18) warnings.push(`${name}: recorded quietly (peak ${peak.toFixed(1)} dB), raise mic gain`);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rec-'));
  try {
    let source = input;
    if (DENOISE === 'deepfilter') source = await deepFilter(input, tmpDir);
    const chain = cleanupChain(DENOISE === 'afftdn');

    // Pass 1: measure loudness after cleanup.
    const log = await run('ffmpeg', [
      '-hide_banner', '-i', source,
      '-af', `${chain},loudnorm=${LOUDNORM}:print_format=json`,
      '-f', 'null', '-'
    ]);
    const json = log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1);
    const m = JSON.parse(json);
    if (!Number.isFinite(Number(m.input_i))) throw new Error('nothing left after trimming silence, re-record it');

    // Pass 2: apply the measured correction (linear gain keeps the voice natural).
    const measured =
      `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
      `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
    await run('ffmpeg', [
      '-y', '-hide_banner', '-i', source,
      '-af', `${chain},loudnorm=${LOUDNORM}:${measured}`,
      '-ar', '44100', '-ac', '1',
      '-codec:a', 'libmp3lame', '-b:a', `${BITRATE}k`,
      output
    ]);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function needsWork(name) {
  if (FORCE) return true;
  try {
    const [src, dst] = await Promise.all([
      fs.stat(path.join(SRC, name)),
      fs.stat(path.join(DEST, name.replace(/\.wav$/, '.mp3')))
    ]);
    return src.mtimeMs > dst.mtimeMs;
  } catch {
    return true;
  }
}

async function main() {
  if (!['afftdn', 'deepfilter', 'none'].includes(DENOISE)) {
    throw new Error(`Unknown --denoise=${DENOISE}`);
  }
  await fs.mkdir(DEST, { recursive: true });

  let names = (await fs.readdir(SRC)).filter((f) => /^\d+-\d+\.wav$/.test(f));
  if (SURA) names = names.filter((f) => f.startsWith(`${Number(SURA)}-`));
  if (ONLY) names = names.filter((f) => f === `${ONLY}.wav`);

  const todo = [];
  for (const n of names) if (await needsWork(n)) todo.push(n);
  todo.sort((a, b) => {
    const [as, aa] = a.split(/[-.]/).map(Number);
    const [bs, ba] = b.split(/[-.]/).map(Number);
    return as - bs || aa - ba;
  });

  console.log(
    `${names.length} takes found, ${todo.length} to process ` +
      `(denoise=${DENOISE}, ${BITRATE} kbps, ${JOBS} jobs) -> ${path.relative(process.cwd(), DEST)}`
  );

  let done = 0;
  let failed = 0;
  const queue = [...todo];
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      try {
        await processOne(name);
        done++;
        process.stdout.write(`\r${done}/${todo.length} ${name}          `);
      } catch (err) {
        failed++;
        console.error(`\nFailed ${name}: ${err.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: JOBS }, worker));
  console.log(`\nDone: ${done} processed, ${failed} failed.`);
  if (warnings.length) console.log(`\nWarnings:\n  ${warnings.join('\n  ')}`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
