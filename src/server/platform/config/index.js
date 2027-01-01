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
    trustProxy: proxySetting(env.TRUST_PROXY),
    demo,
    port,
    key: env.AUTH_KEY,
    backupKeyFile: env.OPS_BACKUP_KEY_FILE,
    backupRoot: env.OPS_BACKUP_ROOT,
    backupTargets: env.OPS_BACKUP_TARGETS
      ? JSON.parse(env.OPS_BACKUP_TARGETS)
      : {},
    relay: env.AUTH_RELAY_URL,
    relayToken: env.AUTH_RELAY_TOKEN,
    holidayApiKey: env.HOLIDAY_API_KEY,
    weatherProvider: env.WEATHER_PROVIDER,
    weatherUrl: env.WEATHER_API_URL,
    weatherKey: env.WEATHER_API_KEY,
    origin: env.APP_ORIGIN || "http://127.0.0.1:5173",
    path: env.DATABASE_PATH || "./data/cls.sqlite",
    password: demo ? env.DEMO_PASSWORD : undefined,
  };
}

// Keep offline migration and integrity tools independent of web credentials.
export function serverConfig(env = process.env) {
  const config = loadConfig(env);
  const network = ["production", "staging"].includes(config.mode);
  if (network) {
    if (env.NODE_ENV !== config.mode)
      throw Error("Set NODE_ENV explicitly for a network listener");
    if (!/^[a-f0-9]{64}$/i.test(config.key || ""))
      throw Error("AUTH_KEY must contain 32 bytes in hexadecimal");
    const https = (value, name) => {
      if (!value?.startsWith("https://") || !URL.canParse(value))
        throw Error(name + " requires an https:// URL");
      const url = new URL(value);
      if (url.username || url.password || url.hash)
        throw Error(name + " cannot contain credentials or a fragment");
      return url;
    };
    const origin = https(env.APP_ORIGIN, "APP_ORIGIN");
    if (origin.pathname !== "/" || origin.search)
      throw Error("APP_ORIGIN must be an HTTPS origin without a path or query");
    config.origin = origin.origin;
    https(config.relay, "AUTH_RELAY_URL");
    if (!config.relayToken?.trim()) throw Error("Set AUTH_RELAY_TOKEN");
  }
  return { ...config, host: network ? "0.0.0.0" : "127.0.0.1" };
}

function proxySetting(input) {
  const value = input?.trim();
  if (!value || value === "false" || value === "0") return false;
  if (value === "true") return 1;
  if (/^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value)) return +value;
  if (/^\d+$/.test(value)) throw Error("Invalid TRUST_PROXY hop count");
  return value; // Express validates trusted addresses, networks and named subnets.
}
