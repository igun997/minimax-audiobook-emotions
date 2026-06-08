import type { Config } from "./config.js";

export interface TtsParams {
  text: string;
  voiceId: string;
  speed: number;
}

interface T2AResponse {
  data?: { audio?: string; status?: number };
  base_resp?: { status_code?: number; status_msg?: string };
}

/** Decode the GroupId embedded in a MiniMax JWT payload, if present. */
export function groupIdFromJwt(jwt: string): string | undefined {
  const parts = jwt.split(".");
  if (parts.length < 2) return undefined;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    const gid = payload.GroupID ?? payload.GroupId ?? payload.group_id;
    return typeof gid === "string" ? gid : undefined;
  } catch {
    return undefined;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function buildBody(cfg: Config, p: TtsParams): string {
  return JSON.stringify({
    model: cfg.ttsModel,
    text: p.text,
    stream: false,
    voice_setting: { voice_id: p.voiceId, speed: p.speed, vol: 1.0, pitch: 0 },
    audio_setting: {
      sample_rate: cfg.sampleRate,
      format: cfg.format,
      channel: cfg.channel,
    },
  });
}

async function callOnce(
  url: string,
  cfg: Config,
  p: TtsParams,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; buf: Buffer } | { ok: false; status: number; msg: string }> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: buildBody(cfg, p),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, msg: await res.text() };
  }

  const data = (await res.json()) as T2AResponse;
  const code = data.base_resp?.status_code;
  if (code && code !== 0) {
    // 1004 = auth/group issue on MiniMax.
    return { ok: false, status: code, msg: data.base_resp?.status_msg ?? "tts error" };
  }
  const hex = data.data?.audio;
  if (!hex) return { ok: false, status: -1, msg: "empty audio in response" };
  return { ok: true, buf: Buffer.from(hex, "hex") };
}

/** Synthesize one segment to an audio Buffer, with retry + group-id fallback. */
export async function synthesize(
  p: TtsParams,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
): Promise<Buffer> {
  const gid = groupIdFromJwt(cfg.apiKey);
  const urls = [cfg.ttsUrl];
  if (gid) urls.push(`${cfg.ttsUrl}?GroupId=${encodeURIComponent(gid)}`);

  let lastErr = "unknown error";
  for (let attempt = 0; attempt < cfg.retries; attempt++) {
    for (const url of urls) {
      const r = await callOnce(url, cfg, p, fetchImpl);
      if (r.ok) return r.buf;
      lastErr = `status ${r.status}: ${r.msg}`;
      // Retry on rate-limit/server errors; auth-group errors try next url.
      const retryable =
        r.status === 429 || r.status >= 500 || r.status === 1004 || r.status === 1002;
      if (!retryable && r.status !== -1) {
        throw new Error(`TTS failed (${lastErr})`);
      }
    }
    await sleep(2 ** attempt * 500);
  }
  throw new Error(`TTS failed after ${cfg.retries} attempts (${lastErr})`);
}
