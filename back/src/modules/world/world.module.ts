import { Module } from "@nestjs/common";
import { PostgresModule } from "../../infrastructure/postgres/postgres.module";
import { WorldController } from "./world.controller";
import { WorldRuntime } from "./world-runtime";
import { SnapshotCoordinator } from "./snapshot-coordinator";

@Module({
  imports: [PostgresModule],
  controllers: [WorldController],
  providers: [WorldRuntime, SnapshotCoordinator],
  exports: [WorldRuntime, SnapshotCoordinator],
})
export class WorldModule {}
