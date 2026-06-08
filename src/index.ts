#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { run } from "./pipeline.js";

function parseArgs(argv: string[]): { input?: string; outDir?: string } {
  const out: { input?: string; outDir?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out" || a === "-o") out.outDir = argv[++i];
    else if (!a.startsWith("-") && !out.input) out.input = a;
  }
  return out;
}

async function main(): Promise<void> {
  const { input, outDir } = parseArgs(process.argv.slice(2));
  if (!input) {
    console.error("Usage: ttsify <input.txt> [--out <dir>]");
    process.exit(1);
  }

  const cfg = loadConfig();
  console.error(`Analyzing ${input} ...`);
  const report = await run(input, cfg, { outDir });

  console.error(`\nJob: ${report.job}  (${report.language})`);
  console.error(`Segments: ${report.segments.length}  Failures: ${report.failures}`);
  console.error(`Voices: ${JSON.stringify(report.voiceMap)}`);
  if (report.master) console.error(`Master: ${report.master}`);
  if (report.failures > 0) {
    for (const s of report.segments.filter((x) => x.status === "failed")) {
      console.error(`  ! segment ${s.index} (${s.character}): ${s.error}`);
    }
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
