import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Config } from "./config.js";
import { groupIdFromJwt } from "./tts.js";

export type VideoModel =
  | "MiniMax-Hailuo-2.3"
  | "MiniMax-Hailuo-2.3-Fast"
  | "MiniMax-Hailuo-02"
  | "T2V-01-Director"
  | "T2V-01";

export type VideoResolution = "720P" | "768P" | "1080P";
export type VideoDuration = 6 | 10;

export interface VideoParams {
  prompt: string;
  model?: VideoModel;
  duration?: VideoDuration;
  resolution?: VideoResolution;
  promptOptimizer?: boolean;
  /** I2V: URL or base64 data URI for the initial frame. */
  firstFrameImage?: string;
}

export type VideoStatus =
  | "Preparing"
  | "Queueing"
  | "Processing"
  | "Success"
  | "Fail";

interface BaseResp {
  status_code?: number;
  status_msg?: string;
}

interface CreateTaskResp {
  task_id?: string;
  base_resp?: BaseResp;
}

interface QueryTaskResp {
  status?: VideoStatus;
  file_id?: string;
  base_resp?: BaseResp;
}

interface RetrieveFileResp {
  file?: { download_url?: string };
  base_resp?: BaseResp;
}

export interface VideoProgress {
  taskId: string;
  status: VideoStatus;
  elapsedMs: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Append GroupId query param when the JWT carries one (MiniMax overseas quirk). */
function withGroupId(url: string, apiKey: string): string {
  const gid = groupIdFromJwt(apiKey);
  return gid ? `${url}?GroupId=${encodeURIComponent(gid)}` : url;
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

function checkBaseResp(b: BaseResp | undefined, ctx: string): void {
  const code = b?.status_code;
  if (code && code !== 0) {
    throw new Error(`${ctx} failed (status ${code}: ${b?.status_msg ?? "error"})`);
  }
}

/** Submit a video generation task. Returns task_id. */
export async function createVideoTask(
  p: VideoParams,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const body: Record<string, unknown> = {
    model: p.model ?? cfg.videoModel,
    prompt: p.prompt,
    duration: p.duration ?? 6,
    resolution: p.resolution ?? "768P",
    prompt_optimizer: p.promptOptimizer ?? true,
  };
  if (p.firstFrameImage) body.first_frame_image = p.firstFrameImage;

  const url = withGroupId(`${cfg.videoUrl}/video_generation`, cfg.apiKey);
  const res = await fetchImpl(url, {
    method: "POST",
    headers: authHeaders(cfg.apiKey),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`createVideoTask HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as CreateTaskResp;
  checkBaseResp(data.base_resp, "createVideoTask");
  if (!data.task_id) throw new Error("createVideoTask: no task_id in response");
  return data.task_id;
}

/** Poll a task until Success (returns file_id) or Fail/timeout (throws). */
export async function pollVideoTask(
  taskId: string,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
  opts: { intervalMs?: number; maxWaitMs?: number; onProgress?: (e: VideoProgress) => void } = {},
): Promise<string> {
  const interval = opts.intervalMs ?? 10_000;
  const maxWait = opts.maxWaitMs ?? 600_000;
  const start = Date.now();
  const url = withGroupId(`${cfg.videoUrl}/query/video_generation`, cfg.apiKey);

  while (Date.now() - start < maxWait) {
    const sep = url.includes("?") ? "&" : "?";
    const res = await fetchImpl(`${url}${sep}task_id=${encodeURIComponent(taskId)}`, {
      headers: authHeaders(cfg.apiKey),
    });
    if (!res.ok) {
      throw new Error(`pollVideoTask HTTP ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as QueryTaskResp;
    checkBaseResp(data.base_resp, "pollVideoTask");

    const status = (data.status ?? "Processing") as VideoStatus;
    opts.onProgress?.({ taskId, status, elapsedMs: Date.now() - start });

    if (status === "Success") {
      if (!data.file_id) throw new Error("pollVideoTask: Success but no file_id");
      return data.file_id;
    }
    if (status === "Fail") {
      throw new Error(`Video generation failed (task ${taskId})`);
    }
    await sleep(interval);
  }
  throw new Error(`pollVideoTask timeout after ${maxWait}ms (task ${taskId})`);
}

/** Resolve a file_id to a temporary download URL (valid ~1 hour). */
export async function fetchVideoUrl(
  fileId: string,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const base = withGroupId(`${cfg.videoUrl}/files/retrieve`, cfg.apiKey);
  const sep = base.includes("?") ? "&" : "?";
  const res = await fetchImpl(`${base}${sep}file_id=${encodeURIComponent(fileId)}`, {
    headers: authHeaders(cfg.apiKey),
  });
  if (!res.ok) {
    throw new Error(`fetchVideoUrl HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as RetrieveFileResp;
  checkBaseResp(data.base_resp, "fetchVideoUrl");
  const downloadUrl = data.file?.download_url;
  if (!downloadUrl) throw new Error("fetchVideoUrl: no download_url in response");
  return downloadUrl;
}

/** Download a URL to a local file path (creates parent dirs). */
export async function downloadVideo(
  downloadUrl: string,
  outPath: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(downloadUrl);
  if (!res.ok) {
    throw new Error(`downloadVideo HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(dirname(outPath) || ".", { recursive: true });
  await writeFile(outPath, buf);
}

/** Full pipeline: create task -> poll -> resolve URL -> download to outPath. */
export async function generateVideo(
  p: VideoParams,
  outPath: string,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
  opts: { intervalMs?: number; maxWaitMs?: number; onProgress?: (e: VideoProgress) => void } = {},
): Promise<{ taskId: string; fileId: string; outPath: string }> {
  const taskId = await createVideoTask(p, cfg, fetchImpl);
  const fileId = await pollVideoTask(taskId, cfg, fetchImpl, opts);
  const url = await fetchVideoUrl(fileId, cfg, fetchImpl);
  await downloadVideo(url, outPath, fetchImpl);
  return { taskId, fileId, outPath };
}
