import { Global, Module } from "@nestjs/common";
import { NarrationBus } from "./narration-bus";
import { NarrationGateway } from "./narration.gateway";
import { SseController } from "./sse.controller";

@Global()
@Module({
  providers: [NarrationBus, NarrationGateway],
  exports: [NarrationBus],
  controllers: [SseController],
})
export class RealtimeModule {}
