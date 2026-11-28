import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { WorldDeltaSchema, type WorldDelta } from "@junxef/shared";
import type { AuthenticatedRequest } from "../auth/auth.guard";
import { WorldRuntime } from "./world-runtime";
import { SnapshotCoordinator } from "./snapshot-coordinator";

@Controller("worlds")
export class WorldController {
  constructor(
    private readonly runtime: WorldRuntime,
    private readonly snapshots: SnapshotCoordinator,
  ) {}

  @Post()
  async create(@Req() request: AuthenticatedRequest): Promise<unknown> {
    return this.runtime.create(request.authSessionId!, request.authOwnerId!);
  }

  @Get(":id")
  async get(@Param("id") id: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    await this.assertOwner(id, request);
    return this.runtime.require(id);
  }

  @Post(":id/deltas")
  async apply(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<unknown> {
    await this.assertOwner(id, request);
    const parsed = WorldDeltaSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join("; "));
    }
    const delta: WorldDelta = { ...parsed.data, worldId: id };
    return this.runtime.apply(delta);
  }

  @Post(":id/snapshot")
  async snapshot(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<unknown> {
    await this.assertOwner(id, request);
    try {
      const payload = (body ?? {}) as Record<string, unknown>;
      const runId = typeof payload.runId === "string" ? payload.runId : undefined;
      const snapshotInput = { ...payload };
      delete snapshotInput.runId;
      const snapshot = await this.runtime.saveSnapshot(id, snapshotInput);
      if (runId) this.snapshots.resolve(runId, snapshot);
      return snapshot;
    } catch {
      throw new BadRequestException("Invalid snapshot");
    }
  }

  @Get(":id/snapshot")
  async getSnapshot(@Param("id") id: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    await this.assertOwner(id, request);
    const snapshot = await this.runtime.getSnapshot(id);
    if (!snapshot) throw new NotFoundException("SNAPSHOT_NOT_FOUND");
    return snapshot;
  }

  @Get(":id/events")
  async events(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
    @Query("after") after?: string,
  ): Promise<unknown> {
    await this.assertOwner(id, request);
    const value = Number(after ?? 0);
    return this.runtime.events(id, Number.isFinite(value) ? Math.max(0, value) : 0);
  }

  @Post(":id/rewind")
  async rewind(
    @Param("id") id: string,
    @Body() body: { revision: number },
    @Req() request: AuthenticatedRequest,
  ): Promise<unknown> {
    await this.assertOwner(id, request);
    if (!Number.isInteger(body?.revision)) throw new BadRequestException("revision must be an integer");
    return this.runtime.rewind(id, body.revision);
  }

  @Post(":id/branch")
  async branch(
    @Param("id") id: string,
    @Body() body: { name: string },
    @Req() request: AuthenticatedRequest,
  ): Promise<unknown> {
    await this.assertOwner(id, request);
    if (!body?.name) throw new BadRequestException("name is required");
    return this.runtime.branch(id, body.name);
  }

  private async assertOwner(id: string, request: AuthenticatedRequest): Promise<void> {
    const owner = await this.runtime.ownerOf(id);
    if (owner !== request.authOwnerId) {
      throw new ForbiddenException("No tienes acceso a ese mundo");
    }
  }
}
