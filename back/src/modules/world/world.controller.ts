import { BadRequestException, Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { WorldDeltaSchema, type WorldDelta } from "@junxef/shared";
import { WorldRuntime } from "./world-runtime";

@Controller("worlds")
export class WorldController {
  constructor(private readonly runtime: WorldRuntime) {}

  @Post()
  async create(
    @Body() body: { sessionId: string; title?: string },
  ): Promise<unknown> {
    if (!body?.sessionId) throw new BadRequestException("sessionId is required");
    return this.runtime.create(body.sessionId, body.title);
  }

  @Get(":id")
  async get(@Param("id") id: string): Promise<unknown> {
    return this.runtime.require(id);
  }

  @Post(":id/deltas")
  async apply(@Param("id") id: string, @Body() body: unknown): Promise<unknown> {
    const parsed = WorldDeltaSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join("; "));
    }
    const delta: WorldDelta = { ...parsed.data, worldId: id };
    return this.runtime.apply(delta);
  }

  @Post(":id/snapshot")
  async snapshot(@Param("id") id: string, @Body() body: unknown): Promise<unknown> {
    try {
      return await this.runtime.saveSnapshot(id, body);
    } catch {
      throw new BadRequestException("Invalid snapshot");
    }
  }

  @Get(":id/snapshot")
  async getSnapshot(@Param("id") id: string): Promise<unknown> {
    return (await this.runtime.getSnapshot(id)) ?? { error: "SNAPSHOT_NOT_FOUND" };
  }

  @Get(":id/events")
  async events(@Param("id") id: string, @Query("after") after?: string): Promise<unknown> {
    const value = Number(after ?? 0);
    return this.runtime.events(id, Number.isFinite(value) ? Math.max(0, value) : 0);
  }

  @Post(":id/rewind")
  async rewind(@Param("id") id: string, @Body() body: { revision: number }): Promise<unknown> {
    if (!Number.isInteger(body?.revision)) throw new BadRequestException("revision must be an integer");
    return this.runtime.rewind(id, body.revision);
  }

  @Post(":id/branch")
  async branch(@Param("id") id: string, @Body() body: { name: string }): Promise<unknown> {
    if (!body?.name) throw new BadRequestException("name is required");
    return this.runtime.branch(id, body.name);
  }
}
