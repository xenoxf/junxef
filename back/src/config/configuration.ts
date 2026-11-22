export interface AppConfig {
  port: number;
  apiPrefix: string;
  databaseUrl: string | null;
  redisUrl: string | null;
  sessionTtlSeconds: number;
  openRouter: {
    apiKey: string | null;
    baseUrl: string;
    planningModel: string;
    buildingModel: string;
  };
  narration: {
    elevenLabsKey: string | null;
    cartesiaKey: string | null;
  };
  corsOrigin: string;
}

export default (): AppConfig => ({
  port: Number(process.env.PORT ?? 3001),
  apiPrefix: process.env.API_PREFIX ?? "/api/v1",
  databaseUrl: process.env.DATABASE_URL ?? null,
  redisUrl: process.env.REDIS_URL ?? null,
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 86400),
  openRouter: {
    apiKey: process.env.OPENROUTER_API_KEY ?? null,
    baseUrl: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
    planningModel: process.env.PLANNING_MODEL ?? "anthropic/claude-sonnet-5.5",
    buildingModel: process.env.BUILDING_MODEL ?? "z-ai/glm-5.3-flash",
  },
  narration: {
    elevenLabsKey: process.env.ELEVENLABS_API_KEY ?? null,
    cartesiaKey: process.env.CARTESIA_API_KEY ?? null,
  },
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
});
