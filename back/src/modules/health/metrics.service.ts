import { Injectable, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/** Number of run durations kept for the rolling latency percentiles. */
export const LATENCY_WINDOW_SIZE = 500;
const TOKENS_PER_UNIT = 1_000_000;
const COST_PRECISION = 6;

/**
 * Everything the runner is allowed to hand over: identifiers, counters and
 * token usage. No prompts, goals, tool arguments or model output text.
 */
export interface RunMetricsRecord {
  runId: string;
  conversationId: string;
  worldId: string;
  at: string;
  durationMs: number;
  steps: number;
  toolCalls: number;
  toolsUsed: string[];
  llmCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  failed: boolean;
  cancelled: boolean;
  stepLimitReached: boolean;
}

export interface MetricsSnapshot {
  enabled: boolean;
  runs: number;
  failedRuns: number;
  toolCalls: number;
  llmCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  costPerMillionTokens: number;
  p95DurationMs: number;
  window: { retained: number; limit: number };
  lastRunAt: string | null;
}

export const emptyMetricsSnapshot = (enabled = false): MetricsSnapshot => ({
  enabled,
  runs: 0,
  failedRuns: 0,
  toolCalls: 0,
  llmCalls: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  estimatedCost: 0,
  costPerMillionTokens: 0,
  p95DurationMs: 0,
  window: { retained: 0, limit: LATENCY_WINDOW_SIZE },
  lastRunAt: null,
});

const roundCost = (value: number): number => Number(value.toFixed(COST_PRECISION));

/**
 * Process-local, in-memory metrics. Deliberately content-free: only IDs,
 * counters, latencies and an estimated cost derived from token usage.
 * This is a best-effort observability layer; restarts reset the counters.
 *
 * `snapshot()` alimenta GET /health/metrics, que es público por diseño: no
 * incluye prompts, goals, tool arguments, texto del modelo ni identificadores
 * de sesión/usuario. Si en el futuro se añade cualquier dato por run, debe
 * moverse a un endpoint autenticado (como /conversations/:id/metrics).
 */
@Injectable()
export class MetricsService {
  private readonly enabled: boolean;
  private readonly costPerMillionTokens: number;
  private readonly durations: number[] = [];
  private readonly lastByConversation = new Map<string, RunMetricsRecord>();
  private readonly lastByRun = new Map<string, RunMetricsRecord>();

  private runs = 0;
  private failedRuns = 0;
  private toolCalls = 0;
  private llmCalls = 0;
  private promptTokens = 0;
  private completionTokens = 0;
  private estimatedCost = 0;
  private lastRunAt: string | null = null;

  constructor(@Optional() config?: ConfigService) {
    this.enabled = config?.get<boolean>("metrics.enabled") ?? true;
    const configuredRate = config?.get<number>("metrics.costPerMillionTokens") ?? 0;
    this.costPerMillionTokens =
      Number.isFinite(configuredRate) && configuredRate > 0 ? configuredRate : 0;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Apply a token price (credits per million tokens) to a usage sample. */
  estimateCost(promptTokens: number, completionTokens: number): number {
    if (!this.enabled || this.costPerMillionTokens <= 0) return 0;
    return roundCost(((promptTokens + completionTokens) / TOKENS_PER_UNIT) * this.costPerMillionTokens);
  }

  /**
   * Final per-run metrics event, kept only in this service's memory.
   * Never published to the SSE stream and never persisted with prompt text.
   */
  recordRun(record: Omit<RunMetricsRecord, "estimatedCost">): RunMetricsRecord | null {
    if (!this.enabled) return null;

    const stored: RunMetricsRecord = {
      ...record,
      toolsUsed: [...new Set(record.toolsUsed)],
      estimatedCost: this.estimateCost(record.promptTokens, record.completionTokens),
    };

    this.runs++;
    if (record.failed) this.failedRuns++;
    this.toolCalls += record.toolCalls;
    this.llmCalls += record.llmCalls;
    this.promptTokens += record.promptTokens;
    this.completionTokens += record.completionTokens;
    this.estimatedCost = roundCost(this.estimatedCost + stored.estimatedCost);

    this.durations.push(record.durationMs);
    if (this.durations.length > LATENCY_WINDOW_SIZE) this.durations.shift();

    this.lastByConversation.set(record.conversationId, stored);
    this.lastByRun.set(record.runId, stored);
    this.lastRunAt = record.at;
    return stored;
  }

  /** Last cost/latency summary for a conversation (no prompt content). */
  metricsFor(conversationId: string): RunMetricsRecord | null {
    return this.lastByConversation.get(conversationId) ?? null;
  }

  /** Ready for a future GET /runs/:runId/metrics endpoint. */
  metricsForRun(runId: string): RunMetricsRecord | null {
    return this.lastByRun.get(runId) ?? null;
  }

  /** Aggregated numbers for GET /health/metrics. */
  snapshot(): MetricsSnapshot {
    if (!this.enabled) return emptyMetricsSnapshot(false);
    return {
      enabled: true,
      runs: this.runs,
      failedRuns: this.failedRuns,
      toolCalls: this.toolCalls,
      llmCalls: this.llmCalls,
      promptTokens: this.promptTokens,
      completionTokens: this.completionTokens,
      totalTokens: this.promptTokens + this.completionTokens,
      estimatedCost: this.estimatedCost,
      costPerMillionTokens: this.costPerMillionTokens,
      p95DurationMs: this.p95DurationMs(),
      window: { retained: this.durations.length, limit: LATENCY_WINDOW_SIZE },
      lastRunAt: this.lastRunAt,
    };
  }

  private p95DurationMs(): number {
    if (this.durations.length === 0) return 0;
    const sorted = [...this.durations].sort((a, b) => a - b);
    const rank = Math.max(1, Math.ceil(0.95 * sorted.length));
    return sorted[rank - 1] ?? 0;
  }
}
