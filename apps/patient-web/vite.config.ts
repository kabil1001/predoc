import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = process.env.API_TARGET ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.PORT ?? 5173),
    proxy: { "/api": api, "/prompt-audio": api },
  },
  preview: {
    proxy: { "/api": api, "/prompt-audio": api },
  },
});
