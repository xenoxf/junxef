import { ConflictException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import type { RealtimeEvent } from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { WorldRuntime } from "../world/world-runtime";
import { AgentRunner, type RunResult } from "./agent-runner";
import { ConversationStore, type ConversationRecord } from "../../infrastructure/postgres/conversation-store.js";
import type { MetricsService, RunMetricsRecord } from "../health/metrics.service";

export type Conversation = ConversationRecord;

@Injectable()
export class AgentService {
  /** Local controllers let cancel() interrupt an LLM call that is in flight. */
  private readonly controllers = new Map<string, AbortController>();
  /** At most one active run per conversation, keyed by conversation id. */
  private readonly activeRuns = new Map<string, string>();

  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    private readonly runtime: WorldRuntime,
    private readonly runner: AgentRunner,
    private readonly store: ConversationStore,
    @Optional() private readonly metrics?: MetricsService,
  ) {}

  async create(sessionId: string, userId: string, title?: string): Promise<Conversation> {
    const world = await this.runtime.create(sessionId, userId, title);
    const now = new Date().toISOString();
    const conversation: Conversation = {
      id: `conv_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      sessionId,
      userId,
      worldId: world.id,
      title: title ?? "",
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    await this.save(conversation);
    await this.store.upsert(conversation);
    await this.addToIndex(`conversations:user:${userId}`, conversation.id);
    return conversation;
  }

  async list(
    userId: string,
    options: { query?: string; includeArchived?: boolean } = {},
  ): Promise<Conversation[]> {
    if (this.store.enabled) {
      const stored = await this.store.list(userId, options);
      if (stored.length > 0) return stored;
    }
    const raw = await this.cache.get(`conversations:user:${userId}`);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    const conversations = await Promise.all(ids.map((id) => this.cache.get(`conversation:${id}`)));
    const query = options.query?.trim().toLowerCase();
    return conversations
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => {
        try {
          return [JSON.parse(value) as Conversation];
        } catch {
          return [];
        }
      })
      // Mirror ConversationStore.list filters for the Redis/memory fallback.
      .filter((conversation) => options.includeArchived || conversation.archived !== true)
      .filter((conversation) =>
        !query ||
        [conversation.title, conversation.lastGoal].some(
          (field) => typeof field === "string" && field.toLowerCase().includes(query),
        ),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async addToIndex(key: string, id: string): Promise<void> {
    const raw = await this.cache.get(key);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    if (!ids.includes(id)) ids.push(id);
    await this.cache.set(key, JSON.stringify(ids), 86400);
  }

  async get(id: string): Promise<Conversation> {
    const stored = await this.store.get(id);
    if (stored) return stored;
    const raw = await this.cache.get(`conversation:${id}`);
    if (!raw) throw new NotFoundException(`Conversation ${id} not found`);
    return JSON.parse(raw) as Conversation;
  }

  async worldFor(conversationId: string) {
    const conversation = await this.get(conversationId);
    return this.runtime.get(conversation.worldId);
  }

  /** Fire-and-forget entry point used by the SSE endpoint. */
  async startRun(
    conversationId: string,
    goal: string,
    userId: string,
    imageDataUrl?: string,
  ): Promise<{ runId: string; streamToken: string }> {
    const active = this.activeRuns.get(conversationId);
    if (active) {
      throw new ConflictException(
        `Ya hay un run en curso para la conversación ${conversationId} (${active}). Cancélalo o espera a que termine.`,
      );
    }
    const runId = `run_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const streamToken = randomBytes(24).toString("hex");
    const controller = new AbortController();
    // Claim the slot synchronously: two requests arriving in the same tick
    // must not both see the conversation as free.
    this.activeRuns.set(conversationId, runId);
    this.controllers.set(runId, controller);
    try {
      await this.cache.set(`run-owner:${runId}`, userId, 3600);
      await this.cache.set(
        `stream-token:${streamToken}`,
        JSON.stringify({ runId, userId, conversationId, expiresAt: Date.now() + 600_000 }),
        600,
      );
    } catch (cause) {
      this.releaseRun(conversationId, runId);
      throw cause;
    }
    void this.run(conversationId, goal, imageDataUrl, runId, controller.signal)
      .catch((cause) => {
        // Runs are fire-and-forget: log the failure instead of swallowing it.
        console.error("[junxef] run fallido", runId, cause);
      })
      .finally(() => this.releaseRun(conversationId, runId));
    return { runId, streamToken };
  }

  private releaseRun(conversationId: string, runId: string): void {
    if (this.activeRuns.get(conversationId) === runId) this.activeRuns.delete(conversationId);
    this.controllers.delete(runId);
  }

  async validateStreamToken(token: string): Promise<{ runId: string; userId: string } | null> {
    const raw = await this.cache.get(`stream-token:${token}`);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as { runId: string; userId: string; expiresAt: number };
      if (data.expiresAt <= Date.now()) return null;
      return { runId: data.runId, userId: data.userId };
    } catch {
      return null;
    }
  }

  async run(
    conversationId: string,
    goal: string,
    imageDataUrl?: string,
    runId?: string,
    signal?: AbortSignal,
  ): Promise<RunResult> {
    const conversation = await this.get(conversationId);
    const history = await this.loadHistory(conversationId);
    const result = await this.runner.run({
      sessionId: conversation.sessionId,
      conversationId,
      worldId: conversation.worldId,
      goal,
      imageDataUrl,
      runId,
      signal,
      history,
    });
    const updated: Conversation = {
      ...conversation,
      title: conversation.title || goal.slice(0, 60),
      lastGoal: goal,
      worldId: result.worldId,
      updatedAt: new Date().toISOString(),
    };
    await this.save(updated);
    await this.appendHistory(conversationId, [
      { role: "user", content: goal },
      {
        role: "assistant",
        content:
          result.summary ??
          `Escena actualizada para «${goal}». Revisa la lección y pide ajustes si hace falta.`,
      },
    ]);
    return result;
  }

  private async loadHistory(
    conversationId: string,
  ): Promise<Array<{ role: "user" | "assistant"; content: string }>> {
    const stored = await this.store.loadHistory(conversationId);
    if (stored.length > 0) return stored.slice(-8);
    const raw = await this.cache.get(`history:${conversationId}`);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as Array<{ role: "user" | "assistant"; content: string }>;
      return Array.isArray(parsed) ? parsed.slice(-8) : [];
    } catch {
      return [];
    }
  }

  private async appendHistory(
    conversationId: string,
    messages: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<void> {
    const previous = await this.loadHistory(conversationId);
    const next = [...previous, ...messages].slice(-24);
    await this.cache.set(`history:${conversationId}`, JSON.stringify(next), 30 * 24 * 60 * 60);
    await this.store.replaceHistory(conversationId, next);
  }

  async rename(id: string, userId: string, title: string): Promise<Conversation> {
    const conversation = await this.get(id);
    if (conversation.userId !== userId) throw new NotFoundException(`Conversation ${id} not found`);
    const updated: Conversation = { ...conversation, title: title.slice(0, 160), updatedAt: new Date().toISOString() };
    await this.save(updated);
    await this.store.setTitle(id, userId, updated.title);
    return updated;
  }

  async setArchived(id: string, userId: string, archived: boolean): Promise<Conversation> {
    const conversation = await this.get(id);
    if (conversation.userId !== userId) throw new NotFoundException(`Conversation ${id} not found`);
    const updated: Conversation = { ...conversation, archived, updatedAt: new Date().toISOString() };
    await this.save(updated);
    await this.store.setArchived(id, userId, archived);
    return updated;
  }

  async remove(id: string, userId: string): Promise<boolean> {
    const conversation = await this.get(id);
    if (conversation.userId !== userId) return false;
    await this.cache.del(`conversation:${id}`);
    await this.cache.del(`history:${id}`);
    await this.store.remove(id, userId);
    return true;
  }

  async ownerOfRun(runId: string): Promise<string | null> {
    return this.cache.get(`run-owner:${runId}`);
  }

  async events(runId: string): Promise<RealtimeEvent[]> {
    const raw = await this.cache.get(`run-events:${runId}`);
    return raw ? (JSON.parse(raw) as RealtimeEvent[]) : [];
  }

  /**
   * Last cost/latency summary recorded by the runner for a conversation.
   * Returns null when metrics are disabled or no run has finished yet.
   * Ready to be exposed by a future GET /runs/:runId/metrics controller.
   */
  metricsFor(conversationId: string): RunMetricsRecord | null {
    return this.metrics?.metricsFor(conversationId) ?? null;
  }

  metricsForRun(runId: string): RunMetricsRecord | null {
    return this.metrics?.metricsForRun(runId) ?? null;
  }

  async cancel(runId: string, userId: string): Promise<boolean> {
    const owner = await this.cache.get(`run-owner:${runId}`);
    if (owner !== userId) return false;
    // Interrupt the in-flight fetch/generation now; the cache flag remains as
    // a fallback for other processes and for the runner's step boundary.
    this.controllers.get(runId)?.abort();
    await this.cache.set(`run-cancel:${runId}`, "1", 3600);
    return true;
  }

  private async save(conversation: Conversation): Promise<void> {
    await this.cache.set(`conversation:${conversation.id}`, JSON.stringify(conversation), 30 * 24 * 60 * 60);
    await this.store.upsert(conversation);
  }
}
