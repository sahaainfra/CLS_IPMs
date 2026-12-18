import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
Object.assign(process.env, {
  NODE_ENV: "test",
  ERP_ENV: "test",
  DATABASE_PATH: ":memory:",
  PORT: "3199",
  ERP_DEMO_SEED: "true",
  DEMO_PASSWORD: parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
  AUTH_RELAY_URL: "",
  AUTH_RELAY_TOKEN: "",
  AUTH_KEY: "",
});
process.argv.push("--vite", "--port", "5199");
await import("../src/server/index.js");
