"use client";

import { useEffect, useState } from "react";
import { toBnDigits } from "@/lib/format";

const STORAGE_KEY = "ayahTextScale";
const MIN_SCALE = 0.85;
const MAX_SCALE = 1.5;
const STEP = 0.05;

function clamp(value: number) {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
}

function applyScale(value: number) {
  const next = Math.round(clamp(value) * 100) / 100;
  document.documentElement.style.setProperty("--ayah-scale", next.toFixed(2));
  try {
    window.localStorage.setItem(STORAGE_KEY, next.toFixed(2));
  } catch {}
  return next;
}

/** Ayah text size: smaller, current size (click to reset), larger. */
export default function AyahTextSizeControls() {
  const [scale, setScale] = useState<number | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {}
    const current = getComputedStyle(document.documentElement).getPropertyValue("--ayah-scale");
    const initial = stored ? parseFloat(stored) : parseFloat(current) || 1;
    setScale(clamp(initial));
  }, []);

  const change = (next: number) => setScale(applyScale(next));
  const percent = scale === null ? null : Math.round(scale * 100);

  return (
    <div className="text-size-control" role="group" aria-label="লেখার আকার">
      <button
        type="button"
        className="toggle"
        onClick={() => scale !== null && change(scale - STEP)}
        disabled={scale !== null && scale <= MIN_SCALE}
        aria-label="লেখা ছোট করুন"
      >
        A−
      </button>
      <button
        type="button"
        className="toggle text-size-value"
        onClick={() => change(1)}
        disabled={scale === null || scale === 1}
        aria-label="লেখার আকার আগের মতো করুন"
        title="আগের মতো করুন"
      >
        {percent === null ? "…" : `${toBnDigits(percent)}%`}
      </button>
      <button
        type="button"
        className="toggle"
        onClick={() => scale !== null && change(scale + STEP)}
        disabled={scale !== null && scale >= MAX_SCALE}
        aria-label="লেখা বড় করুন"
      >
        A+
      </button>
    </div>
  );
}
