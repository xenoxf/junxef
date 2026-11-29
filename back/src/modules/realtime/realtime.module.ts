import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { NarrationBus } from "./narration-bus";
import { NarrationGateway } from "./narration.gateway";
import { SseController } from "./sse.controller";

@Global()
@Module({
  imports: [AuthModule],
  providers: [NarrationBus, NarrationGateway],
  exports: [NarrationBus],
  controllers: [SseController],
})
export class RealtimeModule {}
