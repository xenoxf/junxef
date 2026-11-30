import type { TtsChunk, TtsPort, TtsRequest, TtsResult } from "../../domain/tts-port";

export class LocalOnlyTts implements TtsPort {
  readonly provider = "browser-local";

  async synthesize(_request: TtsRequest): Promise<TtsResult> {
    const empty: AsyncIterable<TtsChunk> = {
      [Symbol.asyncIterator]: () => ({
        next: async () => ({ done: true as const, value: undefined as never }),
      }),
    };
    return { provider: this.provider, format: "mp3", sampleRate: 44_100, chunks: empty };
  }
}
