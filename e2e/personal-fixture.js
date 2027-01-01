import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { seedDemo } from "../seeds/demo/index.js";
import { projectServer } from "./two-projects-fixture";

// Keep daily writes and authenticated test traffic isolated per device.
export function usePersonalServer(
  setup = () => {},
  clock = Date.now,
  deliver = () => {},
) {
  test.use({
    // Build and seed the isolated server outside the browser action timeout.
    baseURL: [
      async ({}, use) => {
        const { DEMO_PASSWORD } = parseEnv(
          readFileSync(".env.example", "utf8"),
        );
        const fixture = await projectServer(
          DEMO_PASSWORD,
          deliver,
          Object.assign(
            (db, password, fileRoot) => {
              seedDemo(db, { mode: "test", demo: true, password, fileRoot });
              setup({ db, config: { mode: "test", demo: true, fileRoot }, clock });
            },
            { startsFrom: "demo" },
          ),
          clock,
        );
        try {
          await use(fixture.base);
        } finally {
          fixture.close();
        }
      },
      { timeout: 120000 },
    ],
  });
}
