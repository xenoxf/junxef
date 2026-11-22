import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { WsAdapter } from "@nestjs/platform-ws";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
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
              connectSrc: ["'self'", "https://openrouter.ai", "https://api.elevenlabs.io", "https://api.cartesia.ai"],
              frameAncestors: ["'none'"],
              objectSrc: ["'none'"],
            },
          }
        : false,
    }),
  );
  app.use(cookieParser());
  app.useWebSocketAdapter(new WsAdapter(app));
  app.setGlobalPrefix(config.get<string>("apiPrefix") ?? "/api/v1");
  app.enableCors({
    origin: config.get<string>("corsOrigin") ?? "http://localhost:5173",
    credentials: false,
  });
  app.enableShutdownHooks();

  const port = config.get<number>("port") ?? 3001;
  await app.listen(port);
}

void bootstrap();
