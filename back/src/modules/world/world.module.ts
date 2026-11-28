import { Module } from "@nestjs/common";
import { WorldController } from "./world.controller";
import { WorldRuntime } from "./world-runtime";
import { SnapshotCoordinator } from "./snapshot-coordinator";

@Module({
  controllers: [WorldController],
  providers: [WorldRuntime, SnapshotCoordinator],
  exports: [WorldRuntime, SnapshotCoordinator],
})
export class WorldModule {}
