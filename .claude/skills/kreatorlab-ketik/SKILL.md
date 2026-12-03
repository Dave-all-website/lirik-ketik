---
name: kreatorlab-ketik
description: >-
  Kreatorlab Ketik: "lyrics typed as code" videos rendered on the buyer's own computer (needs a local shell: Claude
  Code, Codex or Antigravity, not claude.ai chat). A dark code editor floats in 3D; each line of a song or text is
  typed as code while a smooth spring camera chases the cursor, with real motion blur, depth of field, bloom and
  grain, a warm dusk palette and an Indonesian editor UI. Two ways in: send a song (MP3, MP4, any audio) and the
  machine listens, times every word, writes the code and types each word exactly when it is sung; or give words or
  an idea and the typing sets its own rhythm with built-in sound. Output: vertical 1080x1920 MP4 at 30, 60 or 120
  fps, plus a no-music copy for adding a platform sound. Use for "video lirik jadi kode", "lirik diketik", "code
  lyric video", "ketik lirik lagu ini", KETIK, or /kreatorlab-ketik, and for revising such a video. Explainers:
  Kreatorlab Motion Graphics. Other 3D styles: Kreatorlab Motion 3D. Own footage: Kreatorlab Video Editor.
---

# KREATORLAB KETIK · v0.5.0

One look so far: **KETIK** in the **SENJA** (dusk) palette. Everything is drawn by code in a headless Chrome and
encoded with ffmpeg; nothing is downloaded per video. Read [references/gaya-ketik.md](references/gaya-ketik.md) before
writing or editing a script by hand, and [references/lagu.md](references/lagu.md) before working from a song.

## The flow (highest priority)

Always in this order. Never start a full render before the look check is approved.

1. **Check the machine once.** `python3 <skill>/scripts/cek.py`. Node 18+, Chrome, ffmpeg and Python with numpy and
   scipy are required. The lines marked `saran` matter only for songs. Fix what is marked KURANG with the command it
   prints.
2. **Project.** `python3 <skill>/scripts/mulai.py <folder>` copies the engine and an example script and runs
   `npm install` once. Work only inside that folder; it does not depend on the skill folder afterwards.
3. **Pick the way in** from what the buyer sent:
   - **A song** (any audio or video file with the song in it) → section *From a song*.
   - **Words or an idea** (a poem, a quote, a message, a topic) → section *From words*.
4. **Look check.** Render stills, look at `out/<nama>/lembar.jpg` yourself, fix what is wrong, send the sheet, wait
   for a clear yes.
5. **Render.** `node buat.mjs ...` without `--stills`, in the background. Speed is about 7 to 8 frames per second on
   a recent laptop: a 45 second film takes about 3 minutes at 30 fps and 6 minutes at 60 fps. Say so before starting.
6. **Verify and deliver.** Read the render output: every line starting with `PERINGATAN` must be fixed or explained
   to the buyer. Run `node render.mjs --naskah <nama> --laju` ("diam terlama" must stay under 0.5 seconds: the
   camera never rests) and `--bidik` ("di tengah" 75% or more: the word being typed stays mid-frame). Make a contact sheet from the finished MP4 (`ffmpeg -i out/<nama>/<nama>.mp4 -vf
   "fps=1/1.5,scale=216:-1,tile=10x4" -frames:v 1 cek.jpg`), look at it, then send the file(s). Say plainly what you
   could not check: you cannot hear the sound.

## From a song

```bash
node buat.mjs --lagu <berkas> --nama <nama> --bahasa id --judul "Judul Lagu" --artis "Nama Artis" --stills 2,8,16,24
```

This one command separates the vocal from the music (when the separator model is present), finds the time of every
sung word, writes `naskah/<nama>.json` automatically, and renders the stills. `--bahasa` is the language sung (`id`,
`en`, `ms`, `jv`, ...). The first run on a machine downloads the listening models (about 860 MB, once): tell the buyer
before it starts.

- **Read the numbered lyric list it prints.** Without a lyric file the words are the machine's guess and about one
  word in ten is wrong on a busy mix. Tell the buyer, and ask whether they want to supply the lyrics.
- **Lyrics come from the buyer, into a file.** They paste the text into `lirik/<nama>.txt` (copy
  `lirik/CONTOH.txt`) and save; the same command then listens again and rewrites the script by itself. The file may
  hold the whole song while the audio is only a clip: only the sung part is used, and the output says which lines.
  **Do not type, paste or quote a commercial song's lyrics yourself**, not in chat and not into a file; do not fetch
  lyrics from the web. If the output says the lyrics do not seem to match the audio, stop and ask.
