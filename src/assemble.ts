import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Zero-pad a 0-based index to a 3+ digit, 1-based filename. */
export function segmentFilename(index: number): string {
  return `${String(index + 1).padStart(3, "0")}.mp3`;
}

/** Build the FFmpeg concat list file contents from ordered filenames. */
export function buildConcatList(filenames: string[]): string {
  return filenames.map((f) => `file '${f}'`).join("\n") + "\n";
}

/** Concatenate mp3 chunks losslessly via FFmpeg concat demuxer. */
export async function mergeAudio(
  segmentsDir: string,
  filenames: string[],
  outFile: string,
): Promise<void> {
  const listPath = join(segmentsDir, "concat.txt");
  await writeFile(listPath, buildConcatList(filenames), "utf8");

  await new Promise<void>((resolve, reject) => {
    const ff = spawn(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outFile],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let stderr = "";
    ff.stderr.on("data", (d) => (stderr += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
    });
  });
}
