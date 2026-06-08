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

## Video generation (MiniMax Hailuo)

Text-to-video via MiniMax's async `/v1/video_generation` API (overseas base
`https://api.minimax.io/v1`). Single clip or a full storyboard muxed with the
narrated `master.mp3`.

Single clip:

```bash
npm run vidgen -- "City skyline at sunset [Push in]" --out out/city.mp4 \
  --model MiniMax-Hailuo-2.3 --duration 6 --resolution 768P
```

Storyboard (multi-shot, concat + audio mux, needs `ffmpeg`):

```bash
npm run vidstory -- sample_storyline.json out/story
```

Flow: `POST /v1/video_generation` → `task_id`, poll
`GET /v1/query/video_generation?task_id=` (`Preparing→Queueing→Processing→Success/Fail`)
→ `file_id`, then `GET /v1/files/retrieve?file_id=` → `download_url` (valid 1h).

Models: `MiniMax-Hailuo-2.3` (default), `-Fast`, `MiniMax-Hailuo-02`,
`T2V-01-Director`, `T2V-01`. Limits: prompt ≤2000 chars; 1080P→6s only;
10s→768P only. Camera commands like `[Push in]` `[Tracking shot]` `[Pan left]`
go inline in the prompt. See `docs/research/2026-06-08-minimax-video-generation.md`.

The `sample_storyline.json` storyboard turns the `sample3.txt` (Indonesian
"marah → minta maaf") scene into 7 cinematic shots, generated per clip then
merged with `out/sample3/master.mp3` into a narrated video.

## Design

See `docs/plans/2026-06-08-ln-voicers-tts-pipeline-design.md`.
