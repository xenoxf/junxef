import type { TtsChunk, TtsPort, TtsRequest, TtsResult } from "../../domain/tts-port";

async function* streamBody(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<TtsChunk> {
  let index = 0;
  for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
    if (part.byteLength > 0) yield { data: Buffer.from(part), index: index++ };
  }
}

/** ElevenLabs Eleven v4 Turbo — best quality, streaming HTTP response. */
export class ElevenLabsTts implements TtsPort {
  readonly provider = "eleven_v4_turbo";

  constructor(
    private readonly apiKey: string,
    private readonly voiceId: string,
  ) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(request.voiceId ?? this.voiceId)}/stream`,
      {
        method: "POST",
        headers: {
          "xi-api-key": this.apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: request.text,
          model_id: "eleven_v4_turbo",
          voice_settings: { speed: request.rate ?? 1 },
        }),
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!response.ok) throw new Error(`ElevenLabs ${response.status}: ${(await response.text()).slice(0, 200)}`);
    if (!response.body) throw new Error("ElevenLabs returned no audio stream");
    return {
      provider: this.provider,
      format: "mp3",
      sampleRate: 44_100,
      chunks: streamBody(response.body),
    };
  }
}

/** Cartesia Sonic 3.6 — automatic failover with word timestamps support. */
export class CartesiaTts implements TtsPort {
  readonly provider = "sonic_3.6";

  constructor(
    private readonly apiKey: string,
    private readonly voiceId: string,
  ) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    const response = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      headers: {
        "X-API-Key": this.apiKey,
        "Cartesia-Version": "2026-08-14",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transcript: request.text,
        model_id: "sonic-3.6",
        voice: { mode: "id", id: request.voiceId ?? this.voiceId },
        language: request.language ?? "es",
        output_format: { container: "mp3", encoding: "mp3", sample_rate: 44_100 },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Cartesia ${response.status}: ${(await response.text()).slice(0, 200)}`);
    if (!response.body) throw new Error("Cartesia returned no audio stream");
    return {
      provider: this.provider,
      format: "mp3",
      sampleRate: 44_100,
      chunks: streamBody(response.body),
    };
  }
}

export class FallbackTts implements TtsPort {
  readonly provider: string;

  constructor(
    private readonly primary: TtsPort,
    private readonly secondary: TtsPort,
  ) {
    this.provider = `${primary.provider}+${secondary.provider}`;
  }

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    try {
      return await this.primary.synthesize(request);
    } catch {
      return this.secondary.synthesize(request);
    }
  }
}

/** No API key configured: the browser synthesizes with Kokoro/Web Speech. */
export class LocalOnlyTts implements TtsPort {
  readonly provider = "local-browser";

  async synthesize(): Promise<TtsResult> {
    const empty: AsyncIterable<TtsChunk> = {
      [Symbol.asyncIterator]: () => ({
        next: async () => ({ done: true as const, value: undefined as never }),
      }),
    };
    return { provider: this.provider, format: "mp3", sampleRate: 44_100, chunks: empty };
  }
}
