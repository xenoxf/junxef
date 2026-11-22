import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { RealtimeEvent } from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { WorldRuntime } from "../world/world-runtime";
import { AgentRunner, type RunResult } from "./agent-runner";

export interface Conversation {
  id: string;
  sessionId: string;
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

  async create(sessionId: string, title?: string): Promise<Conversation> {
    const world = await this.runtime.create(sessionId, title);
    const conversation: Conversation = {
      id: `conv_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      sessionId,
      worldId: world.id,
      createdAt: new Date().toISOString(),
    };
    await this.save(conversation);
    return conversation;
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

  async run(conversationId: string, goal: string, imageDataUrl?: string): Promise<RunResult> {
    const conversation = await this.get(conversationId);
    const result = await this.runner.run({
      sessionId: conversation.sessionId,
      worldId: conversation.worldId,
      goal,
      imageDataUrl,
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
