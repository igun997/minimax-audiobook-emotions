#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "./config.js";
import {
  generateVideo,
  type VideoDuration,
  type VideoModel,
  type VideoResolution,
} from "./videogen.js";

interface Shot {
  id: string;
  prompt: string;
  duration?: VideoDuration;
  /** Optional list of character keys (from story.characters) to inject. Defaults to all. */
  characters?: string[];
}

interface Storyline {
  title: string;
  model?: VideoModel;
  resolution?: VideoResolution;
  style?: string;
  /** Single character description (legacy) ... */
  character?: string;
  /** ... or a map of named character descriptions. */
  characters?: Record<string, string>;
  audioTrack?: string;
  shots: Shot[];
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: "inherit" });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

function fullPrompt(s: Storyline, shot: Shot): string {
  const charDescs: string[] = [];
  if (s.character) charDescs.push(s.character);
  if (s.characters) {
    const keys = shot.characters ?? Object.keys(s.characters);
    for (const k of keys) {
      const d = s.characters[k];
      if (d) charDescs.push(d);
    }
  }
  return [...charDescs, s.style, shot.prompt].filter(Boolean).join(", ");
}

async function main(): Promise<void> {
  const [storyPath, outDirArg] = process.argv.slice(2);
  if (!storyPath) {
    console.error("Usage: vidstory <storyline.json> [outDir]");
    process.exit(1);
  }
  const story = JSON.parse(await readFile(storyPath, "utf8")) as Storyline;
  const outDir = outDirArg ?? join("out", "story-" + story.title.replace(/[^\w-]+/g, "_"));
  const clipsDir = join(outDir, "clips");
  await mkdir(clipsDir, { recursive: true });

  const cfg = loadConfig();
  console.error(`▶ Storyboard: ${story.title}  (${story.shots.length} shots)`);

  const clipFiles: string[] = [];
  for (const [i, shot] of story.shots.entries()) {
    const clip = join(clipsDir, `${String(i + 1).padStart(2, "0")}-${shot.id}.mp4`);
    console.error(`→ [${i + 1}/${story.shots.length}] ${shot.id}`);
    await generateVideo(
      {
        prompt: fullPrompt(story, shot),
        model: story.model,
        resolution: story.resolution,
        duration: shot.duration ?? 6,
      },
      clip,
      cfg,
      fetch,
      { onProgress: (e) => console.error(`    [${Math.round(e.elapsedMs / 1000)}s] ${e.status}`) },
    );
    clipFiles.push(clip);
  }

  // Concat clips (requires ffmpeg). Re-encode for safe concatenation.
  const listPath = join(outDir, "clips.txt");
  await writeFile(listPath, clipFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const silent = join(outDir, "storyboard_silent.mp4");
  console.error("→ Concatenating clips ...");
  await run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", silent]);

  let finalOut = silent;
  if (story.audioTrack) {
    finalOut = join(outDir, "final.mp4");
    console.error(`→ Muxing audio (${story.audioTrack}) ...`);
    await run("ffmpeg", [
      "-y", "-i", silent, "-i", story.audioTrack,
      "-c:v", "copy", "-c:a", "aac", "-shortest", finalOut,
    ]);
  }
  console.error(`✓ Done: ${finalOut}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
