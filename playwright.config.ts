import { defineConfig, devices } from "@playwright/test";

// E2E runs against isolated ports so it never reuses a development server
// (which may be configured with a real LLM key and make the run flaky).
const API_PORT = 3101;
const FRONT_PORT = 5273;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${FRONT_PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // Containers often expose only 64 MB of /dev/shm; without this Chromium
    // crashes while rendering the scene.
    launchOptions: { args: ["--disable-dev-shm-usage"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Deterministic E2E: force the local mock agent, never call a real LLM.
      command: `pnpm --filter @junxef/back start`,
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PORT: String(API_PORT), OPENROUTER_API_KEY: "" },
    },
    {
      command: `pnpm --filter @junxef/front dev --port ${FRONT_PORT}`,
      url: `http://127.0.0.1:${FRONT_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});
