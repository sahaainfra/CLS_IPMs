import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
const slot = Number(process.env.CLS_TEST_SLOT ?? 0);
if (![0, 1, 2].includes(slot)) throw Error("Invalid browser test slot");
Object.assign(process.env, {
  NODE_ENV: "test",
  ERP_ENV: "test",
  DATABASE_PATH: ":memory:",
  PORT: String(3199 + slot),
  ERP_DEMO_SEED: "true",
  DEMO_PASSWORD: parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
  AUTH_RELAY_URL: "",
  AUTH_RELAY_TOKEN: "",
  AUTH_KEY: "",
});
process.argv.push("--vite", "--port", String(5199 + slot));
await import("../src/server/index.js");
