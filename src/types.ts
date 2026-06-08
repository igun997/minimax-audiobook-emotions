import { z } from "zod";

export type Lang = "ja" | "en";
export type Gender = "male" | "female";

export const CharacterSchema = z.object({
  label: z.string().min(1),
  gender: z.enum(["male", "female"]),
  voiceId: z.string().min(1),
});

export const SegmentSchema = z.object({
  index: z.number().int().nonnegative(),
  text: z.string().min(1),
  character: z.string().min(1),
  speed: z.number().min(0.5).max(2.0),
  pause: z.string().optional(),
});

export const AnalysisSchema = z.object({
  language: z.enum(["ja", "en"]),
  characters: z.array(CharacterSchema).min(1),
  segments: z.array(SegmentSchema).min(1),
});

export type Character = z.infer<typeof CharacterSchema>;
export type Segment = z.infer<typeof SegmentSchema>;
export type Analysis = z.infer<typeof AnalysisSchema>;

export interface SegmentResult {
  index: number;
  character: string;
  voiceId: string;
  status: "ok" | "failed";
  file?: string;
  error?: string;
  ms?: number;
}

export interface JobReport {
  job: string;
  language: Lang;
  inputHash: string;
  voiceMap: Record<string, string>;
  segments: SegmentResult[];
  failures: number;
  master?: string;
  startedAt: string;
  finishedAt: string;
}
