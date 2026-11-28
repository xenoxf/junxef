import { Global, Module } from "@nestjs/common";
import { TTS_PORT } from "../../domain/tts-port";
import { LocalOnlyTts } from "./tts.adapters";
import { PiperTtsAdapter } from "./piper.adapter";

@Global()
@Module({
  providers: [
    {
      provide: TTS_PORT,
      useFactory: () => {
        const piper = new PiperTtsAdapter();
        return piper.configured ? piper : new LocalOnlyTts();
      },
    },
  ],
  exports: [TTS_PORT],
})
export class TtsModule {}
