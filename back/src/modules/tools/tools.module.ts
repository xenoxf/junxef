import { Module } from "@nestjs/common";
import { ToolRegistry } from "./tool-registry";
import { WebResearchModule } from "../../infrastructure/web-research/web-research.module";

@Module({
  imports: [WebResearchModule],
  providers: [ToolRegistry],
  exports: [ToolRegistry],
})
export class ToolsModule {}
