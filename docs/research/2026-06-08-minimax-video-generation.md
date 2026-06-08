# MiniMax Video Generation — API Research

Date: 2026-06-08
Source of truth: official MiniMax docs + `MiniMax-AI/skills` repo
(`skills/frontend-dev/scripts/minimax_video.py`, `references/minimax-video-guide.md`).

## Overview

MiniMax video generation is a single async REST API (`/v1/video_generation`)
covering 4 modes:

1. **Text-to-Video (T2V)** — video from a text prompt.
2. **Image-to-Video (I2V)** — video from an initial image + optional text.
3. **First-and-Last-Frame** — video interpolated between a start and end frame.
4. **Subject-Reference** — video keeping a subject's face/features consistent.

Output: 720P/768P/1080P, 25fps, cinematic camera control. Same JWT key
(`MINIMAX_API_KEY`) as TTS — no GroupId needed for the request body.

## Base URLs

| Region | Base |
|--------|------|
| Overseas | `https://api.minimax.io/v1` |
| China Mainland | `https://api.minimaxi.com/v1` |

Auth header: `Authorization: Bearer <MINIMAX_API_KEY>`, `Content-Type: application/json`.

## Models

| Model | Resolution | Duration | Notes |
|-------|-----------|----------|-------|
| `MiniMax-Hailuo-2.3` | 768P, 1080P | 6s, 10s (768P only) | Latest, recommended |
| `MiniMax-Hailuo-2.3-Fast` | 768P, 1080P | 6s, 10s | Faster I2V |
| `MiniMax-Hailuo-02` | 768P, 1080P | 6s, 10s (768P only) | Previous gen |
| `T2V-01-Director` | 720P | 6s | Camera-control optimized |
| `T2V-01` | 720P | 6s | Base model |

## Async flow (3 steps)

1. **Create task** — `POST /v1/video_generation` → returns `task_id`.
2. **Poll** — `GET /v1/query/video_generation?task_id=xxx`
   - status: `Preparing` → `Queueing` → `Processing` → `Success` / `Fail`
   - on `Success` → returns `file_id`.
3. **Download** — `GET /v1/files/retrieve?file_id=xxx` → `file.download_url`
   (valid 1 hour) → fetch + save `.mp4`.

Typical generation: 1–5 min. Every response has `base_resp.status_code`
(0 = ok) + `status_msg`.

## Request body (T2V)

```json
{
  "model": "MiniMax-Hailuo-2.3",
  "prompt": "City skyline at sunset [Push in]",
  "duration": 6,
  "resolution": "768P",
  "prompt_optimizer": true
}
```

I2V adds `first_frame_image` (URL or base64 data URI). First-and-last adds
`last_frame_image`. Subject-reference adds a `subject_reference` array with a
face image.

## Camera commands (inline `[Command]` in prompt)

`[Truck left]` `[Truck right]` `[Push in]` `[Pull out]` `[Pan left]`
`[Pan right]` `[Tilt up]` `[Tilt down]` `[Pedestal up]` `[Pedestal down]`
`[Zoom in]` `[Zoom out]` `[Static shot]` `[Tracking shot]` `[Shake]`

Example: `"A runner sprints through a forest trail [Tracking shot]"`

## Limits

- Prompt: max 2,000 chars.
- 1080P → only 6s duration.
- 10s duration → only 768P (Hailuo-2.3 / 02).
- Download URL expires after 1 hour.

## Pricing (reference, 3rd-party resellers)

- Runware: MiniMax Hailuo 2.3 from $0.28/gen (768P·6s); 1080P higher.
- Official MiniMax platform pricing is per-generation, varies by res/duration.

## Reference TypeScript adapter (matches ln-voicers style)

```ts
// videogen.ts — MiniMax T2V async client
interface VideoOpts {
  model?: string;        // default MiniMax-Hailuo-2.3
  duration?: 6 | 10;     // default 6
  resolution?: "720P" | "768P" | "1080P"; // default 768P
  promptOptimizer?: boolean; // default true
}

async function createVideoTask(prompt: string, apiKey: string, base: string, o: VideoOpts = {}): Promise<string> {
  const res = await fetch(`${base}/video_generation`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: o.model ?? "MiniMax-Hailuo-2.3",
      prompt,
      duration: o.duration ?? 6,
      resolution: o.resolution ?? "768P",
      prompt_optimizer: o.promptOptimizer ?? true,
    }),
  });
  const data = await res.json();
  if (data.base_resp?.status_code !== 0) throw new Error(`API ${data.base_resp?.status_code}: ${data.base_resp?.status_msg}`);
  return data.task_id;
}

async function pollVideoTask(taskId: string, apiKey: string, base: string, interval = 10_000, maxWait = 600_000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < maxWait) {
    const res = await fetch(`${base}/query/video_generation?task_id=${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = await res.json();
    if (data.status === "Success") return data.file_id;
    if (data.status === "Fail") throw new Error(`Video gen failed: ${JSON.stringify(data)}`);
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`Timeout; task_id=${taskId}`);
}

async function fetchVideoUrl(fileId: string, apiKey: string, base: string): Promise<string> {
  const res = await fetch(`${base}/files/retrieve?file_id=${fileId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const data = await res.json();
  return data.file?.download_url;
}
```

## Relevance to ln-voicers

- Same async-task + poll + retrieve shape; the TTS module already handles JWT
  auth, retry/backoff — those helpers port directly.
- Possible feature: per-character or per-scene clips (T2V from M3 segment text),
  or I2V from a cover image, then mux with the synthesized `master.mp3` via
  FFmpeg into a narrated video.
- Caveat: video is per-clip ≤10s; a full novel would need many clips +
  storyboard logic. Audiobook-with-static-image (single I2V/T2V loop + audio)
  is the cheapest first step.

## Sources

- https://platform.minimax.io/docs/guides/video-generation
- https://platform.minimax.io/docs/api-reference/video-generation-t2v
- https://platform.minimax.io/docs/api-reference/video-generation-i2v
- https://platform.minimax.io/docs/api-reference/api-overview
- MiniMax-AI/skills: skills/frontend-dev/{scripts/minimax_video.py, references/minimax-video-guide.md}
- https://runware.ai/docs/models/minimax-hailuo-2-3 (pricing)
