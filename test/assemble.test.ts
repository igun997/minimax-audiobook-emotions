import { describe, expect, it } from "vitest";
import { segmentFilename, buildConcatList } from "../src/assemble.js";
import { groupIdFromJwt } from "../src/tts.js";

describe("assemble", () => {
  it("zero-pads 1-based filenames", () => {
    expect(segmentFilename(0)).toBe("001.mp3");
    expect(segmentFilename(11)).toBe("012.mp3");
  });
  it("builds ffmpeg concat list", () => {
    expect(buildConcatList(["001.mp3", "002.mp3"])).toBe("file '001.mp3'\nfile '002.mp3'\n");
  });
});

describe("groupIdFromJwt", () => {
  it("extracts GroupID from JWT payload", () => {
    const payload = Buffer.from(JSON.stringify({ GroupID: "g123" })).toString("base64url");
    const jwt = `h.${payload}.s`;
    expect(groupIdFromJwt(jwt)).toBe("g123");
  });
  it("returns undefined for non-jwt", () => {
    expect(groupIdFromJwt("not-a-jwt")).toBeUndefined();
  });
});
