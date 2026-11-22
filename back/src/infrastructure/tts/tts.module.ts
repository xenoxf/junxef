import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TTS_PORT } from "../../domain/tts-port";
import {
  CartesiaTts,
  ElevenLabsTts,
  FallbackTts,
  LocalOnlyTts,
} from "./tts.adapters";

@Global()
@Module({
  providers: [
    {
      provide: TTS_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const elevenKey = config.get<string | null>("narration.elevenLabsKey");
        const cartesiaKey = config.get<string | null>("narration.cartesiaKey");
        const elevenVoice = config.get<string>("narration.elevenLabsVoiceId") ?? "";
        const cartesiaVoice = config.get<string>("narration.cartesiaVoiceId") ?? "";
        const eleven = elevenKey ? new ElevenLabsTts(elevenKey, elevenVoice) : null;
        const cartesia = cartesiaKey ? new CartesiaTts(cartesiaKey, cartesiaVoice) : null;
        if (eleven && cartesia) return new FallbackTts(eleven, cartesia);
        return eleven ?? cartesia ?? new LocalOnlyTts();
      },
    },
  ],
  exports: [TTS_PORT],
})
export class TtsModule {}
