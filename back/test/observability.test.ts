import { describe, expect, it } from "vitest";
import type { ConfigService } from "@nestjs/config";
import type { LlmPort, LlmRequest, LlmResponse } from "../src/domain/llm-port";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryDatabase } from "../src/infrastructure/postgres/database.adapter";
import { InMemoryEventStream } from "../src/infrastructure/events/memory-stream";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import { ComponentRegistry } from "../src/modules/components/component-registry";
import { ToolRegistry } from "../src/modules/tools/tool-registry";
import { AgentRunner } from "../src/modules/agent/agent-runner";
import { AgentService } from "../src/modules/agent/agent.service";
import { HealthController } from "../src/modules/health/health.controller";
import {
  emptyMetricsSnapshot,
  LATENCY_WINDOW_SIZE,
  MetricsService,
  type RunMetricsRecord,
} from "../src/modules/health/metrics.service";

const configWith = (enabled: boolean, rate: number): ConfigService =>
  ({
    get: (key: string, fallback?: unknown) => {
      if (key === "metrics.enabled") return enabled;
      if (key === "metrics.costPerMillionTokens") return rate;
      return fallback;
    },
  }) as unknown as ConfigService;

const sampleRun = (overrides: Partial<Omit<RunMetricsRecord, "estimatedCost">> = {}) => ({
  runId: "run-1",
  conversationId: "conv-1",
  worldId: "world-1",
  at: "2026-01-01T00:00:00.000Z",
  durationMs: 10,
  steps: 2,
  toolCalls: 2,
  toolsUsed: ["world.describe", "step.done"],
  llmCalls: 1,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  failed: false,
  cancelled: false,
  stepLimitReached: false,
  ...overrides,
});

describe("MetricsService", () => {
  it("acumula runs, herramientas, tokens y coste estimado sin guardar prompts", () => {
    const metrics = new MetricsService(configWith(true, 2));
    metrics.recordRun(sampleRun({ runId: "run-1", promptTokens: 1_000_000, completionTokens: 500_000, durationMs: 10 }));
    metrics.recordRun(sampleRun({ runId: "run-2", promptTokens: 200_000, completionTokens: 100_000, durationMs: 20 }));
    metrics.recordRun(sampleRun({ runId: "run-3", conversationId: "conv-2", promptTokens: 0, completionTokens: 0, durationMs: 30, failed: true }));

    const snapshot = metrics.snapshot();
    expect(snapshot).toMatchObject({
      enabled: true,
      runs: 3,
      failedRuns: 1,
      toolCalls: 6,
      llmCalls: 3,
      promptTokens: 1_200_000,
      completionTokens: 600_000,
      totalTokens: 1_800_000,
      estimatedCost: 3.6,
      p95DurationMs: 30,
      lastRunAt: "2026-01-01T00:00:00.000Z",
    });
    expect(snapshot.window.retained).toBe(3);
    expect(metrics.metricsFor("conv-1")?.runId).toBe("run-2");
    expect(metrics.metricsFor("conv-2")?.estimatedCost).toBe(0);
    expect(metrics.metricsForRun("run-1")?.estimatedCost).toBe(3);
    // Only counters/IDs: no free-form content field can appear in the snapshot.
    expect(Object.keys(snapshot).sort()).toEqual([
      "completionTokens", "costPerMillionTokens", "enabled", "estimatedCost", "failedRuns",
      "lastRunAt", "llmCalls", "p95DurationMs", "promptTokens", "runs", "toolCalls",
      "totalTokens", "window",
    ]);
  });

  it("calcula P95 sobre una ventana deslizante acotada", () => {
    const metrics = new MetricsService(configWith(true, 0));
    for (let duration = 1; duration <= 100; duration++) {
      metrics.recordRun(sampleRun({ runId: `run-${duration}`, durationMs: duration }));
    }
    expect(metrics.snapshot().p95DurationMs).toBe(95);

    const capped = new MetricsService(configWith(true, 0));
    for (let duration = 1; duration <= LATENCY_WINDOW_SIZE + 10; duration++) {
      capped.recordRun(sampleRun({ runId: `cap-${duration}`, durationMs: duration }));
    }
    expect(capped.snapshot().window).toEqual({ retained: LATENCY_WINDOW_SIZE, limit: LATENCY_WINDOW_SIZE });
    // Last 500 samples are 11..510; the 475th of them is 485.
    expect(capped.snapshot().p95DurationMs).toBe(485);
  });

  it("respeta METRICS_ENABLED=false", () => {
    const metrics = new MetricsService(configWith(false, 10));
    expect(metrics.recordRun(sampleRun())).toBeNull();
    expect(metrics.snapshot()).toEqual(emptyMetricsSnapshot(false));
    expect(metrics.metricsFor("conv-1")).toBeNull();
    expect(new HealthController(new InMemoryDatabase(), new InMemoryCache(), metrics).metrics()).toEqual(
      emptyMetricsSnapshot(false),
    );
  });
});

