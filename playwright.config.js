import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "./e2e",
  workers: 3,
  use: {
    baseURL: "http://127.0.0.1:5199",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: {
    command: "node scripts/test-dev.mjs",
    url: "http://127.0.0.1:5199",
    reuseExistingServer: false,
  },
  projects: ["mobile", "tablet", "desktop"].map((name, i) => ({
    name,
    use: {
      viewport: { width: [390, 768, 1280][i], height: [844, 1024, 800][i] },
    },
  })),
});
