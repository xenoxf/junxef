import { Module } from "@nestjs/common";
import { WorldController } from "./world.controller";
import { WorldRuntime } from "./world-runtime";

@Module({
  controllers: [WorldController],
  providers: [WorldRuntime],
  exports: [WorldRuntime],
})
export class WorldModule {}
