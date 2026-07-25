import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The backend serves everything under /api, matching the Vercel rewrite exactly, so no path
// rewriting happens here and URLs are identical in dev, preview and production.
const apiProxy = {
  "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: "dist", sourcemap: false },
  server: { port: 5173, proxy: apiProxy },
  // `server.proxy` is dev-only. Without repeating it here, `vite preview` serves the production
  // bundle with every /api call 502-ing — which looks exactly like a broken build when the point
  // of previewing is to check the build before deploying.
  preview: { port: 4173, proxy: apiProxy },
});
