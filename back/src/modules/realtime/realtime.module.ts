import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { NarrationBus } from "./narration-bus";
import { NarrationGateway } from "./narration.gateway";
import { SseController } from "./sse.controller";

@Module({
  imports: [AgentModule],
  providers: [NarrationBus, NarrationGateway],
  exports: [NarrationBus],
  controllers: [SseController],
})
export class RealtimeModule {}
