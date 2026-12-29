import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

// Each viewport gets its own in-memory database, session state and login limits.
const projects = ["mobile", "tablet", "desktop"].map((name, i) => ({
  name,
  use: {
    baseURL: "http://127.0.0.1:" + (5199 + i),
    viewport: { width: [390, 768, 1280][i], height: [844, 1024, 800][i] },
  },
}));
// A run of one or two viewports starts only the servers of those viewports.
const chosen = process.argv.flatMap((arg, i, all) =>
  arg.startsWith("--project=")
    ? [arg.slice(10)]
    : arg === "--project"
      ? [all[i + 1]]
      : [],
);
const known = chosen.length && chosen.every((name) => projects.some((p) => p.name === name));
const used = (name) => !known || chosen.includes(name);
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/build-client.js",
  workers: 3,
  use: {
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: projects
    .map(({ name, use }, i) => ({
      name,
      command: "node scripts/test-dev.mjs",
      env: { CLS_TEST_SLOT: String(i) },
      url: use.baseURL,
      reuseExistingServer: false,
    }))
    .filter(({ name }) => used(name)),
  projects,
});