describe("observabilidad del runner", () => {
  it("registra el resumen final en memoria sin ensuciar el stream de eventos", async () => {
    const secret = "SECRETO_DEL_PROMPT_NO_DEBE_GUARDARSE_98765";
    const metrics = new MetricsService(configWith(true, 100));
    class SpyLlm implements LlmPort {
      readonly kind = "mock" as const;
      async act(_request: LlmRequest): Promise<LlmResponse> {
        const args = { next: "done", summary: secret };
        return {
          text: `Texto del modelo con ${secret}`,
          toolCalls: [{ id: "call-1", name: "step.done", args }],
          rawAssistantMessage: {
            role: "assistant",
            content: secret,
            tool_calls: [{ id: "call-1", type: "function", function: { name: "step_done", arguments: JSON.stringify(args) } }],
          },
          usage: { promptTokens: 1234, completionTokens: 56 },
        };
      }
    }

    const cache = new InMemoryCache();
    const stream = new InMemoryEventStream();
    const runtime = new WorldRuntime(cache);
    const runner = new AgentRunner(
      new SpyLlm(),
      cache,
      stream,
      configWith(true, 0),
      runtime,
      new ToolRegistry(),
      new ComponentRegistry(),
      { synthesize: async () => undefined } as never,
      undefined,
      metrics,
    );
    const world = await runtime.create("session-secret", "usr-1");
    const result = await runner.run({
      sessionId: "session-secret",
      conversationId: "conv-secret",
      worldId: world.id,
      goal: `Explica ${secret}`,
    });

    const snapshot = metrics.snapshot();
    expect(snapshot.runs).toBe(1);
    expect(snapshot.llmCalls).toBe(1);
    expect(snapshot.toolCalls).toBe(1);
    expect(snapshot.promptTokens).toBe(1234);
    expect(snapshot.completionTokens).toBe(56);
    expect(snapshot.estimatedCost).toBe(0.129);

    const summary = metrics.metricsFor("conv-secret");
    expect(summary).not.toBeNull();
    expect(summary?.toolsUsed).toEqual(["step.done"]);
    expect(JSON.stringify(metrics.snapshot())).not.toContain(secret);
    expect(JSON.stringify(summary)).not.toContain(secret);
    expect(JSON.stringify(metrics.metricsForRun(result.runId))).not.toContain(secret);
    // The RealtimeEvent contract is untouched: content stays in normal events,
    // and no metrics event is appended to the SSE stream.
    expect(result.events.some((event) => event.type === "text" && event.delta.includes(secret))).toBe(true);
    expect(result.events.some((event) => String(event.type).includes("metrics"))).toBe(false);
    expect((await stream.read("conv-secret")).some((entry) => String(entry.event.type).includes("metrics"))).toBe(false);

    const service = new AgentService(cache, runtime, runner, {} as never, metrics);
    expect(service.metricsFor("conv-secret")?.estimatedCost).toBe(0.129);
    expect(service.metricsForRun(result.runId)?.runId).toBe(result.runId);
    expect(service.metricsFor("conv-inexistente")).toBeNull();

    const controller = new HealthController(new InMemoryDatabase(), cache, metrics);
    expect(controller.metrics()).toMatchObject({ runs: 1, failedRuns: 0, toolCalls: 1, llmCalls: 1 });
  });
});

describe("AgentService.list fallback (sin base de datos)", () => {
  it("aplica archived y query también sobre el caché", async () => {
    const cache = new InMemoryCache();
    const record = (id: string, title: string, lastGoal: string, archived: boolean, day: string) =>
      ({
        id,
        sessionId: "ses-1",
        userId: "usr-1",
        worldId: `world-${id}`,
        title,
        lastGoal,
        archived,
        createdAt: `2026-01-0${day}T00:00:00.000Z`,
        updatedAt: `2026-01-0${day}T00:00:00.000Z`,
      });
    const records = [
      record("conv-a", "Derivadas", "Explica derivadas", false, "3"),
      record("conv-b", "Archivada", "Explica derivadas", true, "4"),
      record("conv-c", "Sin título", "Integrales definidas", false, "2"),
    ];
    await cache.set("conversations:user:usr-1", JSON.stringify(records.map((item) => item.id)));
    for (const item of records) await cache.set(`conversation:${item.id}`, JSON.stringify(item));

    const service = new AgentService(cache, {} as never, {} as never, { enabled: false } as never);
    const ids = async (options: Parameters<AgentService["list"]>[1]) =>
      (await service.list("usr-1", options)).map((conversation) => conversation.id);

    expect(await ids(undefined)).toEqual(["conv-a", "conv-c"]);
    expect(await ids({ includeArchived: true })).toEqual(["conv-b", "conv-a", "conv-c"]);
    expect(await ids({ query: "DERIVADAS" })).toEqual(["conv-a"]);
    expect(await ids({ query: "derivadas", includeArchived: true })).toEqual(["conv-b", "conv-a"]);
    expect(await ids({ query: "integrales" })).toEqual(["conv-c"]);
    expect(await ids({ query: "no-existe" })).toEqual([]);
  });
});
