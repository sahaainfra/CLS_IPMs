import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { seedDemo } from "../seeds/demo/index.js";
import { projectServer } from "./two-projects-fixture";

// Keep daily writes and authenticated test traffic isolated per device.
export function usePersonalServer() {
  test.use({
    baseURL: async ({}, use) => {
      const { DEMO_PASSWORD } = parseEnv(readFileSync(".env.example", "utf8"));
      const fixture = await projectServer(
        DEMO_PASSWORD,
        undefined,
        (db, password) => seedDemo(db, { mode: "test", demo: true, password }),
      );
      try {
        await use(fixture.base);
      } finally {
        fixture.close();
      }
    },
  });
}
