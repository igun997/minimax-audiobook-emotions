import type { Config } from "./config.js";
import { voicesForLang } from "./catalog.js";
import { AnalysisSchema, type Analysis, type Lang } from "./types.js";

function buildSystemPrompt(lang: Lang, maxChars: number): string {
  const voices = voicesForLang(lang)
    .map((v) => `  - ${v.voiceId} (${v.gender}): ${v.description}`)
    .join("\n");
  const langName = lang === "ja" ? "Japanese" : "English";

  return `You are a narration director for ${langName} light-novel audio.
Analyze the prose and return STRICT JSON only (no markdown, no prose outside JSON).

Tasks:
1. Split the text into ordered segments by speaker turn or narration shift.
   Keep each segment text <= ${maxChars} characters. Do not drop or rewrite text.
2. Attribute each segment to a stable character label. Use "Narrator" for narration.
3. Detect each character's gender (male or female). Infer carefully from ALL cues:
   - Pronouns: 彼=male, 彼女=female.
   - Honorifics/titles: 姉/母/娘/妻/お嬢さん/女王/姫/婦人/ちゃん lean female;
     兄/父/息子/夫/王/騎士/殿 lean male.
   - Explicit statements (e.g. "女性もいた", "男二十八人、女四十四人") mean BOTH genders
     exist in that group — split into separate male and female characters when they speak.
   - Speech style, role, and context. Do NOT default everyone to male.
   - If a story states a group has women, at least some speakers MUST be female.
   - Only mark a character male when evidence points to male; otherwise weigh both.
4. Pick exactly one voice_id per character from the catalog below. The voice's gender
   MUST match the character's detected gender. Use a VARIETY of voices; do not assign
   the same voice to multiple distinct characters. Prefer female voices for female
   characters and male voices for male characters.
   The FIRST appearance of a character fixes its voice; reuse it for all later segments.
5. Set "speed" per segment for pacing: ~0.9 for somber/narration, ~1.1 for action,
   1.0 default. Range 0.5-2.0.
6. Optionally add a trailing "pause" marker like "<#0.8#>" after dramatic beats.
   Do not put emotion fields; the TTS model auto-handles emotion.

Available voices (${langName}). female voices: ${voicesForLang(lang).filter((v) => v.gender === "female").map((v) => v.voiceId).join(", ")}. male voices: ${voicesForLang(lang).filter((v) => v.gender === "male").map((v) => v.voiceId).join(", ")}.
${voices}

Output JSON shape:
{
  "language": "${lang}",
  "characters": [{ "label": "Narrator", "gender": "male", "voiceId": "<id>" }],
  "segments": [{ "index": 0, "text": "...", "character": "Narrator", "speed": 1.0, "pause": "<#0.5#>" }]
}

Rules:
- "character" in every segment MUST match a "label" in "characters".
- "voiceId" MUST be one of the catalog ids above, with matching gender.
- A character's voiceId gender MUST equal its "gender" field.
- segments MUST be ordered with index starting at 0, contiguous.`;
}

interface ChatChoice {
  message?: { content?: string };
}
interface ChatResponse {
  choices?: ChatChoice[];
  base_resp?: { status_code?: number; status_msg?: string };
}

function extractJson(content: string): string {
  const trimmed = content.trim();
  // Strip ```json fences if present.
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  // Otherwise take from first { to last }.
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

export async function analyze(
  text: string,
  lang: Lang,
  cfg: Config,
  fetchImpl: typeof fetch = fetch,
): Promise<Analysis> {
  const res = await fetchImpl(cfg.chatUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.m3Model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt(lang, cfg.segmentMaxChars) },
        { role: "user", content: text },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`M3 analysis HTTP ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as ChatResponse;
  if (data.base_resp && data.base_resp.status_code) {
    throw new Error(`M3 error ${data.base_resp.status_code}: ${data.base_resp.status_msg}`);
  }
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("M3 returned empty content");

  const parsed = JSON.parse(extractJson(content));
  return AnalysisSchema.parse(parsed);
}
