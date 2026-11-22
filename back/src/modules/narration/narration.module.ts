import { Module } from "@nestjs/common";
import { TtsModule } from "../../infrastructure/tts/tts.module";
import { WorldModule } from "../world/world.module";
import { NarrationService } from "./narration.service";

@Module({
  imports: [TtsModule, WorldModule],
  providers: [NarrationService],
  exports: [NarrationService],
})
export class NarrationModule {}
