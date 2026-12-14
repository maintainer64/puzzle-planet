import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  server: {
    host: "127.0.0.1", port: 5176, strictPort: true,
    proxy: {
      // Keep the browser's Host for the API's same-origin check.
      "/api": { target: "http://127.0.0.1:3000", changeOrigin: false },
      "/healthz": "http://127.0.0.1:3000",
    },
  },
  build: { outDir: "dist/client" },
});
