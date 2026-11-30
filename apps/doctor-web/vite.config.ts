import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = process.env.API_TARGET ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    // See apps/demo-web/vite.config.ts: vite's default host binds IPv6 loopback only on macOS,
    // which makes `http://127.0.0.1:5174` unreachable.
    host: "127.0.0.1",
    strictPort: true,
    port: Number(process.env.PORT ?? 5174),
    proxy: { "/api": api },
  },
  preview: {
    proxy: { "/api": api },
  },
});
