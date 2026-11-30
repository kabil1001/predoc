import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// No backend to proxy to any more — apps/patient-web and apps/doctor-web's patient-facing parts
// are fully client-side (see apps/patient-web/src/engine/).
export default defineConfig({
  plugins: [react()],
  server: {
    // Bind IPv4 loopback explicitly. Vite's default host is "localhost", which Node resolves to
    // ::1 on macOS and then binds IPv6 *only* — so `http://127.0.0.1:5175` is refused and the
    // browser shows "this site can't be reached". Browsers still reach `localhost` fine via the
    // IPv4 fallback, so this strictly widens what works. The Playwright configs already pass
    // `--host 127.0.0.1` for the same reason.
    host: "127.0.0.1",
    // Fail loudly on a busy port instead of silently moving to the next one and serving the app
    // somewhere the README doesn't mention.
    strictPort: true,
    port: Number(process.env.PORT ?? 5175),
  },
});
