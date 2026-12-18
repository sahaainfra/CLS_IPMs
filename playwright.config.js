import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  workers: 3,
  use: {
    baseURL: "http://127.0.0.1:5173",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
  },
  projects: ["mobile", "tablet", "desktop"].map((name, i) => ({
    name,
    use: {
      viewport: { width: [390, 768, 1280][i], height: [844, 1024, 800][i] },
    },
  })),
});
