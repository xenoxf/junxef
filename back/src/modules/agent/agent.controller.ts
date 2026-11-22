import { BadRequestException, Body, Controller, Get, Param, Post } from "@nestjs/common";
import { AgentService } from "./agent.service";

@Controller()
export class AgentController {
  constructor(private readonly service: AgentService) {}

  @Post("conversations")
  async create(@Body() body: { sessionId: string; title?: string }): Promise<unknown> {
    if (!body?.sessionId) throw new BadRequestException("sessionId is required");
    return this.service.create(body.sessionId, body.title);
  }

  @Get("conversations/:id")
  async get(@Param("id") id: string): Promise<unknown> {
    const conversation = await this.service.get(id);
    const world = await this.service.worldFor(id);
    return { conversation, world };
  }

  @Post("conversations/:id/messages")
  async message(
    @Param("id") id: string,
    @Body() body: { text: string; imageDataUrl?: string },
  ): Promise<unknown> {
    if (!body?.text) throw new BadRequestException("text is required");
    const result = await this.service.run(id, body.text, body.imageDataUrl);
    return {
      runId: result.runId,
      worldId: result.worldId,
      revision: result.revision,
      eventCount: result.events.length,
      world: result.world,
    };
  }

  @Get("runs/:runId/events")
  async events(@Param("runId") runId: string): Promise<unknown> {
    return this.service.events(runId);
  }

  @Post("runs/:runId/cancel")
  async cancel(@Param("runId") runId: string): Promise<unknown> {
    await this.service.cancel(runId);
    return { runId, cancelled: true };
  }
}
