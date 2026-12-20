import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
export function loadConfig(env = process.env) {
  if (env === process.env && existsSync(".env")) loadEnvFile(".env");
  const mode = env.NODE_ENV || env.ERP_ENV || "development";
  const demo = env.ERP_DEMO_SEED === "true";
  if (!["development", "test", "production", "staging"].includes(mode))
    throw Error("Invalid NODE_ENV");
  if (env.ERP_ENV && env.ERP_ENV !== mode)
    throw Error("Conflicting environments");
  if (demo && !["development", "test"].includes(mode))
    throw Error("Demo seeding disabled in " + mode);
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid PORT");
  return {
    mode,
    demo,
    port,
    key: env.AUTH_KEY,
    backupKeyFile:env.OPS_BACKUP_KEY_FILE,
    backupRoot:env.OPS_BACKUP_ROOT,
    backupTargets:env.OPS_BACKUP_TARGETS?JSON.parse(env.OPS_BACKUP_TARGETS):{},
    relay: env.AUTH_RELAY_URL,
    relayToken: env.AUTH_RELAY_TOKEN,
    origin: env.APP_ORIGIN || "http://127.0.0.1:5173",
    path: env.DATABASE_PATH || "./data/cls.sqlite",
    password: demo ? env.DEMO_PASSWORD : undefined,
  };
}
