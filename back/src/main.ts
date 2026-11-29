import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ConfigService } from "@nestjs/config";
import { WsAdapter } from "@nestjs/platform-ws";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { isTrustProxyEnabled } from "./modules/security/rate-limit.guard";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Screenshots are PNG data URLs. They are larger than Express's 100 kB
  // default, and the agent needs them to verify its own visual output.
  app.useBodyParser("json", { limit: "12mb" });
  const config = app.get(ConfigService);

  const production = process.env.NODE_ENV === "production";
  app.use(
    helmet({
      contentSecurityPolicy: production
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "data:", "blob:"],
              connectSrc: ["'self'", "ws:", "wss:"],
              frameAncestors: ["'none'"],
              objectSrc: ["'none'"],
            },
          }
        : false,
    }),
  );
  app.use(cookieParser());
  // El backend se expone directamente en :3001: por defecto no se confía en
  // X-Forwarded-For. Solo detrás de nginx se activa TRUST_PROXY=1 (un hop).
  app.getHttpAdapter().getInstance().set("trust proxy", isTrustProxyEnabled() ? 1 : false);
  app.useWebSocketAdapter(new WsAdapter(app));
  app.setGlobalPrefix(config.get<string>("apiPrefix") ?? "/api/v1");
  app.enableCors({
    origin: config.get<string>("corsOrigin") ?? "http://localhost:5173",
    credentials: true,
  });
  app.enableShutdownHooks();

  const port = config.get<number>("port") ?? 3001;
  await app.listen(port);
}

void bootstrap();
