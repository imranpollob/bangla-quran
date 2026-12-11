# Recording the Bangla Translation Audio

How to record the Hafiz Munir Uddin Ahmed translation ayah by ayah, and turn the raw takes into the MP3s the site plays.

The recorder only runs on your own computer (`npm run dev`). It does not exist on the live site.

---

## 1. One-time setup

```bash
npm install
brew install ffmpeg        # needed for processing the recordings
```

Use **Chrome** for recording. Allow microphone access the first time the page asks.

Optional, for stronger noise removal: download the `deep-filter` binary from the [DeepFilterNet releases](https://github.com/Rikorose/DeepFilterNet/releases) and put it on your `PATH`.

---

## 2. Before each session

**Room**
- Record in the quietest, softest room you have. A closet full of clothes, or a room with a bed, curtains and a rug, works well.
- Avoid bare walls, kitchens and bathrooms. Echo can't be removed well later.
- Turn off fans, AC and notifications. Put your phone on silent.

**Microphone**
- Use the same mic, the same position and the same gain every session, so the voice sounds identical across all 6,236 ayahs.
- Keep your mouth about a fist's width (10–15 cm) from the mic, slightly off to the side to avoid breath pops.
- On macOS, pick the input under **System Settings → Sound → Input**.

**Voice**
- Drink water and keep it nearby. Avoid dairy right before recording.
- Record a whole surah in one session when you can, so tone and pace stay consistent.

---

## 3. Recording

```bash
npm run dev
```

Open **http://localhost:3000/record**.

1. Choose the surah from the menu. The page opens on the first unrecorded ayah.
2. Read the ayah once silently. The next ayah is shown faded below so you can prepare.
3. Press **Space**, wait half a second, read the ayah, pause half a second, press **Space** again. The take is saved immediately.
4. Listen to the playback. If it is good, press **Enter** to move on. If not, press **R** and read it again.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Start recording / stop and save |
| `R` | Re-record the current ayah |
| `P` | Play the current ayah's recording |
| `Enter` or `→` | Next ayah |
| `←` | Previous ayah |
| `N` | Jump to the next unrecorded ayah |
| `Esc` | Discard the take while recording |

### Options on the page
- **Play back after recording**: plays each take right after you stop. Keep this on until you trust your setup.
- **Go to next ayah after saving**: skips playback and moves on automatically. Faster once you are confident.

### Level meter
- Speak so the meter peaks around **−12 to −6 dB**.
- **Red** means too loud. The page warns you if a take clipped; lower the mic gain and re-record it.
- If peaks stay below −24 dB, move closer or raise the gain a little.

### Pronunciation and pace
- Read at a calm, even pace. Don't rush long ayahs; it's fine to take a breath mid-sentence.
- Words in brackets in the translation, like *(হে নবী,)*, are part of the text. Read them naturally.
- If you stumble, just press **R** and start again. Don't try to fix it in editing.

---

## 4. Where the files go

```
recordings/munir/{sura}-{ayah}.wav          raw take (lossless master), NOT in git
public/audio/bn-munir/{sura}-{ayah}.mp3     processed audio for the website, committed to git
```

- Re-recording an ayah overwrites its earlier take. Only the latest take is kept.
- The raw WAVs are **not** in git. Back up `recordings/` yourself (external drive, Google Drive or iCloud). They are the only copy of your unprocessed voice.
- Commit the processed MP3s after each surah:

  ```bash
  node scripts/process-recordings.js
  git add public/audio/bn-munir
  git commit -m "Add surah 2 audio"
  git push
  ```

---

## 5. Processing into website MP3s

```bash
node scripts/process-recordings.js
```

This cleans every new or changed take and writes the MP3s. The chain is:

1. high-pass filter (removes rumble)
2. noise reduction
3. trims silence at the start and end (keeps a short gap)
4. gentle compression
5. loudness normalised to −16 LUFS, so every ayah plays at the same volume
6. mono 56 kbps MP3, 44.1 kHz (same format as the existing Bangla audio in `public/audio/bt`)

Useful options:

```bash
node scripts/process-recordings.js --sura=1          # one surah
node scripts/process-recordings.js --only=2-255      # one ayah, for testing settings
node scripts/process-recordings.js --force           # reprocess everything
node scripts/process-recordings.js --denoise=deepfilter   # stronger noise removal
node scripts/process-recordings.js --denoise=none    # no noise removal
node scripts/process-recordings.js --bitrate=96      # higher MP3 quality
```

The raw WAVs are never changed, so you can change the settings and reprocess at any time without re-recording.

---

## 6. First session checklist

Do this once before recording a whole surah:

- [ ] Record ayahs 1–3 of Surah 114 (An-Nas).
- [ ] Run `node scripts/process-recordings.js --sura=114`.
- [ ] Listen to `public/audio/bn-munir/114-1.mp3` etc. on headphones **and** on a phone speaker.
- [ ] Adjust mic distance, gain or room, then re-record until you like the sound.
- [ ] Write down your final mic position and gain so every later session matches.

---

## 7. Troubleshooting

| Problem | Fix |
| --- | --- |
| Page shows "not found" | You're running a production build. Use `npm run dev`. |
| "Microphone error" | Allow mic access in Chrome's address bar, and check macOS **System Settings → Privacy & Security → Microphone** for Chrome. |
| Meter doesn't move | Wrong input device selected in macOS Sound settings. |
| Hum or hiss in the MP3 | Try `--denoise=deepfilter`, and move away from fans or the laptop itself. |
| Voice sounds hollow or echoey | The room is too reflective. Record somewhere softer; processing can't remove echo well. |
| "Too short, not saved" | Takes under 0.4 s are ignored as accidental key presses. |
| Processing fails with `ffmpeg` not found | Run `brew install ffmpeg`. |

---

## Note on Surah Al-Fatiha

This translation numbers Bismillah as ayah 1 of Al-Fatiha (7 ayahs), while the site's existing data treats Bismillah separately. Recordings follow the new translation's numbering. The mapping on the site will be handled separately.
