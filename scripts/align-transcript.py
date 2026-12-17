#!/usr/bin/env python3
"""Turn a speech-to-text transcript (ElevenLabs Scribe words with times) into the
words file scripts/cut-elevenlabs.js expects: one {text, start, end} per
whitespace token of the speech text, [tags] included.

Long ElevenLabs generations come back without word timings, so we transcribe the
audio and line the transcript up with the text we sent, letter by letter. Every
text word gets the time of the transcript letters it matches; words the
transcript missed are spread evenly between their neighbours.

  python3 scripts/align-transcript.py --sura=36 --first-ayah=1 --last-ayah=28 \
      --transcript=part1-scribe.json --out=part1-words.json
"""
import argparse
import difflib
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_TEXT_DIR = os.path.join(
    ROOT, "..", "quran-text-audio-image-verse-by-verse", "text", "bangla-translation",
    "Hafiz Munir Uddin Ahmed", "elevenlabs",
)


def letters(s):
    """Same idea as letters() in cut-elevenlabs.js: compare by letters only."""
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if "\u0980" <= ch <= "\u09FF" or ch.isalnum())
    return s.replace("।", "").replace("॥", "")


def tag_mask(tokens):
    mask, in_tag = [], False
    for t in tokens:
        starts = t.startswith("[")
        if starts:
            in_tag = True
        mask.append(in_tag)
        if in_tag and t.endswith("]"):
            in_tag = False
    return mask


def load_transcript(path):
    data = json.load(open(path, encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("words") or data.get("transcripts", [{}])[0].get("words", [])
    out = []
    for w in data:
        if w.get("type") not in (None, "word"):
            continue
        text = (w.get("text") or "").strip()
        if text and letters(text):
            out.append((text, float(w["start"]), float(w["end"])))
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--sura", type=int, required=True)
    p.add_argument("--first-ayah", type=int, default=1)
    p.add_argument("--last-ayah", type=int, default=10**6)
    p.add_argument("--transcript", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--text-dir", default=os.environ.get("ELEVENLABS_TEXT_DIR", DEFAULT_TEXT_DIR))
    a = p.parse_args()

    speech = json.load(open(os.path.join(a.text_dir, f"{a.sura:03d}.json"), encoding="utf-8"))["ayahs"]
    tokens, ayah_of = [], []
    for ayah in speech:
        if a.first_ayah <= ayah["ayah_number"] <= a.last_ayah:
            for t in ayah["bangla"].split():
                tokens.append(t)
                ayah_of.append(ayah["ayah_number"])
    mask = tag_mask(tokens)
    spoken = [i for i, is_tag in enumerate(mask) if not is_tag]

    # Text letters, each remembering its token.
    t_chars, t_owner = [], []
    for i in spoken:
        for ch in letters(tokens[i]):
            t_chars.append(ch)
            t_owner.append(i)

    # Transcript letters, each with an interpolated time span.
    s_chars, s_span = [], []
    for text, start, end in load_transcript(a.transcript):
        chars = letters(text)
        step = (end - start) / len(chars)
        for k, ch in enumerate(chars):
            s_chars.append(ch)
            s_span.append((start + k * step, start + (k + 1) * step))

    matcher = difflib.SequenceMatcher(None, "".join(t_chars), "".join(s_chars), autojunk=False)
    hit = {}
    matched = 0
    for block in matcher.get_matching_blocks():
        for k in range(block.size):
            i = t_owner[block.a + k]
            s0, s1 = s_span[block.b + k]
            lo, hi = hit.get(i, (s0, s1))
            hit[i] = (min(lo, s0), max(hi, s1))
            matched += 1

    # Words the transcript missed: share the gap between their neighbours.
    times = {}
    k = 0
    while k < len(spoken):
        i = spoken[k]
        if i in hit:
            times[i] = hit[i]
            k += 1
            continue
        j = k
        while j < len(spoken) and spoken[j] not in hit:
            j += 1
        left = times[spoken[k - 1]][1] if k > 0 else 0.0
        right = hit[spoken[j]][0] if j < len(spoken) else left + 0.4 * (j - k)
        step = max(right - left, 0) / (j - k)
        for n, idx in enumerate(spoken[k:j]):
            times[idx] = (left + n * step, left + (n + 1) * step)
        k = j

    # Keep time moving forward, then give each [tag] a zero-length slot.
    out, last_end = [], 0.0
    for i, tok in enumerate(tokens):
        if mask[i]:
            out.append({"text": tok, "start": round(last_end, 3), "end": round(last_end, 3)})
            continue
        start, end = times[i]
        start = max(start, last_end)
        end = max(end, start)
        out.append({"text": tok, "start": round(start, 3), "end": round(end, 3)})
        last_end = end

    json.dump(out, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

    missed = [i for i in spoken if i not in hit]
    by_ayah = {}
    for i in missed:
        by_ayah.setdefault(ayah_of[i], []).append(tokens[i])
    print(f"{a.out}: {len(tokens)} tokens ({len(spoken)} spoken), "
          f"{matched / max(len(t_chars), 1):.1%} of letters matched, {len(missed)} words not heard")
    for n, words in by_ayah.items():
        print(f"  ayah {n}: no match for {' '.join(words)}")
    if matched / max(len(t_chars), 1) < 0.8:
        sys.exit("Under 80% of letters matched: the transcript does not fit this text range")


if __name__ == "__main__":
    main()
