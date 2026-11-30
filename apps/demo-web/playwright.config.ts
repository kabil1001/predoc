import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 5193;

// No backend — the whole scripted demo journey (apps/patient-web's src/engine/) is client-side.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  // The full scripted journey is now a deliberate press-then-explicit-confirm per question (11
  // steps in the interview alone, each with a ~0.5-3.1s listening/processing animation) plus
  // doctor-pick/demographics — comfortably over 60s isn't a hang, just the real flow taking its
  // time; a tight per-test timeout here risks killing a slow-but-healthy test mid-flight, which
  // then leaves the shared browser in a bad state for every test queued after it in this worker.
  timeout: 120_000,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    ...devices["Pixel 7"],
  },
  webServer: {
    command: `PORT=${WEB_PORT} npx vite --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${WEB_PORT}`,
    reuseExistingServer: false,
  },
});
