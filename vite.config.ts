import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import path from "node:path";
import fs from "node:fs";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// v0.4.5: inject app version from tauri.conf.json (single source of truth for
// the About section). Falls back to 0.0.0-dev if the file can't be read.
const hermesVersion = (() => {
  try {
    const conf = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "src-tauri/tauri.conf.json"), "utf8"),
    ) as { version?: string };
    return conf.version || "0.0.0-dev";
  } catch {
    return "0.0.0-dev";
  }
})();

// https://vite.dev/config/
// v0.2: Preact + react→preact/compat alias for shadcn/ui compatibility
export default defineConfig(async () => ({
  plugins: [preact()],
  define: {
    __HERMES_VERSION__: JSON.stringify(hermesVersion),
  },

  resolve: {
    alias: {
      // shadcn/ui ships React-targeted components; alias to Preact's compat layer.
      // Bundle stays slim (~3KB Preact vs ~40KB React) and JSX keeps the same API.
      react: "preact/compat",
      "react-dom": "preact/compat",
      "react/jsx-runtime": "preact/jsx-runtime",
      "react-dom/test-utils": "preact/test-utils",
      "@": path.resolve(__dirname, "./src"),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));