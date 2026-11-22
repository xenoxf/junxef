import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LLM_PORT } from "../../domain/llm-port";
import { MockLlmAdapter } from "./mock.adapter";
import { OpenRouterAdapter } from "./openrouter.adapter";

@Global()
@Module({
  providers: [
    {
      provide: LLM_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get<string | null>("openRouter.apiKey")
          ? new OpenRouterAdapter(config)
          : new MockLlmAdapter(),
    },
  ],
  exports: [LLM_PORT],
})
export class LlmModule {}
