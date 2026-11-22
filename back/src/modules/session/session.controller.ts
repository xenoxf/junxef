import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { SessionService } from "./session.service";

@Controller("sessions")
export class SessionController {
  constructor(private readonly sessions: SessionService) {}

  @Post()
  async create(@Body() body: { ttlSeconds?: number } = {}): Promise<unknown> {
    const ttl = body?.ttlSeconds;
    const ttlSeconds =
      typeof ttl === "number" && ttl > 0 && ttl <= 7 * 24 * 60 * 60
        ? Math.floor(ttl)
        : undefined;
    return this.sessions.create(ttlSeconds);
  }

  @Get(":id")
  async find(@Param("id") id: string): Promise<unknown> {
    return (await this.sessions.find(id)) ?? { error: "SESSION_NOT_FOUND" };
  }
}
