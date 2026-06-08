import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import {
  createVideoTask,
  fetchVideoUrl,
  generateVideo,
  pollVideoTask,
} from "../src/videogen.js";

const cfg = loadConfig({ apiKey: "test-key" });

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => new ArrayBuffer(8),
  } as unknown as Response;
}

describe("videogen", () => {
  it("createVideoTask returns task_id", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ task_id: "t123", base_resp: { status_code: 0 } }),
    );
    const id = await createVideoTask({ prompt: "a cat" }, cfg, fetchImpl as unknown as typeof fetch);
    expect(id).toBe("t123");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain("/video_generation");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model).toBe("MiniMax-Hailuo-2.3");
    expect(body.prompt).toBe("a cat");
    expect(body.resolution).toBe("768P");
  });

  it("createVideoTask throws on API error code", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ base_resp: { status_code: 1004, status_msg: "auth" } }),
    );
    await expect(
      createVideoTask({ prompt: "x" }, cfg, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/1004/);
  });

  it("pollVideoTask returns file_id on Success", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: "Processing", base_resp: { status_code: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ status: "Success", file_id: "f9", base_resp: { status_code: 0 } }));
    const fileId = await pollVideoTask("t1", cfg, fetchImpl as unknown as typeof fetch, {
      intervalMs: 1,
      maxWaitMs: 1000,
    });
    expect(fileId).toBe("f9");
  });

  it("pollVideoTask throws on Fail", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ status: "Fail", base_resp: { status_code: 0 } }),
    );
    await expect(
      pollVideoTask("t1", cfg, fetchImpl as unknown as typeof fetch, { intervalMs: 1, maxWaitMs: 1000 }),
    ).rejects.toThrow(/failed/);
  });

  it("fetchVideoUrl returns download_url", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ file: { download_url: "https://x/y.mp4" }, base_resp: { status_code: 0 } }),
    );
    const url = await fetchVideoUrl("f9", cfg, fetchImpl as unknown as typeof fetch);
    expect(url).toBe("https://x/y.mp4");
  });

  it("generateVideo runs full pipeline", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ task_id: "t1", base_resp: { status_code: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ status: "Success", file_id: "f1", base_resp: { status_code: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ file: { download_url: "https://x/y.mp4" }, base_resp: { status_code: 0 } }))
      .mockResolvedValueOnce(jsonResponse({}));
    const res = await generateVideo(
      { prompt: "a cat" },
      "out/test-vid.mp4",
      cfg,
      fetchImpl as unknown as typeof fetch,
      { intervalMs: 1, maxWaitMs: 1000 },
    );
    expect(res.taskId).toBe("t1");
    expect(res.fileId).toBe("f1");
  });
});
