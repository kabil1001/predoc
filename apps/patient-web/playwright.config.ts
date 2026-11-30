import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 5183;
export const PREVIEW_PORT = 5184;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    ...devices["Pixel 7"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] },
  },
  // No backend web server any more — apps/patient-web is fully client-side (see src/engine/).
  webServer: [
    {
      command: `PORT=${WEB_PORT} npx vite --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
    },
    {
      // Production build, for the performance budget (perf.spec.ts): what patients actually download.
      command: `npx vite build --logLevel warn && npx vite preview --strictPort --host 127.0.0.1 --port ${PREVIEW_PORT}`,
      url: `http://127.0.0.1:${PREVIEW_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
