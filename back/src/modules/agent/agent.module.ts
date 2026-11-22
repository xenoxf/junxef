import { Module } from "@nestjs/common";
import { AgentController } from "./agent.controller";
import { AgentRunner } from "./agent-runner";
import { AgentService } from "./agent.service";
import { LlmModule } from "../../infrastructure/llm/llm.module";
import { WorldModule } from "../world/world.module";
import { ToolsModule } from "../tools/tools.module";
import { ComponentsModule } from "../components/components.module";
import { NarrationModule } from "../narration/narration.module";

@Module({
  imports: [LlmModule, WorldModule, ToolsModule, ComponentsModule, NarrationModule],
  controllers: [AgentController],
  providers: [AgentRunner, AgentService],
  exports: [AgentRunner, AgentService],
})
export class AgentModule {}
