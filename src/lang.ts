import type { Lang } from "./types.js";

/**
 * Per-file language detection. Heuristic: presence of Japanese script
 * (Hiragana, Katakana, CJK ideographs) → ja, else en.
 */
export function detectLang(text: string): Lang {
  const jaChars = text.match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/g);
  const jaCount = jaChars ? jaChars.length : 0;
  const total = text.replace(/\s/g, "").length || 1;
  // If >5% of non-space chars are Japanese script, treat as Japanese.
  return jaCount / total > 0.05 ? "ja" : "en";
}
