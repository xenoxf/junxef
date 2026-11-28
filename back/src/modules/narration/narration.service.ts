import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { estimateNarrationMs, type NarrationSegment } from "@junxef/shared";
import { TTS_PORT, type TtsPort } from "../../domain/tts-port";
import { NarrationBus } from "../realtime/narration-bus";
import { WorldRuntime } from "../world/world-runtime";

@Injectable()
export class NarrationService {
  constructor(
    @Inject(TTS_PORT) private readonly tts: TtsPort,
    private readonly bus: NarrationBus,
    private readonly runtime: WorldRuntime,
  ) {}

  async synthesize(runId: string, worldId: string, segment: NarrationSegment): Promise<void> {
    const segmentId = segment.id;
    try {
      const result = await this.tts.synthesize({
        text: segment.text,
        segmentId,
        rate: segment.rate,
        voiceId: segment.voice,
        language: segment.language,
      });

      this.bus.broadcast(runId, {
        type: "audio.start",
        segmentId,
        format: result.format,
        sampleRate: result.sampleRate,
        channels: 1,
      });

      let chunks = 0;
      for await (const chunk of result.chunks) {
        this.bus.broadcast(runId, {
          type: "audio.chunk",
          segmentId,
          index: chunk.index,
          data: chunk.data.toString("base64"),
        });
        chunks++;
      }

      const durationMs = result.durationMs ?? estimateNarrationMs(segment.text, segment.rate ?? 1);
      this.bus.broadcast(runId, {
        type: "audio.end",
        segmentId,
        durationMs,
        wordTimings: result.wordTimings,
      });

      const updated: NarrationSegment = {
        ...segment,
        durationMs,
        status: "done",
        wordTimings: result.wordTimings,
      };
      await this.applyStatus(worldId, updated, result.provider, chunks);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[junxef] TTS ${segmentId}: ${message}`);
      this.bus.broadcast(runId, {
        type: "audio.error",
        segmentId,
        code: "TTS_FAILED",
        message: message.slice(0, 240),
      });
    }
  }

  /** Serialize narration completions that race on the same world revision. */
  private async applyStatus(
    worldId: string,
    segment: NarrationSegment,
    provider: string,
    chunks: number,
  ): Promise<void> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const world = await this.runtime.get(worldId);
      if (!world) return;
      try {
        await this.runtime.apply({
          type: "world_delta",
          worldId,
          revision: world.revision + 1,
          source: "system",
          ops: [{ op: "narrate.add", segment }],
          note: `TTS ${provider}: ${chunks} chunks`,
        });
        return;
      } catch (error) {
        if (!(error instanceof ConflictException) || attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
      }
    }
  }
}
