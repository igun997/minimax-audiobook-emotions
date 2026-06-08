export interface Config {
  apiKey: string;
  chatUrl: string;
  ttsUrl: string;
  m3Model: string;
  ttsModel: string;
  sampleRate: number;
  format: "mp3";
  channel: number;
  concurrency: number;
  retries: number;
  segmentMaxChars: number;
  outRoot: string;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const apiKey = process.env.MINIMAX_API_KEY ?? "";
  if (!apiKey && !overrides.apiKey) {
    throw new Error("MINIMAX_API_KEY is not set (see .env.example)");
  }
  return {
    apiKey,
    chatUrl: "https://api.minimax.io/v1/text/chatcompletion_v2",
    ttsUrl: "https://api.minimax.io/v1/t2a_v2",
    m3Model: "MiniMax-M3",
    ttsModel: "speech-2.8-hd",
    sampleRate: 32000,
    format: "mp3",
    channel: 1,
    concurrency: 4,
    retries: 3,
    segmentMaxChars: 2000,
    outRoot: "out",
    ...overrides,
  };
}
