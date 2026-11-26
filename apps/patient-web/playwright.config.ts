import { defineConfig, devices } from "@playwright/test";

const API_PORT = 8010;
const WEB_PORT = 5183;
export const PREVIEW_PORT = 5184;
const DB = "postgresql+asyncpg://localhost/predoc_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    ...devices["Pixel 7"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: [
    {
      command:
        `cd ../../services/api && export PREDOC_DATABASE_URL=${DB} PREDOC_SPEECH_PROVIDER=fake && ` +
        `uv run alembic upgrade head && uv run python -m app.seed --reset && ` +
        `uv run uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/p/hospitals/city-general`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `API_TARGET=http://127.0.0.1:${API_PORT} PORT=${WEB_PORT} npx vite --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
    },
    {
      // Production build, for the performance budget (perf.spec.ts): what patients actually download.
      command: `npx vite build --logLevel warn && API_TARGET=http://127.0.0.1:${API_PORT} npx vite preview --strictPort --host 127.0.0.1 --port ${PREVIEW_PORT}`,
      url: `http://127.0.0.1:${PREVIEW_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
