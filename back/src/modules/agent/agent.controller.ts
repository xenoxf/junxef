import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query, Req } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth/auth.guard";
import { AgentService } from "./agent.service";
import type { RunMetricsRecord } from "../health/metrics.service";

@Controller()
export class AgentController {
  constructor(private readonly service: AgentService) {}

  @Post("conversations")
  create(@Req() request: AuthenticatedRequest): Promise<unknown> {
    return this.service.create(request.authSessionId!, request.authOwnerId!);
  }

  @Get("conversations")
  list(
    @Req() request: AuthenticatedRequest,
    @Query("query") query?: string,
    @Query("archived") archived?: string,
  ): Promise<unknown> {
    return this.service.list(request.authOwnerId!, {
      ...(query ? { query } : {}),
      includeArchived: archived === "true",
    });
  }

  @Patch("conversations/:id")
  async update(
    @Param("id") id: string,
    @Body() body: { title?: string; archived?: boolean },
    @Req() request: AuthenticatedRequest,
  ): Promise<unknown> {
    await this.assertOwnership(id, request);
    if (typeof body?.title === "string" && body.title.trim()) {
      return this.service.rename(id, request.authOwnerId!, body.title.trim());
    }
    if (typeof body?.archived === "boolean") {
      return this.service.setArchived(id, request.authOwnerId!, body.archived);
    }
    throw new BadRequestException("title o archived son requeridos");
  }

  @Delete("conversations/:id")
  async remove(@Param("id") id: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    await this.assertOwnership(id, request);
    const removed = await this.service.remove(id, request.authOwnerId!);
    if (!removed) throw new ForbiddenException("No tienes acceso a esa conversación");
    return { id, removed: true };
  }

  @Get("conversations/:id")
  async get(@Param("id") id: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    await this.assertOwnership(id, request);
    const conversation = await this.service.get(id);
    const world = await this.service.worldFor(id);
    return { conversation, world };
  }

  @Post("conversations/:id/messages")
  @HttpCode(202)
  async message(
    @Param("id") id: string,
    @Body() body: { text: string; imageDataUrl?: string },
    @Req() request: AuthenticatedRequest,
  ): Promise<{ runId: string; streamToken: string; accepted: boolean }> {
    if (!body?.text) throw new BadRequestException("text is required");
    await this.assertOwnership(id, request);
    const { runId, streamToken } = await this.service.startRun(
      id,
      body.text,
      request.authOwnerId!,
      body.imageDataUrl,
    );
    return { runId, streamToken, accepted: true };
  }

  private async assertOwnership(id: string, request: AuthenticatedRequest): Promise<void> {
    const conversation = await this.service.get(id);
    if (conversation.userId !== request.authOwnerId) {
      throw new ForbiddenException("No tienes acceso a esa conversación");
    }
  }

  @Get("conversations/:id/metrics")
  async conversationMetrics(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<RunMetricsRecord | null> {
    await this.assertOwnership(id, request);
    return this.service.metricsFor(id);
  }

  @Get("runs/:runId/metrics")
  async runMetrics(
    @Param("runId") runId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<RunMetricsRecord | null> {
    const owner = await this.service.ownerOfRun(runId);
    if (!owner || owner !== request.authOwnerId) {
      throw new ForbiddenException("No tienes acceso a ese run");
    }
    return this.service.metricsForRun(runId);
  }

  @Get("runs/:runId/events")
  async events(@Param("runId") runId: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    const owner = await this.service.ownerOfRun(runId);
    if (!owner || owner !== request.authOwnerId) {
      throw new ForbiddenException("No tienes acceso a ese run");
    }
    return this.service.events(runId);
  }

  @Post("runs/:runId/cancel")
  async cancel(@Param("runId") runId: string, @Req() request: AuthenticatedRequest): Promise<unknown> {
    const cancelled = await this.service.cancel(runId, request.authOwnerId!);
    if (!cancelled) throw new ForbiddenException("No puedes cancelar ese run");
    return { runId, cancelled: true };
  }
}
