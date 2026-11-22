import type { WordTiming } from "@junxef/shared";

export const TTS_PORT = Symbol("TtsPort");

export interface TtsRequest {
  text: string;
  segmentId: string;
  voiceId?: string;
  language?: string;
  rate?: number;
  format?: "mp3" | "pcm_s16le";
}

export interface TtsChunk {
  data: Buffer;
  index: number;
}

export interface TtsResult {
  provider: string;
  format: "mp3" | "pcm_s16le";
  sampleRate: number;
  chunks: AsyncIterable<TtsChunk>;
  wordTimings?: WordTiming[];
  durationMs?: number;
}

export interface TtsPort {
  readonly provider: string;
  synthesize(request: TtsRequest): Promise<TtsResult>;
}
