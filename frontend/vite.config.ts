import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Art ships as separate files, not base64 inside the JS: the bundle stays small and
  // browsers cache every sprite on its own. The scene loads them by URL.
  build: { assetsInlineLimit: 0 },
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/audio/lab.ts", "src/main.tsx"],
      reporter: ["text-summary", "text"],
    },
  },
});
