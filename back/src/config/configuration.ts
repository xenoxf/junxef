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
    reviewModel: string;
    fallbackModels: string[];
    /** Política de reintentos: modelos × intentos por modelo (3 × 3 por defecto). */
    maxModels: number;
    maxAttempts: number;
  };
  narration: {
    elevenLabsKey: string | null;
    elevenLabsVoiceId: string;
    cartesiaKey: string | null;
    cartesiaVoiceId: string;
  };
  corsOrigin: string;
  webResearch: {
    /** SearXNG es self-hosted; Jina Reader queda off salvo activación explícita. */
    jinaReader: "on" | "off";
    searxngUrl: string;
  };
  metrics: {
    enabled: boolean;
    costPerMillionTokens: number;
  };
  auth: {
    cookieSecure: boolean;
    sessionTtlSeconds: number;
    passwordMinLength: number;
    smtpUrl: string | null;
    mailFrom: string;
    devResetCode: boolean;
    resetSecret: string | null;
  };
}

export default (): AppConfig => ({
  port: Number(process.env.PORT ?? 3001),
  apiPrefix: process.env.API_PREFIX ?? "/api/v1",
  databaseUrl: process.env.DATABASE_URL ?? null,
  redisUrl: process.env.REDIS_URL ?? null,
  // Anonymous/guest sessions live 7 days; authenticated user sessions use
  // auth.sessionTtlSeconds (30 days) and are refreshed on validation.
  sessionTtlSeconds: Number(process.env.ANON_SESSION_TTL_SECONDS ?? 7 * 24 * 60 * 60),
  openRouter: {
    apiKey: process.env.OPENROUTER_API_KEY ?? null,
    baseUrl: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
    planningModel: process.env.PLANNING_MODEL ?? "openrouter/free",
    buildingModel: process.env.BUILDING_MODEL ?? "openrouter/free",
    reviewModel: process.env.REVIEW_MODEL ?? "openrouter/free",
    // One primary model plus two fallbacks = MAX_MODELS (3) in the adapter.
    fallbackModels: (process.env.FALLBACK_MODELS ??
      "nvidia/nemotron-3.5-super-vl:free,recursive/flint-v1.0:free")
      .split(",")
      .map((model) => model.trim())
      .filter(Boolean),
    maxModels: Number(process.env.LLM_MAX_MODELS ?? 3),
    maxAttempts: Number(process.env.LLM_MAX_ATTEMPTS ?? 3),
  },
  narration: {
    elevenLabsKey: process.env.ELEVENLABS_API_KEY ?? null,
    elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID ?? "21m00Tcm4TlvDq8ikWAM",
    cartesiaKey: process.env.CARTESIA_API_KEY ?? null,
    cartesiaVoiceId: process.env.CARTESIA_VOICE_ID ?? "694f9389-aac1-45b6-b726-9d9369183238",
  },
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  // Una sola API externa (OpenRouter): el lector Jina está desactivado por defecto.
  webResearch: {
    jinaReader: process.env.JINA_READER === "on" ? "on" : "off",
    searxngUrl: process.env.SEARXNG_URL ?? "http://127.0.0.1:8888",
  },
  metrics: {
    enabled: process.env.METRICS_ENABLED !== "false",
    // Credits per 1M tokens; 0 (default) for free models.
    costPerMillionTokens: Number(process.env.COST_PER_MILLION_TOKENS ?? 0),
  },
  auth: {
    cookieSecure: process.env.COOKIE_SECURE === "true",
    sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 30 * 24 * 60 * 60),
    passwordMinLength: Number(process.env.PASSWORD_MIN_LENGTH ?? 12),
    smtpUrl: process.env.SMTP_URL ?? null,
    mailFrom: process.env.MAIL_FROM ?? "no-reply@junxef.local",
    devResetCode: process.env.NODE_ENV === "test" || (process.env.AUTH_DEV_RESET_CODE === "true" && process.env.NODE_ENV !== "production"),
    resetSecret: process.env.RESET_SECRET ?? null,
  },
});
