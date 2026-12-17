#!/usr/bin/env python3
"""Save a finished ElevenLabs MCP speech generation (audio + word timings) to disk.

The ElevenLabs MCP connector reports results to the coding agent, not to a file.
This script finds the latest completed status result for a generation in a
Claude Code session log, downloads its mp3 and writes its `words` list in the
format scripts/cut-elevenlabs.js expects ([{text, start, end}]).

  python3 scripts/fetch-mcp-generation.py --log SESSION.jsonl \
      --generation GENERATION_ID --out generated/elevenlabs/036-part1
  -> generated/elevenlabs/036-part1.mp3 and 036-part1-words.json
"""
import argparse
import json
import sys
import urllib.request


def walk_strings(node):
    """Yield every string inside a parsed JSON value."""
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from walk_strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk_strings(value)


def find_generation(log_path, generation_id):
    found = None
    with open(log_path, encoding="utf-8") as log:
        for line in log:
            if generation_id not in line or '"words"' not in line.replace('\\"', '"'):
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            for text in walk_strings(entry):
                if generation_id not in text or '"words"' not in text:
                    continue
                try:
                    result = json.loads(text)
                except json.JSONDecodeError:
                    continue
                for media in result.get("media", []):
                    if media.get("generation_id") == generation_id and media.get("words"):
                        links = {
                            link["generation_id"]: link for link in result.get("generation_links", [])
                        }
                        found = (media, links.get(generation_id, {}))
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--log", required=True)
    parser.add_argument("--generation", required=True)
    parser.add_argument("--out", required=True, help="output path without extension")
    args = parser.parse_args()

    found = find_generation(args.log, args.generation)
    if not found:
        sys.exit(f"No completed result with words for {args.generation} in {args.log}")
    media, link = found

    words = [{"text": w["text"], "start": w["start"], "end": w["end"]} for w in media["words"]]
    with open(f"{args.out}-words.json", "w", encoding="utf-8") as out:
        json.dump(words, out, ensure_ascii=False, indent=0)

    urls = [u for u in (link.get("download_url"), link.get("fallback_download_url"), media.get("url")) if u]
    for url in urls:
        try:
            with urllib.request.urlopen(url, timeout=120) as response:
                data = response.read()
            break
        except Exception as error:  # try the next link
            print(f"download failed ({error}), trying next link", file=sys.stderr)
    else:
        sys.exit("Could not download the audio")
    with open(f"{args.out}.mp3", "wb") as out:
        out.write(data)

    print(f"{args.out}.mp3: {len(data):,} bytes, {media.get('duration_secs')} s, {len(words)} words")


if __name__ == "__main__":
    main()
