import { Global, Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { MetricsService } from "./metrics.service";

// Global so the agent module can record run metrics without a circular import.
@Global()
@Module({
  controllers: [HealthController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class HealthModule {}
