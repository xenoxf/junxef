import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DATABASE_PORT } from "../../domain/ports";
import { InMemoryDatabase, PostgresDatabase } from "./database.adapter";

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
  ],
  exports: [DATABASE_PORT],
})
export class PostgresModule {}
