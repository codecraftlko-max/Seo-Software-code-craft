import { defineConfig } from "vite";

// Tauri expects a fixed port and does not clear the screen so Rust logs stay visible.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "0.0.0.0",
  },
  build: {
    target: "es2021",
    minify: "esbuild",
    sourcemap: false,
  },
});
