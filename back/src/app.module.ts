import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { RateLimitGuard } from "./modules/security/rate-limit.guard";
import { ConfigModule } from "@nestjs/config";
import configuration from "./config/configuration";
import { HealthModule } from "./modules/health/health.module";
import { SessionModule } from "./modules/session/session.module";
import { WorldModule } from "./modules/world/world.module";
import { ComponentsModule } from "./modules/components/components.module";
import { ToolsModule } from "./modules/tools/tools.module";
import { AgentModule } from "./modules/agent/agent.module";
import { RealtimeModule } from "./modules/realtime/realtime.module";
import { EventsModule } from "./infrastructure/events/events.module";
import { PostgresModule } from "./infrastructure/postgres/postgres.module";
import { RedisModule } from "./infrastructure/redis/redis.module";

@Module({
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: [".env", "../.env"],
    }),
    PostgresModule,
    RedisModule,
    HealthModule,
    SessionModule,
    WorldModule,
    ComponentsModule,
    ToolsModule,
    AgentModule,
    RealtimeModule,
    EventsModule,
  ],
})
export class AppModule {}
