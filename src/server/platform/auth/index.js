import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { token, digest } from "./crypto.js";
import { identity } from "../authz/index.js";
export const minute = 60000,
  day = 1440 * minute;
// A test server and its demo data are one process, and share one key.
let testKey;
// Test processes that start from one kept copy of the demo open its sealed numbers
// with the key that sealed them. Only mode "test" ever reads it.
export const shareTestKey = (key) => (testKey = key);
export function authKey(config) {
  if (config.key) {
    if (!/^[a-f\d]{64}$/i.test(config.key))
      throw Error("AUTH_KEY must be 32 bytes in hexadecimal");
    return config.key;
  }
  if (config.mode === "test") return (testKey ??= token());
  if (config.mode !== "development")
    throw Error("Set AUTH_KEY before starting this server");
  mkdirSync("data", { recursive: true });
  const path = "data/.auth-key";
  if (!existsSync(path))
    writeFileSync(path, token(), { flag: "wx", mode: 0o600 });
  return readFileSync(path, "utf8");
}
export function cookie(req, key) {
  return (
    req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((s) => s.startsWith(key + "="))
      ?.slice(key.length + 1) || ""
  );
}
export function actorMiddleware({ db, config, clock = Date.now }) {
  return (req, res, next) => {
    const value = cookie(req, "cls_session");
    if (value) {
      const binding = cookie(req, "cls_binding");
      if (!/^(r\.)?[0-9a-f]{64}$/.test(value)) return next();
      req.sessionId = value.startsWith("r.")
        ? digest(value + ":" + binding)
        : digest(value);
      const user = db
        .prepare(
          `SELECT u.* FROM iam_sessions s JOIN iam_users u ON s.user_id=u.id AND s.company_id=u.company_id
 WHERE s.id=? AND s.deleted_at IS NULL AND s.expires_at>? AND u.deleted_at IS NULL`,
        )
        .get(req.sessionId, clock());
      if (user && (!user.demo || config.demo)) req.actor = identity(db, user);
    }
    next();
  };
}
export function securityCookies(config) {
  return {
    httpOnly: true,
    secure: ["production", "staging"].includes(config.mode),
    sameSite: "lax",
    path: "/",
  };
}
