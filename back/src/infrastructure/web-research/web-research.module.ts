import { Module } from "@nestjs/common";
import { WebResearchService } from "./web-research.service.js";

@Module({
  providers: [WebResearchService],
  exports: [WebResearchService],
})
export class WebResearchModule {}
