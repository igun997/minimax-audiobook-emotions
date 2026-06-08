import { describe, expect, it } from "vitest";
import { AnalysisSchema } from "../src/types.js";

describe("AnalysisSchema", () => {
  const valid = {
    language: "ja",
    characters: [{ label: "Narrator", gender: "male", voiceId: "Japanese_IntellectualSenior" }],
    segments: [{ index: 0, text: "始まり。", character: "Narrator", speed: 1.0 }],
  };

  it("accepts a valid analysis", () => {
    expect(() => AnalysisSchema.parse(valid)).not.toThrow();
  });
  it("rejects out-of-range speed", () => {
    expect(() => AnalysisSchema.parse({ ...valid, segments: [{ ...valid.segments[0], speed: 3 }] })).toThrow();
  });
  it("rejects empty characters", () => {
    expect(() => AnalysisSchema.parse({ ...valid, characters: [] })).toThrow();
  });
});
