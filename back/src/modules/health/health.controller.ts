import { Controller, Get, Inject, Optional } from "@nestjs/common";
import { CACHE_PORT, DATABASE_PORT, type CachePort, type DatabasePort } from "../../domain/ports";
import { Public } from "../auth/public.decorator";
import { emptyMetricsSnapshot, type MetricsService, type MetricsSnapshot } from "./metrics.service";

@Controller("health")
@Public()
export class HealthController {
  constructor(
    @Inject(DATABASE_PORT) private readonly database: DatabasePort,
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    @Optional() private readonly metricsService?: MetricsService,
  ) {}

  @Get()
  async health(): Promise<Record<string, unknown>> {
    const [database, cache] = await Promise.all([this.database.ping(), this.cache.ping()]);
    return {
      status: database && cache ? "ok" : "degraded",
      uptimeSeconds: Math.floor(process.uptime()),
      services: {
        database: { kind: this.database.kind, reachable: database },
        cache: { kind: this.cache.kind, reachable: cache },
      },
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Público a propósito (la clase es `@Public()`): es una sonda operacional,
   * no analítica. Solo contadores agregados y latencias; nunca prompts, goals,
   * argumentos de herramientas, texto del modelo, ids de sesión ni direcciones
   * IP. Los IDs por conversación/run se guardan solo en memoria del proceso y
   * no se exponen aquí. Con `METRICS_ENABLED=false` la ruta sigue pública pero
   * devuelve el snapshot vacío con `enabled: false`.
   */
  @Get("metrics")
  metrics(): MetricsSnapshot {
    return this.metricsService?.snapshot() ?? emptyMetricsSnapshot();
  }
}
