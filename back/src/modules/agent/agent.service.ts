import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { RealtimeEvent } from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { WorldRuntime } from "../world/world-runtime";
import { AgentRunner, type RunResult } from "./agent-runner";

export interface Conversation {
  id: string;
  sessionId: string;
  userId: string;
  worldId: string;
  createdAt: string;
  lastGoal?: string;
}

@Injectable()
export class AgentService {
  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    private readonly runtime: WorldRuntime,
    private readonly runner: AgentRunner,
  ) {}

  async create(sessionId: string, userId: string, title?: string): Promise<Conversation> {
    const world = await this.runtime.create(sessionId, title);
    const conversation: Conversation = {
      id: `conv_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      sessionId,
      userId,
      worldId: world.id,
      createdAt: new Date().toISOString(),
    };
    await this.save(conversation);
    await this.addToIndex(`conversations:user:${userId}`, conversation.id);
    return conversation;
  }

  async list(userId: string): Promise<Conversation[]> {
    const raw = await this.cache.get(`conversations:user:${userId}`);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    const conversations = await Promise.all(ids.map((id) => this.cache.get(`conversation:${id}`)));
    return conversations
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => {
        try {
          return [JSON.parse(value) as Conversation];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async addToIndex(key: string, id: string): Promise<void> {
    const raw = await this.cache.get(key);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    if (!ids.includes(id)) ids.push(id);
    await this.cache.set(key, JSON.stringify(ids), 86400);
  }

  async get(id: string): Promise<Conversation> {
    const raw = await this.cache.get(`conversation:${id}`);
    if (!raw) throw new NotFoundException(`Conversation ${id} not found`);
    return JSON.parse(raw) as Conversation;
  }

  async worldFor(conversationId: string) {
    const conversation = await this.get(conversationId);
    return this.runtime.get(conversation.worldId);
  }

  /** Fire-and-forget entry point used by the SSE endpoint. */
  startRun(conversationId: string, goal: string, imageDataUrl?: string): string {
    const runId = `run_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    void this.run(conversationId, goal, imageDataUrl, runId).catch(() => undefined);
    return runId;
  }

  async run(
    conversationId: string,
    goal: string,
    imageDataUrl?: string,
    runId?: string,
  ): Promise<RunResult> {
    const conversation = await this.get(conversationId);
    const result = await this.runner.run({
      sessionId: conversation.sessionId,
      conversationId,
      worldId: conversation.worldId,
      goal,
      imageDataUrl,
      runId,
    });
    await this.save({ ...conversation, lastGoal: goal });
    return result;
  }

  async events(runId: string): Promise<RealtimeEvent[]> {
    const raw = await this.cache.get(`run-events:${runId}`);
    return raw ? (JSON.parse(raw) as RealtimeEvent[]) : [];
  }

  async cancel(runId: string): Promise<void> {
    await this.cache.set(`run-cancel:${runId}`, "1", 3600);
  }

  private async save(conversation: Conversation): Promise<void> {
    await this.cache.set(`conversation:${conversation.id}`, JSON.stringify(conversation), 86400);
  }
}
