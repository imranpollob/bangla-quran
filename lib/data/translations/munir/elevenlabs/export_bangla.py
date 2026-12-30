#!/usr/bin/env python3
"""Write .txt files per surah containing only the "bangla" text of each ayah.

Usage:
    python3 export_bangla.py                # reads ./NNN.json, writes ./bangla_txt/
    python3 export_bangla.py --max 5000     # character limit per file (default 5000)
    python3 export_bangla.py --out other    # choose a different output folder

A surah that fits within the limit is written as NNN.txt. A longer surah is
split into NNN_part01.txt, NNN_part02.txt, ... Splits only happen between
ayahs, and parts are kept roughly equal in size.

Each ayah goes on its own line, with a blank line between ayahs. The
[audio tags] in the text are kept as-is so ElevenLabs can use them.
"""
import argparse
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEP = "\n\n"


def split_into_parts(lines: list[str], limit: int) -> list[list[str]]:
    """Group ayah lines into parts of at most `limit` chars, roughly balanced."""
    total = len(SEP.join(lines))
    if total <= limit:
        return [lines]

    target = math.ceil(total / math.ceil(total / limit))
    parts, current, size = [], [], 0
    for line in lines:
        added = len(line) + (len(SEP) if current else 0)
        if current and (size + added > limit or size >= target):
            parts.append(current)
            current, size = [], 0
            added = len(line)
        current.append(line)
        size += added
    if current:
        parts.append(current)
    return parts


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=HERE, type=Path, help="folder with the NNN.json files")
    parser.add_argument("--out", default=HERE / "bangla_txt", type=Path, help="output folder")
    parser.add_argument("--max", default=5000, type=int, help="max characters per file")
    args = parser.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    # Remove files from a previous run so no stale whole-surah / part files remain.
    for old in args.out.glob("[0-9][0-9][0-9]*.txt"):
        old.unlink()

    files = sorted(args.src.glob("[0-9][0-9][0-9].json"))
    written = 0

    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        ayahs = sorted(data["ayahs"], key=lambda a: a["ayah_number"])
        lines = [a["bangla"].strip() for a in ayahs]

        for a, line in zip(ayahs, lines):
            if len(line) > args.max:
                print(f"WARNING: {path.stem} ayah {a['ayah_number']} alone is "
                      f"{len(line):,} chars (over --max {args.max:,})")

        parts = split_into_parts(lines, args.max)
        for i, part in enumerate(parts, 1):
            name = f"{path.stem}.txt" if len(parts) == 1 else f"{path.stem}_part{i:02d}.txt"
            text = SEP.join(part) + "\n"
            (args.out / name).write_text(text, encoding="utf-8")
            written += 1
            print(f"{name}: {len(part)} ayahs, {len(text):,} chars")

    print(f"\nDone: {written} files for {len(files)} surahs written to {args.out}")


if __name__ == "__main__":
    main()
