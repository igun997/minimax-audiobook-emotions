#!/usr/bin/env node
import { loadConfig } from "./config.js";
import {
  generateVideo,
  type VideoDuration,
  type VideoModel,
  type VideoResolution,
} from "./videogen.js";

interface Args {
  prompt?: string;
  out?: string;
  model?: VideoModel;
  duration?: VideoDuration;
  resolution?: VideoResolution;
  firstFrame?: string;
  noOptimize: boolean;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { noOptimize: false };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--out" || t === "-o") a.out = argv[++i];
    else if (t === "--model" || t === "-m") a.model = argv[++i] as VideoModel;
    else if (t === "--duration" || t === "-d") a.duration = Number(argv[++i]) as VideoDuration;
    else if (t === "--resolution" || t === "-r") a.resolution = argv[++i] as VideoResolution;
    else if (t === "--first-frame" || t === "-i") a.firstFrame = argv[++i];
    else if (t === "--no-optimize") a.noOptimize = true;
    else if (!t.startsWith("-") && !a.prompt) a.prompt = t;
  }
  return a;
}

async function main(): Promise<void> {
  const a = parseArgs(process.argv.slice(2));
  if (!a.prompt) {
    console.error(
      'Usage: vidgen "<prompt>" --out clip.mp4 [--model MiniMax-Hailuo-2.3]\n' +
        "       [--duration 6|10] [--resolution 720P|768P|1080P] [--first-frame <url|dataURI>] [--no-optimize]",
    );
    process.exit(1);
  }
  const out = a.out ?? "out/video.mp4";
  const cfg = loadConfig();

  console.error(`▶ Video task: ${a.model ?? cfg.videoModel}  ${a.resolution ?? "768P"}  ${a.duration ?? 6}s`);
  console.error(`  prompt: ${a.prompt.slice(0, 100)}${a.prompt.length > 100 ? "…" : ""}`);

  const res = await generateVideo(
    {
      prompt: a.prompt,
      model: a.model,
      duration: a.duration,
      resolution: a.resolution,
      promptOptimizer: !a.noOptimize,
      firstFrameImage: a.firstFrame,
    },
    out,
    cfg,
    fetch,
    {
      onProgress: (e) =>
        console.error(`  [${Math.round(e.elapsedMs / 1000)}s] ${e.status} …`),
    },
  );
  console.error(`✓ Saved ${res.outPath}  (task ${res.taskId})`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
