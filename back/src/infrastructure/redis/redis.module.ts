import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CACHE_PORT } from "../../domain/ports";
import { InMemoryCache, RedisCache } from "./cache.adapter";

@Global()
@Module({
  providers: [
    {
      provide: CACHE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string | null>("redisUrl");
        return url ? new RedisCache(url) : new InMemoryCache();
      },
    },
  ],
  exports: [CACHE_PORT],
})
export class RedisModule {}
