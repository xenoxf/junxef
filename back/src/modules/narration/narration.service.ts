import { Inject, Injectable } from "@nestjs/common";
import type { NarrationSegment } from "@junxef/shared";
import { TTS_PORT, type TtsPort } from "../../domain/tts-port";
import { NarrationBus } from "../realtime/narration-bus";
import { WorldRuntime } from "../world/world-runtime";

const estimateDuration = (text: string, rate = 1): number =>
  Math.max(800, (text.trim().split(/\s+/).length / (150 * rate)) * 60_000);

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

      const durationMs = result.durationMs ?? estimateDuration(segment.text, segment.rate);
      this.bus.broadcast(runId, {
        type: "audio.end",
        segmentId,
        durationMs,
        wordTimings: result.wordTimings,
      });

      const world = await this.runtime.get(worldId);
      if (!world) return;
      const updated: NarrationSegment = {
        ...segment,
        durationMs,
        status: "done",
        wordTimings: result.wordTimings,
      };
      await this.runtime.apply({
        type: "world_delta",
        worldId,
        revision: world.revision + 1,
        source: "system",
        ops: [{ op: "narrate.add", segment: updated }],
        note: `TTS ${result.provider}: ${chunks} chunks`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.bus.broadcast(runId, {
        type: "audio.error",
        segmentId,
        code: "TTS_FAILED",
        message: message.slice(0, 240),
      });
    }
  }
}
