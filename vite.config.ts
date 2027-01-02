import { defineConfig, type UserConfig } from "vite";
import type { InlineConfig } from "vitest/node";
import react from "@vitejs/plugin-react";
import path from "path";

interface VitestConfigExport extends UserConfig {
  test?: InlineConfig;
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    emptyOutDir: true,
    modulePreload: {
      resolveDependencies: (_filename, deps, context) => {
        if (context.hostType !== "html") return deps;
        return deps.filter(
          (dep) =>
            !dep.includes("vendor-charts") &&
            !dep.includes("vendor-dnd") &&
            !dep.includes("vendor-realtime")
        );
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (!normalized.includes("/node_modules/")) return undefined;
          if (normalized.includes("/node_modules/recharts/")) return "vendor-charts";
          if (normalized.includes("/node_modules/@dnd-kit/")) return "vendor-dnd";
          if (
            normalized.includes("/node_modules/socket.io-client/") ||
            normalized.includes("/node_modules/engine.io-client/") ||
            normalized.includes("/node_modules/socket.io-parser/") ||
            normalized.includes("/node_modules/engine.io-parser/")
          ) {
            return "vendor-realtime";
          }
          if (
            normalized.includes("/node_modules/react-markdown/") ||
            normalized.includes("/node_modules/remark-gfm/")
          ) {
            return "vendor-markdown";
          }
          if (
            normalized.includes("/node_modules/gsap/") ||
            normalized.includes("/node_modules/@gsap/")
          ) {
            return "vendor-motion";
          }
          if (
            normalized.includes("/node_modules/clsx/") ||
            normalized.includes("/node_modules/tailwind-merge/") ||
            normalized.includes("/node_modules/@radix-ui/") ||
            normalized.includes("/node_modules/sonner/")
          ) {
            return "vendor-ui";
          }
          if (
            normalized.includes("/node_modules/@tanstack/") ||
            normalized.includes("/node_modules/axios/") ||
            normalized.includes("/node_modules/zustand/")
          ) {
            return "vendor-query";
          }
          if (
            normalized.includes("/node_modules/react/") ||
            normalized.includes("/node_modules/react-dom/") ||
            normalized.includes("/node_modules/react-router/") ||
            normalized.includes("/node_modules/react-router-dom/")
          ) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
      "/realtime": {
        target: "http://localhost:3000",
        ws: true,
        changeOrigin: true,
      },
      "/ai-service": {
        target: "http://localhost:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai-service/, ""),
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
} as VitestConfigExport);
