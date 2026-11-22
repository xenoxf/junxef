import { Global, Module } from "@nestjs/common";
import { TTS_PORT } from "../../domain/tts-port";
import { LocalOnlyTts } from "./tts.adapters";

@Global()
@Module({
  providers: [{ provide: TTS_PORT, useClass: LocalOnlyTts }],
  exports: [TTS_PORT],
})
export class TtsModule {}
