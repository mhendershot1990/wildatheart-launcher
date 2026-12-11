import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import electron from "vite-plugin-electron/simple";
import type { Plugin } from "vite";

// Strict CSP for the packaged app only; the dev server needs inline scripts for HMR.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";
const productionCsp: Plugin = {
  name: "production-csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
      injectTo: "head",
    },
  ],
};

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    productionCsp,
    electron({
      main: { entry: "electron/main.ts" },
      // Sandboxed renderers can only load CommonJS preloads.
      preload: {
        input: path.join(import.meta.dirname, "electron/preload.ts"),
        vite: {
          build: {
            rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
          },
        },
      },
    }),
  ],
  resolve: {
    alias: { "@": path.join(import.meta.dirname, "src") },
  },
  test: {
    environment: "jsdom",
    // electron/ and scripts/ tests opt into the node environment with a `@vitest-environment node` docblock.
    include: ["src/**/*.test.{ts,tsx}", "electron/**/*.test.ts", "scripts/**/*.test.mjs"],
  },
});
