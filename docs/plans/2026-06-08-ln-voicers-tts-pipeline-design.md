# ln-voicers — Text-to-Speech Pipeline Design

Date: 2026-06-08
Status: Approved design (pre-implementation)

## Goal

Convert a light-novel text file into natural, human-sounding narrated audio
using MiniMax models. Two stages: M3 analysis (segment, attribute, pick voice)
then MiniMax TTS synthesis. Bilingual (Japanese + English), per-file language.

## Stack

- TypeScript, Node 22 (built-in `fetch`)
- Run: `tsx`; Build: `tsc`/`tsup`
- FFmpeg (system dep) for audio merge
- Single vendor: MiniMax. Auth: `MINIMAX_API_KEY` only (no GroupId).

## Architecture

```
text file (JA or EN)
   │
   ▼
[1] Language detect (per-file)
   │
   ▼
[2] M3 analysis  ──→ analysis.json (strict JSON via M3 JSON mode)
   │   segments[] { index, text, character, speed, pause? }
   │   characters[] { label, gender, voiceId }
   │   - segment prose into chunks (≤ ~2000 chars)
   │   - attribute speaker → stable character label (narrator = "Narrator")
   │   - detect gender + expression
   │   - pick MiniMax voiceId from language-filtered catalog
   │   - track character→voiceId (first appearance wins, reused)
   ▼
[3] TTS synth (speech-2.8-hd, auto-emotion)
   │   per segment → audio chunk (mp3, 32kHz, mono)
   │   apply voiceId + speed + pause markers
   │   bounded concurrency, retry w/ backoff
   ▼
[4] Assembly
   │   per-segment files + FFmpeg concat → master.mp3
   ▼
out/<job>/  analysis.json, segments/NNN.mp3, master.mp3, report.json
```

## Decisions

- **Input shape:** mixed prose. M3 segments, attributes speakers, voices each segment.
- **Language:** JA + EN, per-file (whole file one language).
- **Voice selection:** M3 picks MiniMax voice ID directly from a supplied catalog
  (filtered to detected language). Applies to both JA and EN.
- **Character consistency:** M3 assigns stable character labels; first appearance
  picks the voiceId, reused for the whole file.
- **M3 access:** hosted MiniMax global API, model `MiniMax-M3`, OpenAI-compatible
  chat-completions with JSON mode.
- **TTS quality:** hybrid — `speech-2.8-hd` with auto-emotion (most natural for
  light-novel narration). M3 still controls voiceId + speed + pause markers.
  Emotion is auto-derived by TTS from text; no manual emotion field.
- **Output:** both per-segment files and a merged master (FFmpeg concat).
- **Resumability:** cache analysis.json keyed by input-text hash; re-run skips the
  M3 stage when unchanged (M3 is the slow/expensive step).
- **Auth:** key-only. Use `Authorization: Bearer ${MINIMAX_API_KEY}`. If TTS 401s
  on missing group, decode GroupId from the JWT payload at runtime and retry with
  the GroupId query param (fallback, no extra env var).

## M3 Analysis Stage

System prompt supplies the language-filtered voice catalog + segmentation rules.
User message = full text (M3 has 1M context, whole novel fits).

Output schema (validated with zod):

```ts
interface Analysis {
  language: "ja" | "en";
  characters: { label: string; gender: "male" | "female"; voiceId: string }[];
  segments: {
    index: number;
    text: string;        // segment prose (≤ chunk limit)
    character: string;   // references characters[].label
    speed: number;       // 0.5–2.0, M3 picks for pacing
    pause?: string;      // optional trailing pause marker, e.g. "<#0.8#>"
  }[];
}
```

Prompt rules:
- Segment by speaker turn / narration shift; keep segments ≤ ~2000 chars.
- Stable `character` label; narrator = `"Narrator"`.
- First appearance picks voiceId from catalog (gender + language match); reuse after.
- `speed`: ~0.9 somber/narration, ~1.1 action.
- No emotion field — `speech-2.8-hd` auto-handles emotion.

## TTS Synthesis Stage

```
POST https://api.minimax.io/v1/t2a_v2
Authorization: Bearer ${MINIMAX_API_KEY}
{
  model: "speech-2.8-hd",
  text: segment.text + (segment.pause ?? ""),
  stream: false,
  voice_setting: { voice_id, speed, vol: 1.0, pitch: 0 },
  audio_setting: { sample_rate: 32000, format: "mp3", channel: 1 }
}
```

- Response: hex-encoded audio in `data.audio` → decode to Buffer → write chunk.
- Concurrency: independent segments, bounded parallelism (default 4). Preserve
  order by `index` for assembly.
- Retry per segment with exponential backoff on 429/5xx.
- On 401 missing-group: decode JWT, retry with GroupId query param.
- Failure policy: collect failures, continue, report at end (one bad segment
  must not kill a long run).

## Assembly & Output

- Per-segment files: `out/<job>/segments/001.mp3` ... zero-padded for sort order.
- Merge via FFmpeg concat demuxer (lossless, no re-encode):
  `ffmpeg -f concat -safe 0 -i list.txt -c copy out/<job>/master.mp3`
  All chunks share codec/rate (32kHz mono mp3) so `-c copy` is safe.

Artifacts:

```
out/<job>/
  analysis.json     ← M3 output (audit/debug/resume)
  segments/001.mp3 ... NNN.mp3
  master.mp3
  report.json       ← per-segment status, failures, voice map, timings
```

Job id: input filename + timestamp (e.g. `mynovel-20260608-053717`).

## Project Structure

```
src/
  index.ts      ← CLI entry: ttsify <input.txt> [--out dir]
  config.ts     ← env load (MINIMAX_API_KEY), constants
  catalog.ts    ← JA + EN voice catalog constants
  lang.ts       ← per-file language detect
  m3.ts         ← analysis stage (chat JSON mode)
  tts.ts        ← t2a_v2 synth + JWT group fallback
  assemble.ts   ← FFmpeg concat + file writes
  pipeline.ts   ← orchestrates stages, cache, concurrency
  types.ts      ← Analysis, Segment, etc.
out/
test/
```

## Voice Catalog (from MiniMax docs)

Japanese (gendered by description):
- Female: `Japanese_GracefulMaiden`, `Japanese_KindLady`, `Japanese_CalmLady`,
  `Japanese_DependableWoman`, `Japanese_DecisivePrincess`, `Japanese_ColdQueen`
- Male: `Japanese_DominantMan`, `Japanese_LoyalKnight`, `Japanese_SeriousCommander`,
  `Japanese_IntellectualSenior`, `Japanese_GentleButler`, `Japanese_OptimisticYouth`,
  `Japanese_SportyStudent`, `Japanese_InnocentBoy`, `Japanese_GenerousIzakayaOwner`

English:
- Female: `English_Graceful_Lady`, `Serene_Woman`, `Charming_Lady`,
  `English_Whispering_girl`, `audiobook_female_1`
- Male: `English_Trustworthy_Man`, `English_Gentle-voiced_man`,
  `English_Diligent_Man`, `audiobook_male_1`

## Config Defaults

- model: `speech-2.8-hd`
- sample_rate: 32000, format mp3, channel 1
- concurrency: 4
- retry: 3x exponential backoff
- segment max chars: ~2000 (sync TTS hard limit 10000)

## Testing

- Unit: lang detect, catalog filtering, JWT decode, M3 JSON parse/validate (zod),
  assemble list.txt generation.
- Mock MiniMax HTTP (no live calls).
- One integration smoke test behind env flag for real API.
