#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { run, type ProgressEvent } from "./pipeline.js";

function parseArgs(argv: string[]): { input?: string; outDir?: string; quiet: boolean; force: boolean } {
  const out: { input?: string; outDir?: string; quiet: boolean; force: boolean } = { quiet: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out" || a === "-o") out.outDir = argv[++i];
    else if (a === "--quiet" || a === "-q") out.quiet = true;
    else if (a === "--force" || a === "-f") out.force = true;
    else if (!a.startsWith("-") && !out.input) out.input = a;
  }
  return out;
}

const bar = (done: number, total: number, width = 20): string => {
  const filled = total ? Math.round((done / total) * width) : 0;
  return "[" + "#".repeat(filled) + "-".repeat(width - filled) + "]";
};

function printProgress(e: ProgressEvent): void {
  switch (e.phase) {
    case "start":
      console.error(`\n▶ Job ${e.job}  lang=${e.lang}  ${e.inputChars} chars`);
      break;
    case "analyze:start":
      console.error("→ [1/3] M3 analysis ...");
      break;
    case "analyze:cached":
      console.error("→ [1/3] M3 analysis (cached, skipped)");
      break;
    case "analyze:done":
      console.error(`✓ [1/3] ${e.characters} characters, ${e.segments} segments`);
      for (const [label, vid] of Object.entries(e.voiceMap)) {
        console.error(`    ${label} → ${vid}`);
      }
      break;
    case "tts:start":
      console.error(`→ [2/3] TTS synth: ${e.total} segments, concurrency ${e.concurrency}`);
      break;
    case "tts:segment": {
      const mark = e.status === "ok" ? "✓" : e.status === "skipped" ? "⏭" : "✗";
      const tag = e.status === "skipped" ? " (cached)" : ` ${e.ms}ms`;
      const line = `    ${bar(e.done, e.total)} ${e.done}/${e.total} ${mark} seg ${e.index} (${e.character})${tag}`;
      console.error(e.status === "failed" ? `${line}  ERR: ${e.error}` : line);
      break;
    }
    case "merge:start":
      console.error(`→ [3/3] Merging ${e.count} chunks ...`);
      break;
    case "merge:done":
      console.error(`✓ [3/3] Master: ${e.master}`);
      break;
    case "done":
      console.error(e.failures ? `⚠ Done with ${e.failures} failure(s)` : "✓ Done");
      break;
  }
}

async function main(): Promise<void> {
  const { input, outDir, quiet, force } = parseArgs(process.argv.slice(2));
  if (!input) {
    console.error("Usage: ttsify <input.txt> [--out <dir>] [--quiet] [--force]");
    process.exit(1);
  }

  const cfg = loadConfig();
  const report = await run(input, cfg, {
    outDir,
    force,
    onProgress: quiet ? undefined : printProgress,
  });

  console.error(`\nJob: ${report.job}  (${report.language})`);
  console.error(`Segments: ${report.segments.length}  Failures: ${report.failures}`);
  if (report.master) console.error(`Master: ${report.master}`);
  if (report.failures > 0) process.exit(2);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
