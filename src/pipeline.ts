import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { Config } from "./config.js";
import { detectLang } from "./lang.js";
import { analyze } from "./m3.js";
import { synthesize } from "./tts.js";
import { mergeAudio, segmentFilename } from "./assemble.js";
import { AnalysisSchema, type Analysis, type JobReport, type SegmentResult } from "./types.js";

function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function jobId(inputPath: string, inputHash: string): string {
  const base = basename(inputPath, extname(inputPath)).replace(/[^\w-]+/g, "_");
  return `${base}-${inputHash}`;
}

/** Run N async tasks with bounded concurrency, preserving input order in results. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function loadCachedAnalysis(
  analysisPath: string,
  inputHash: string,
): Promise<Analysis | null> {
  if (!existsSync(analysisPath)) return null;
  try {
    const raw = JSON.parse(await readFile(analysisPath, "utf8"));
    if (raw?.__inputHash !== inputHash) return null;
    return AnalysisSchema.parse(raw);
  } catch {
    return null;
  }
}

export type ProgressEvent =
  | { phase: "start"; job: string; lang: "ja" | "en"; inputChars: number }
  | { phase: "analyze:start" }
  | { phase: "analyze:cached" }
  | { phase: "analyze:done"; characters: number; segments: number; voiceMap: Record<string, string> }
  | { phase: "tts:start"; total: number; concurrency: number }
  | { phase: "tts:segment"; index: number; total: number; done: number; character: string; status: "ok" | "failed" | "skipped"; ms: number; error?: string }
  | { phase: "merge:start"; count: number }
  | { phase: "merge:done"; master: string }
  | { phase: "done"; failures: number };

export interface RunOptions {
  outDir?: string;
  fetchImpl?: typeof fetch;
  onProgress?: (e: ProgressEvent) => void;
  force?: boolean;
}

export async function run(
  inputPath: string,
  cfg: Config,
  opts: RunOptions = {},
): Promise<JobReport> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const emit = opts.onProgress ?? (() => {});
  const text = await readFile(inputPath, "utf8");
  const inputHash = hashText(text);
  const lang = detectLang(text);

  const job = jobId(inputPath, inputHash);
  emit({ phase: "start", job, lang, inputChars: text.length });
  const jobDir = opts.outDir ?? join(cfg.outRoot, job);
  const segmentsDir = join(jobDir, "segments");
  await mkdir(segmentsDir, { recursive: true });

  const analysisPath = join(jobDir, "analysis.json");
  const startedAt = new Date().toISOString();

  // Resume from cache when input unchanged.
  let analysis = await loadCachedAnalysis(analysisPath, inputHash);
  if (!analysis) {
    emit({ phase: "analyze:start" });
    analysis = await analyze(text, lang, cfg, fetchImpl);
    await writeFile(
      analysisPath,
      JSON.stringify({ ...analysis, __inputHash: inputHash }, null, 2),
      "utf8",
    );
  } else {
    emit({ phase: "analyze:cached" });
  }

  const voiceById = new Map(analysis.characters.map((c) => [c.label, c.voiceId]));
  const voiceMap: Record<string, string> = Object.fromEntries(voiceById);

  const ordered = [...analysis.segments].sort((a, b) => a.index - b.index);
  emit({
    phase: "analyze:done",
    characters: analysis.characters.length,
    segments: ordered.length,
    voiceMap,
  });

  emit({ phase: "tts:start", total: ordered.length, concurrency: cfg.concurrency });
  let done = 0;
  const results = await mapLimit(ordered, cfg.concurrency, async (seg): Promise<SegmentResult> => {
    const voiceId = voiceById.get(seg.character) ?? analysis!.characters[0].voiceId;
    const file = segmentFilename(seg.index);
    const filePath = join(segmentsDir, file);
    const t0 = Date.now();

    // Resume: skip segments already synthesized (non-empty file on disk).
    if (!opts.force && existsSync(filePath) && statSync(filePath).size > 0) {
      done++;
      emit({ phase: "tts:segment", index: seg.index, total: ordered.length, done, character: seg.character, status: "skipped", ms: 0 });
      return { index: seg.index, character: seg.character, voiceId, status: "ok", file, ms: 0 };
    }

    try {
      const buf = await synthesize(
        { text: seg.text + (seg.pause ?? ""), voiceId, speed: seg.speed },
        cfg,
        fetchImpl,
      );
      await writeFile(filePath, buf);
      const ms = Date.now() - t0;
      done++;
      emit({ phase: "tts:segment", index: seg.index, total: ordered.length, done, character: seg.character, status: "ok", ms });
      return { index: seg.index, character: seg.character, voiceId, status: "ok", file, ms };
    } catch (err) {
      const ms = Date.now() - t0;
      const error = err instanceof Error ? err.message : String(err);
      done++;
      emit({ phase: "tts:segment", index: seg.index, total: ordered.length, done, character: seg.character, status: "failed", ms, error });
      return { index: seg.index, character: seg.character, voiceId, status: "failed", error, ms };
    }
  });

  const ok = results.filter((r) => r.status === "ok");
  const failures = results.length - ok.length;

  let master: string | undefined;
  if (ok.length > 0) {
    emit({ phase: "merge:start", count: ok.length });
    master = join(jobDir, "master.mp3");
    await mergeAudio(segmentsDir, ok.map((r) => r.file!), master);
    emit({ phase: "merge:done", master });
  }
  emit({ phase: "done", failures });

  const report: JobReport = {
    job,
    language: lang,
    inputHash,
    voiceMap,
    segments: results,
    failures,
    master,
    startedAt,
    finishedAt: new Date().toISOString(),
  };
  await writeFile(join(jobDir, "report.json"), JSON.stringify(report, null, 2), "utf8");
  return report;
}
