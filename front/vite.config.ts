import { defineConfig, loadEnv, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { seoPlugin } from "./vite.seo";

// `nest start --watch` tarda ~20 s en compilar. Avisar antes de que el front
// quede disponible evita confundir los 500 del proxy con un fallo del código.
function backendPreflight(target: string): Plugin {
  return {
    name: "junxef-backend-preflight",
    configureServer(server) {
      const { logger } = server.config;
      const maxAttempts = 15; // 15 × 2 s = 30 s
      let attempts = 0;
      let finished = false;
      const timer = setInterval(() => {
        if (finished) return;
        attempts += 1;
        void (async () => {
          try {
            const response = await fetch(`${target}/api/v1/health`, {
              signal: AbortSignal.timeout(1500),
            });
            if (response.ok) {
              finished = true;
              clearInterval(timer);
              logger.info(`[junxef] backend listo en ${target}`);
              return;
            }
          } catch {
            // Todavía arrancando: se reintenta en el siguiente tick.
          }
          if (attempts >= maxAttempts) {
            finished = true;
            clearInterval(timer);
            logger.warn(
              `[junxef] backend NO disponible en ${target}: /api/* devolverá 500. ` +
                `Arranca el back con "pnpm dev" (o ajusta VITE_API_TARGET en .env).`,
            );
          }
        })();
      }, 2000);
      server.httpServer?.once("close", () => clearInterval(timer));
    },
  };
}

export default defineConfig(({ mode }) => {
  // loadEnv solo mira el cwd; con pnpm/turbo es front/, así que el .env de la
  // raíz del monorepo (donde se documenta VITE_API_TARGET) se ignoraba.
  const envDir = fileURLToPath(new URL("..", import.meta.url));
  const env = loadEnv(mode, envDir, "VITE_");
  const apiTarget = env.VITE_API_TARGET ?? "http://127.0.0.1:3001";

  return {
    plugins: [react(), tailwindcss(), seoPlugin(env.VITE_SITE_URL), backendPreflight(apiTarget)],
    resolve: {
      alias: {
        "@": new URL("./src", import.meta.url).pathname,
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("pixi.js") || id.includes("@pixi")) return "pixi";
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        "/api": apiTarget,
        "/ws": {
          target: apiTarget.replace(/^http/, "ws"),
          ws: true,
        },
      },
    },
  };
});
