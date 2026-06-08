import { describe, expect, it } from "vitest";
import { detectLang } from "../src/lang.js";

describe("detectLang", () => {
  it("detects Japanese from kana", () => {
    expect(detectLang("これはテストです。")).toBe("ja");
  });
  it("detects Japanese from mixed kanji+kana prose", () => {
    expect(detectLang("彼は走った。「待って！」と彼女が叫んだ。")).toBe("ja");
  });
  it("detects English", () => {
    expect(detectLang("He ran. \"Wait!\" she cried.")).toBe("en");
  });
  it("treats mostly-latin with stray symbols as English", () => {
    expect(detectLang("Chapter 1 — the beginning, part II.")).toBe("en");
  });
});
