import { describe, expect, it } from "vitest";
import type { TtsRequest } from "../src/domain/tts-port";
import { LocalOnlyTts } from "../src/infrastructure/tts/tts.adapters";
import { NarrationBus } from "../src/modules/realtime/narration-bus";
import { NarrationService } from "../src/modules/narration/narration.service";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import type { AudioEvent, NarrationSegment } from "@junxef/shared";

describe("TTS pipeline", () => {
  it("keeps narration local: no external TTS provider", async () => {
    const local = new LocalOnlyTts();
    const result = await local.synthesize({ text: "hola", segmentId: "s1" } as TtsRequest);
    expect(result.provider).toBe("browser-local");
    const chunks = [];
    for await (const chunk of result.chunks) chunks.push(chunk);
    expect(chunks).toHaveLength(0);
  });

  it("broadcasts audio lifecycle events and updates the world", async () => {
    const bus = new NarrationBus();
    const events: AudioEvent[] = [];
    bus.broadcast = (_runId: string, event: AudioEvent) => {
      events.push(event);
    };

    const cache = new InMemoryCache();
    const runtime = new WorldRuntime(cache);
    const world = await runtime.create("session-1", "usr-1");
    const segment: NarrationSegment = {
      id: "nar_1",
      text: "Mira el toque del balón",
      t: 0,
      status: "ready",
    };

    const service = new NarrationService(new LocalOnlyTts(), bus, runtime);
    await service.synthesize("run_1", world.id, segment);

    expect(events.map((event) => event.type)).toEqual(["audio.start", "audio.end"]);
    const updated = await runtime.get(world.id);
    expect(updated?.narration[0]?.status).toBe("done");
    expect(updated?.narration[0]?.durationMs).toBeGreaterThan(0);
  });
});