- **`--judul` and `--artis`** become the file name, function name and project name in the editor
  (`jalanPulang.ts — NAMA ARTIS`). They are stored in the script, so give them once.
- **Pick the part of the song** with `--mulai <detik> --akhir <detik>` when the file is a full song: 30 to 60 seconds,
  starting 1.5 to 3 seconds before the first line you want. Without them the first 58 seconds of lyrics are used.
- An existing `naskah/<nama>.json` is never overwritten unless the lyric file changed or you pass `--ulang`, so hand
  edits are safe. After editing by hand, run the same command again.

Then steps 4 to 6. For a song the delivery is two files: `out/<nama>/<nama>.mp4` (with the song, soft key clicks
under it; `--tik 0` for none) and `out/<nama>/<nama>-tanpa-musik.mp4` (clicks and whooshes only). Tell the buyer once:
a commercial song baked into the file can be muted by the platform, so for those upload the no-music copy and attach
the song with the app's sound feature, starting it at second `lagu.mulai`.

## From words

Write `naskah/<nama>.json` by hand in the style of `naskah/pulang.json`, following
[references/gaya-ketik.md](references/gaya-ketik.md): the buyer's words become 12 to 20 lines of playful pseudo-code,
at most 42 characters each, with one or two autocomplete popups, a warning chip, and a terminal ending. Show the
lines to the buyer in chat first. Then:

```bash
node buat.mjs <nama> --stills 3,10,19
node buat.mjs <nama> --fps 60
```

Sound here is made by code (key clicks, camera whooshes, a warm pad, an ending chime); there is one output file.

## What to check on the sheet

- Text is readable: the active line is sharp along its whole length and clearly the brightest thing in frame, the
  background is near black, no line runs past the right edge of the panel (42 characters). Close shots show about
  10 to 15 characters across; that is the look, not a framing error.
- Popups and chips sit beside their line and are not cut by the frame (the camera pulls back for them).
- The window reads as a real editor: sidebar with the file tree in the opening and closing shots, change bars beside
  the line numbers, and every few lines one of popup, Tab suggestion, warning or error chip, selection box, hover
  balloon, live replace. Pick the still seconds for these from `out/<nama>/timeline.json` (`saran`, `popup`,
  `chip`, `balon`, `ganti`, `lebar`).
- Highlight boxes sit on the repeated words that matter. If they landed on filler words, set `"sorot": ["kata"]`
  in the script (or `false` for none).
- The header shows the right file name and project name.
- At least one still is a far shot of the whole editor. A song with no pauses gets a far shot about every 10 seconds
  by itself; a script from words gets one wherever a line has `"kamera": "lebar"`.

## Options

| Option | Meaning |
| --- | --- |
| `--fps 30\|60\|120` | 60 for uploads (platforms do not play more); 30 renders twice as fast; 120 only for 120 Hz screens or slow motion |
| `--stills 2,8,16` | PNG stills at those seconds plus `lembar.jpg`, no video |
| `--from 5 --to 9` | render only that range to `video.mp4` with `node render.mjs --naskah <nama> ...` (no sound), for a quick motion check |
| `--spp 32` | sub-frames per frame (motion blur and depth of field quality); the engine raises it by itself on fast camera moves |
| `--tik 0.3` | loudness of key clicks under a song, 0 for none |
| `--ulang` | listen and write the script again, discarding hand edits |
| `--laju`, `--bidik` | with `node render.mjs --naskah <nama>`: measure camera motion, and where the typed word sits on screen, without rendering |

## Revisions

- Wrong words in a song video: lyric file (see above), same command.
- Different part of the song: `--mulai/--akhir` with `--ulang`.
- Funnier or cleaner code: edit `naskah/<nama>.json` by hand, keeping every sung word in order on its line, same command.
- A line arrives late (`PERINGATAN: baris N terlambat`): the line before it is too long for the gap; shorten it or split it with `"kata": [dari, sampai]`.
- Title, artist: `--judul/--artis`, same command.
- Other words highlighted: `"sorot": ["kata1", "kata2"]` in the script, same command.
- Typing too fast to read (script from words): lower `"cps"` (11 is the default pace).
- More or fewer editor touches: add or remove `popup`, `saran`, `chip` + `garis`, `pilih`, `balon`, `ganti` on lines of the script
  (see the reference); for a song the automatic script already spreads them, `--ulang` regenerates it.
- Colors, camera feel, fonts: these are the look of the product; change them only when the buyer asks, in `public/engine.js` (`TEMA`, `POSE`, `buildCam`), and check with stills before a full render.
