import { describe, expect, it } from "vitest";
import { voicesForLang, isValidVoice } from "../src/catalog.js";

describe("catalog", () => {
  it("returns Japanese voices with both genders", () => {
    const v = voicesForLang("ja");
    expect(v.length).toBeGreaterThan(0);
    expect(v.some((x) => x.gender === "male")).toBe(true);
    expect(v.some((x) => x.gender === "female")).toBe(true);
  });
  it("validates known voice ids", () => {
    expect(isValidVoice("ja", "Japanese_GracefulMaiden")).toBe(true);
    expect(isValidVoice("en", "audiobook_male_1")).toBe(true);
    expect(isValidVoice("ja", "Nonexistent_Voice")).toBe(false);
  });
});
