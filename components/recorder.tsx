"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './recorder.module.css';

interface SuraOption {
  id: number;
  name: string;
  count: number;
}

interface AyahText {
  n: number;
  text: string;
}

type Status = 'idle' | 'recording' | 'saving';

// Collects raw mono PCM from the mic in 2048-sample chunks.
const WORKLET = `
class PcmTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.i = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let k = 0; k < ch.length; k++) {
        this.buf[this.i++] = ch[k];
        if (this.i === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(2048); this.i = 0; }
      }
    }
    return true;
  }
}
registerProcessor('pcm-tap', PcmTap);
`;

/** 24-bit mono WAV, lossless master for later processing. */
function encodeWav(chunks: Float32Array[], sampleRate: number): Blob {
  const length = chunks.reduce((sum, c) => sum + c.length, 0);
  const bytesPerSample = 3;
  const buffer = new ArrayBuffer(44 + length * bytesPerSample);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * bytesPerSample, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 24, true);
  writeStr(36, 'data');
  view.setUint32(40, length * bytesPerSample, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      const v = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
      view.setUint8(offset, v & 0xff);
      view.setUint8(offset + 1, (v >> 8) & 0xff);
      view.setUint8(offset + 2, (v >> 16) & 0xff);
      offset += 3;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

const toDb = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const toBn = (n: number) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

export default function Recorder({ suras }: { suras: SuraOption[] }) {
  const [sura, setSura] = useState<number>(1);
  const [suraName, setSuraName] = useState('');
  const [ayahs, setAyahs] = useState<AyahText[]>([]);
  const [recorded, setRecorded] = useState<Set<number>>(new Set());
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [idx, setIdx] = useState(0);
  const [status, setStatus] = useState<Status>('idle');
  const [micReady, setMicReady] = useState(false);
  const [level, setLevel] = useState(-Infinity);
  const [takePeak, setTakePeak] = useState(-Infinity);
  const [elapsed, setElapsed] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [autoNext, setAutoNext] = useState(false);
  const [message, setMessage] = useState('');
  const [playing, setPlaying] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordingRef = useRef(false);
  const peakRef = useRef(0);
  const levelRef = useRef(0);
  const startRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const current = ayahs[idx];
  const totalDone = Object.values(counts).reduce((a, b) => a + b, 0);

  // ---- data -------------------------------------------------------------
  const loadSura = useCallback(async (id: number, keepIdx?: number) => {
    setMessage('');
    const res = await fetch(`/api/record?sura=${id}`, { cache: 'no-store' });
    if (!res.ok) {
      setMessage('Could not load this sura.');
      return;
    }
    const data = await res.json();
    const done = new Set<number>(data.recorded);
    setSuraName(data.name);
    setAyahs(data.ayahs);
    setRecorded(done);
    setCounts(data.counts);
    const firstMissing = data.ayahs.findIndex((a: AyahText) => !done.has(a.n));
    setIdx(keepIdx ?? (firstMissing === -1 ? 0 : firstMissing));
  }, []);

  useEffect(() => {
    let start = 1;
    try {
      start = Number(localStorage.getItem('recorder-sura')) || 1;
    } catch {}
    setSura(start);
    loadSura(start);
  }, [loadSura]);

  useEffect(() => {
    try {
      localStorage.setItem('recorder-sura', String(sura));
    } catch {}
  }, [sura]);

  // ---- microphone -------------------------------------------------------
  const ensureMic = useCallback(async () => {
    if (ctxRef.current) {
      if (ctxRef.current.state === 'suspended') await ctxRef.current.resume();
      return true;
    }
    try {
      // Raw signal: no browser noise suppression / AGC / echo cancellation.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1
        }
      });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      const source = ctx.createMediaStreamSource(stream);
      const tap = new AudioWorkletNode(ctx, 'pcm-tap');
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(tap).connect(mute).connect(ctx.destination);
      tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const chunk = e.data;
        let peak = 0;
        for (let i = 0; i < chunk.length; i++) {
          const a = Math.abs(chunk[i]);
          if (a > peak) peak = a;
        }
        levelRef.current = Math.max(peak, levelRef.current * 0.85);
        if (recordingRef.current) {
          chunksRef.current.push(chunk);
          if (peak > peakRef.current) peakRef.current = peak;
        }
      };
      ctxRef.current = ctx;
      setMicReady(true);
      return true;
    } catch (err) {
      setMessage(`Microphone error: ${(err as Error).message}`);
      return false;
    }
  }, []);

  // meter + timer refresh
  useEffect(() => {
    if (!micReady) return;
    const id = setInterval(() => {
      setLevel(toDb(levelRef.current));
      if (recordingRef.current) {
        setElapsed((performance.now() - startRef.current) / 1000);
        setTakePeak(toDb(peakRef.current));
      }
    }, 60);
    return () => clearInterval(id);
  }, [micReady]);

  // ---- actions ----------------------------------------------------------
  const play = useCallback(
    (n?: number) => {
      const audio = audioRef.current;
      const ayah = n ?? current?.n;
      if (!audio || ayah === undefined) return;
      if (playing) {
        audio.pause();
        return;
      }
      audio.src = `/api/record/audio?sura=${sura}&ayah=${ayah}&t=${Date.now()}`;
      audio.play().catch(() => setMessage('Nothing recorded for this ayah yet.'));
    },
    [current, sura, playing]
  );

  const startRecording = useCallback(async () => {
    if (!current || status !== 'idle') return;
    audioRef.current?.pause();
    if (!(await ensureMic())) return;
    chunksRef.current = [];
    peakRef.current = 0;
    setTakePeak(-Infinity);
    setElapsed(0);
    startRef.current = performance.now();
    recordingRef.current = true;
    setStatus('recording');
    setMessage('');
  }, [current, status, ensureMic]);

  const cancelRecording = useCallback(() => {
    recordingRef.current = false;
    chunksRef.current = [];
    setStatus('idle');
    setMessage('Take discarded.');
  }, []);

  const stopRecording = useCallback(async () => {
    if (!recordingRef.current || !current || !ctxRef.current) return;
    recordingRef.current = false;
    const chunks = chunksRef.current;
    chunksRef.current = [];
    const seconds = chunks.reduce((s, c) => s + c.length, 0) / ctxRef.current.sampleRate;
    if (seconds < 0.4) {
      setStatus('idle');
      setMessage('Too short, not saved.');
      return;
    }
    setStatus('saving');
    const wav = encodeWav(chunks, ctxRef.current.sampleRate);
    const form = new FormData();
    form.append('sura', String(sura));
    form.append('ayah', String(current.n));
    form.append('audio', wav, `${sura}-${current.n}.wav`);
    try {
      const res = await fetch('/api/record', { method: 'POST', body: form });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      const wasNew = !recorded.has(current.n);
      setRecorded((prev) => new Set(prev).add(current.n));
      if (wasNew) setCounts((prev) => ({ ...prev, [sura]: (prev[sura] || 0) + 1 }));
      const clipped = peakRef.current >= 0.99;
      setMessage(
        `Saved ${data.file} (${seconds.toFixed(1)} s)` +
          (data.previousTake ? ` · old take kept as ${data.previousTake}` : '') +
          (clipped ? ' · ⚠ clipped, lower your mic gain and re-record' : '')
      );
      setStatus('idle');
      if (autoNext && !clipped) {
        setIdx((i) => Math.min(i + 1, ayahs.length - 1));
      } else if (autoPlay) {
        const audio = audioRef.current;
        if (audio) {
          audio.src = `/api/record/audio?sura=${sura}&ayah=${current.n}&t=${Date.now()}`;
          audio.play().catch(() => {});
        }
      }
    } catch (err) {
      setStatus('idle');
      setMessage(`Save failed: ${(err as Error).message}`);
    }
  }, [current, sura, recorded, autoPlay, autoNext, ayahs.length]);

  const go = useCallback(
    (delta: number) => {
      if (status !== 'idle') return;
      audioRef.current?.pause();
      setIdx((i) => Math.max(0, Math.min(ayahs.length - 1, i + delta)));
      setMessage('');
    },
    [status, ayahs.length]
  );

  const nextMissing = useCallback(() => {
    if (status !== 'idle') return;
    const after = ayahs.findIndex((a, i) => i > idx && !recorded.has(a.n));
    const any = ayahs.findIndex((a) => !recorded.has(a.n));
    const target = after !== -1 ? after : any;
    if (target === -1) setMessage('Every ayah in this sura is recorded.');
    else setIdx(target);
  }, [status, ayahs, idx, recorded]);

  const changeSura = (id: number) => {
    if (status !== 'idle') return;
    audioRef.current?.pause();
    setSura(id);
    loadSura(id);
  };

  // ---- keyboard ---------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        if (status === 'recording') stopRecording();
        else startRecording();
      } else if (key === 'escape' && status === 'recording') {
        cancelRecording();
      } else if (key === 'r') {
        e.preventDefault();
        startRecording();
      } else if (key === 'p') {
        e.preventDefault();
        play();
      } else if (key === 'enter' || key === 'arrowright') {
        e.preventDefault();
        go(1);
      } else if (key === 'arrowleft') {
        e.preventDefault();
        go(-1);
      } else if (key === 'n') {
        e.preventDefault();
        nextMissing();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, startRecording, stopRecording, cancelRecording, play, go, nextMissing]);

  // keep the active chip visible
  useEffect(() => {
    document.getElementById(`chip-${idx}`)?.scrollIntoView({ block: 'nearest' });
  }, [idx]);

  // ---- render -----------------------------------------------------------
  const meterPct = Number.isFinite(level) ? Math.max(0, Math.min(100, ((level + 60) / 60) * 100)) : 0;
  const isRecorded = current ? recorded.has(current.n) : false;
  const next = ayahs[idx + 1];

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <select
          className={styles.select}
          value={sura}
          onChange={(e) => changeSura(Number(e.target.value))}
          disabled={status !== 'idle'}
        >
          {suras.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id}. {s.name} ({counts[s.id] || 0}/{s.count})
            </option>
          ))}
        </select>
        <div className={styles.progress}>
          Sura {recorded.size}/{ayahs.length} · Total {totalDone}/6236
        </div>
        <label className={styles.toggle}>
          <input type="checkbox" checked={autoPlay} onChange={(e) => setAutoPlay(e.target.checked)} />
          Play back after recording
        </label>
        <label className={styles.toggle}>
          <input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} />
          Go to next ayah after saving
        </label>
      </header>

      <div className={styles.chips}>
        {ayahs.map((a, i) => (
          <button
            key={a.n}
            id={`chip-${i}`}
            type="button"
            className={[
              styles.chip,
              recorded.has(a.n) ? styles.done : '',
              i === idx ? styles.active : ''
            ].join(' ')}
            onClick={() => status === 'idle' && setIdx(i)}
          >
            {a.n}
          </button>
        ))}
      </div>

      {current && (
        <section className={`${styles.card} ${status === 'recording' ? styles.recording : ''}`}>
          <div className={styles.cardHead}>
            <span>
              {suraName} · আয়াত {toBn(current.n)}
            </span>
            <span className={isRecorded ? styles.badgeDone : styles.badge}>
              {isRecorded ? '✓ Recorded' : 'Not recorded'}
            </span>
          </div>
          <p className={styles.text}>{current.text}</p>
          {next && <p className={styles.next}>পরবর্তী: {next.text}</p>}
        </section>
      )}

      <section className={styles.controls}>
        {status === 'recording' ? (
          <button type="button" className={`${styles.btn} ${styles.stop}`} onClick={stopRecording}>
            ■ Stop &amp; save ({elapsed.toFixed(1)} s)
          </button>
        ) : (
          <button
            type="button"
            className={`${styles.btn} ${styles.rec}`}
            onClick={startRecording}
            disabled={status !== 'idle' || !current}
          >
            ● {isRecorded ? `Re-record ayah ${current?.n}` : `Record ayah ${current?.n ?? ''}`}
          </button>
        )}
        <button
          type="button"
          className={styles.btn}
          onClick={() => play()}
          disabled={!isRecorded || status !== 'idle'}
        >
          {playing ? '❚❚ Pause' : `▶ Play ayah ${current?.n ?? ''}`}
        </button>
        <button type="button" className={styles.btn} onClick={() => go(-1)} disabled={status !== 'idle' || idx === 0}>
          ← Prev
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={() => go(1)}
          disabled={status !== 'idle' || idx >= ayahs.length - 1}
        >
          Next ayah →
        </button>
        <button type="button" className={styles.btn} onClick={nextMissing} disabled={status !== 'idle'}>
          Next unrecorded
        </button>
      </section>

      <section className={styles.meterRow}>
        <div className={styles.meter}>
          <div
            className={styles.meterFill}
            style={{
              width: `${meterPct}%`,
              background: level > -3 ? '#d64545' : level > -12 ? '#d6a545' : 'var(--accent)'
            }}
          />
        </div>
        <span className={styles.meterText}>
          {micReady
            ? `Input ${Number.isFinite(level) ? level.toFixed(0) : '−∞'} dB` +
              (status === 'recording' && Number.isFinite(takePeak) ? ` · take peak ${takePeak.toFixed(1)} dB` : '')
            : 'Mic starts on first recording'}
        </span>
      </section>
      <p className={styles.hint}>Aim for peaks around −12 to −6 dB while speaking. Red means too loud.</p>

      {message && <p className={styles.message}>{message}</p>}

      <p className={styles.keys}>
        <kbd>Space</kbd> record / stop · <kbd>R</kbd> re-record · <kbd>P</kbd> play · <kbd>Enter</kbd> or <kbd>→</kbd>{' '}
        next · <kbd>←</kbd> previous · <kbd>N</kbd> next unrecorded · <kbd>Esc</kbd> discard take
      </p>

      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </main>
  );
}
