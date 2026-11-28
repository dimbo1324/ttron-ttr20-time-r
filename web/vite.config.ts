import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

const DEV_SERVER_PORT = 3000;
const DEFAULT_API_URL = "http://127.0.0.1:8080";
const UPSTREAM_PREFIX = "/upstream";

// The console only ever calls its own origin under /upstream. In development
// Vite forwards that prefix to ft12-api; in the container nginx does the same
// (deploy/docker/console.nginx.conf), so the browser never needs CORS.
const apiUrl = process.env.FT12_API_URL ?? DEFAULT_API_URL;

export default defineConfig({
  root: rootDir,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(rootDir, "src"),
    },
  },
  build: {
    outDir: resolve(rootDir, "dist"),
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    // The container's CSP allows fonts only from 'self'; inlined data: fonts
    // would be blocked, so every asset is emitted as a file.
    assetsInlineLimit: 0,
  },
  server: {
    port: DEV_SERVER_PORT,
    host: true,
    proxy: {
      [UPSTREAM_PREFIX]: {
        target: apiUrl,
        changeOrigin: true,
        rewrite: (path) => path.slice(UPSTREAM_PREFIX.length) || "/",
      },
    },
  },
  preview: {
    port: DEV_SERVER_PORT,
  },
});
