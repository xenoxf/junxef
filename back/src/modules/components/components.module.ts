import { Module } from "@nestjs/common";
import { ComponentRegistry } from "./component-registry";
import { ComponentsController } from "./components.controller";

@Module({
  controllers: [ComponentsController],
  providers: [ComponentRegistry],
  exports: [ComponentRegistry],
})
export class ComponentsModule {}
