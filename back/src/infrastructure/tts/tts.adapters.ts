import type { TtsChunk, TtsPort, TtsRequest, TtsResult } from "../../domain/tts-port";

/**
 * OpenRouter is the only external API in this product.
 * Narration is synthesized locally in the browser (Web Speech / Kokoro),
 * so the backend only emits the text and timing envelope.
 */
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
