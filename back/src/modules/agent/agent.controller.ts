import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth/auth.guard";
import { AgentService } from "./agent.service";

@Controller()
export class AgentController {
  constructor(private readonly service: AgentService) {}

  @Post("conversations")
  create(@Req() request: AuthenticatedRequest): Promise<unknown> {
    return this.service.create(request.authSessionId!, request.authOwnerId!);
  }

  @Get("conversations")
  list(@Req() request: AuthenticatedRequest): Promise<unknown> {
    return this.service.list(request.authOwnerId!);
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
