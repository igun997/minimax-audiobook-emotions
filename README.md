# ln-voicers

Light-novel text-to-speech pipeline. Converts a `.txt` file into natural narrated
audio using MiniMax models: **M3** for analysis (segment, attribute speakers, pick
voices) and **MiniMax TTS** (`speech-2.8-hd`) for synthesis. Bilingual JA/EN
(per-file language).

## Setup

```bash
npm install
cp .env.example .env   # set MINIMAX_API_KEY (key only, no GroupId)
```

Requires Node >= 22 and `ffmpeg` on PATH.

## Usage

```bash
npm run dev -- path/to/novel.txt            # run with tsx
# or after build:
npm run build && node dist/index.js novel.txt --out out/myjob
```

## Pipeline

1. **Language detect** — per-file (JA vs EN) by script heuristic.
2. **M3 analysis** — `MiniMax-M3`, JSON mode. Splits prose into segments,
   attributes a stable character label per segment, detects gender, picks one
   MiniMax `voiceId` per character (first appearance fixes the voice), sets pacing.
3. **TTS synth** — `speech-2.8-hd`, auto-emotion. Per-segment audio chunks,
   bounded concurrency, retry with backoff, JWT GroupId fallback on auth errors.
4. **Assembly** — writes per-segment mp3s + FFmpeg concat → `master.mp3`.

## Output

```
out/<job>/
  analysis.json   # M3 output (cached for resume by input hash)
  segments/001.mp3 ... NNN.mp3
  master.mp3
  report.json     # per-segment status, failures, voice map, timings
```

Re-running the same input reuses `analysis.json` (skips the M3 call).

## Sample input

Plain `.txt`, one paragraph or line of dialogue per line. Dialogue in Japanese
quotes (`「…」`) is attributed to speakers; narration stays with the narrator.

```text
　夕方の台所。あたしはお兄ちゃんのアンガを見つけて、ぱたぱたと駆け寄った。

「アンガお兄ちゃん！ おかえりなさいっ」

　あたしはにっこり笑って、お兄ちゃんの袖をきゅっと握った。

「ねえねえ、今日ね、学校で絵を描いたの。アンガお兄ちゃんの絵だよ。見て見てっ」

　アンガは靴を脱ぎながら、優しく笑った。

「ただいま。お、すごいな。後でちゃんと見せてくれよ」
```

Run it:

```bash
npm run dev -- sample.txt --out out/sample
```

M3 attributes the narrator and `アンガお兄ちゃん` plus the little sister as distinct
characters, assigns a gender-matched MiniMax voice to each, and TTS synthesizes
per-segment audio merged into `out/sample/master.mp3`.

## Design

See `docs/plans/2026-06-08-ln-voicers-tts-pipeline-design.md`.
