import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DATABASE_PORT, WORLD_STORE_PORT } from "../../domain/ports";
import { InMemoryDatabase, PostgresDatabase } from "./database.adapter";
import { ConversationStore } from "./conversation-store";
import { PostgresWorldStore } from "./world-store";

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string | null>("databaseUrl");
        return url ? new PostgresDatabase(url) : new InMemoryDatabase();
      },
    },
    ConversationStore,
    PostgresWorldStore,
    {
      provide: WORLD_STORE_PORT,
      useExisting: PostgresWorldStore,
    },
  ],
  exports: [DATABASE_PORT, WORLD_STORE_PORT, ConversationStore],
})
export class PostgresModule {}
