import { describe, expect, it } from "vitest";
import { toTranscript } from "../src/services/transcriptService";
import type { RealtimeEvent } from "@junxef/shared";

const narration = (id: string, text: string, t: number): RealtimeEvent => ({
  type: "narration",
  runId: "run-1",
  segment: { id, t, text, durationMs: 1000, status: "pending" },
});

describe("toTranscript", () => {
  it("keeps narration and text beats and drops everything else", () => {
    const events: RealtimeEvent[] = [
      { type: "run.started", runId: "run-1", conversationId: "c1", worldId: "w1", createdAt: "2026-01-01T00:00:00.000Z" },
      narration("s1", "Vamos a ver la escena", 0),
      { type: "text", runId: "run-1", delta: "Ahora el detalle" },
      { type: "done", runId: "run-1", revision: 2 },
    ];

    expect(toTranscript(events).map((entry) => entry.text)).toEqual([
      "Vamos a ver la escena",
      "Ahora el detalle",
    ]);
  });

  it("shows only the last beats", () => {
    const events = Array.from({ length: 9 }, (_, index) => narration(`s${index}`, `texto ${index}`, index * 1000));
    expect(toTranscript(events, 3).map((entry) => entry.text)).toEqual(["texto 6", "texto 7", "texto 8"]);
  });
});
