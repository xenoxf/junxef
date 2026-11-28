import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import configuration from "./config/configuration";
import { RateLimitGuard } from "./modules/security/rate-limit.guard";
import { AuthGuard } from "./modules/auth/auth.guard";
import { CsrfGuard } from "./modules/auth/csrf.guard";
import { AuthModule } from "./modules/auth/auth.module";
import { HealthModule } from "./modules/health/health.module";
import { WorldModule } from "./modules/world/world.module";
import { ComponentsModule } from "./modules/components/components.module";
import { ToolsModule } from "./modules/tools/tools.module";
import { AgentModule } from "./modules/agent/agent.module";
import { RealtimeModule } from "./modules/realtime/realtime.module";
import { EventsModule } from "./infrastructure/events/events.module";
import { PostgresModule } from "./infrastructure/postgres/postgres.module";
import { RedisModule } from "./infrastructure/redis/redis.module";
import { WebResearchModule } from "./infrastructure/web-research/web-research.module";

@Module({
  providers: [
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: [".env", "../.env"],
    }),
    PostgresModule,
    RedisModule,
    AuthModule,
    HealthModule,
    WorldModule,
    ComponentsModule,
    ToolsModule,
    AgentModule,
    RealtimeModule,
    EventsModule,
    WebResearchModule,
  ],
})
export class AppModule {}
