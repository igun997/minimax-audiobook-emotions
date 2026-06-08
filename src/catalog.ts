import type { Gender, Lang } from "./types.js";

export interface CatalogVoice {
  voiceId: string;
  gender: Gender;
  description: string;
}

// Sourced from MiniMax voice catalog (platform.minimax.io).
export const CATALOG: Record<Lang, CatalogVoice[]> = {
  ja: [
    { voiceId: "Japanese_GracefulMaiden", gender: "female", description: "Elegant, gentle young woman" },
    { voiceId: "Japanese_KindLady", gender: "female", description: "Warm, gentle noblewoman" },
    { voiceId: "Japanese_CalmLady", gender: "female", description: "Composed, serene" },
    { voiceId: "Japanese_DependableWoman", gender: "female", description: "Reliable, supportive" },
    { voiceId: "Japanese_DecisivePrincess", gender: "female", description: "Confident, royal princess" },
    { voiceId: "Japanese_ColdQueen", gender: "female", description: "Distant, majestic queen" },
    { voiceId: "Japanese_DominantMan", gender: "male", description: "Powerful, commanding" },
    { voiceId: "Japanese_LoyalKnight", gender: "male", description: "Brave, faithful knight" },
    { voiceId: "Japanese_SeriousCommander", gender: "male", description: "Stern, authoritative" },
    { voiceId: "Japanese_IntellectualSenior", gender: "male", description: "Wise, knowledgeable elder" },
    { voiceId: "Japanese_GentleButler", gender: "male", description: "Polite, refined servant" },
    { voiceId: "Japanese_OptimisticYouth", gender: "male", description: "Cheerful, positive young person" },
    { voiceId: "Japanese_SportyStudent", gender: "male", description: "Energetic athletic student" },
    { voiceId: "Japanese_InnocentBoy", gender: "male", description: "Pure, naive young boy" },
    { voiceId: "Japanese_GenerousIzakayaOwner", gender: "male", description: "Friendly tavern owner" },
  ],
  en: [
    { voiceId: "English_Graceful_Lady", gender: "female", description: "Elegant, refined" },
    { voiceId: "Serene_Woman", gender: "female", description: "Calm, peaceful" },
    { voiceId: "Charming_Lady", gender: "female", description: "Elegant, sophisticated" },
    { voiceId: "English_Whispering_girl", gender: "female", description: "Soft, whisper" },
    { voiceId: "audiobook_female_1", gender: "female", description: "Audiobook narrator" },
    { voiceId: "English_Trustworthy_Man", gender: "male", description: "Reliable, sincere" },
    { voiceId: "English_Gentle-voiced_man", gender: "male", description: "Soft-spoken, kind" },
    { voiceId: "English_Diligent_Man", gender: "male", description: "Hardworking, earnest" },
    { voiceId: "audiobook_male_1", gender: "male", description: "Audiobook narrator" },
  ],
};

export function voicesForLang(lang: Lang): CatalogVoice[] {
  return CATALOG[lang];
}

export function isValidVoice(lang: Lang, voiceId: string): boolean {
  return CATALOG[lang].some((v) => v.voiceId === voiceId);
}
