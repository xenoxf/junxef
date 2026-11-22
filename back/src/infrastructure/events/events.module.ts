import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { STREAM_PORT } from "../../domain/ports";
import { InMemoryEventStream } from "./memory-stream";
import { RedisEventStream } from "./redis-stream";

@Global()
@Module({
  providers: [
    {
      provide: STREAM_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string | null>("redisUrl");
        return url ? new RedisEventStream(url) : new InMemoryEventStream();
      },
    },
  ],
  exports: [STREAM_PORT],
})
export class EventsModule {}
