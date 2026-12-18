import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
export const token = () => randomBytes(32).toString("hex");
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function hash(value, salt = token()) {
  return salt + ":" + scryptSync(value, salt, 32).toString("hex");
}
export function matches(value, stored) {
  const salt = stored?.split(":")[0] || "missing";
  const actual = hash(value, salt);
  return (
    !!stored &&
    stored.length === actual.length &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(stored))
  );
}
export function box(key) {
  const bytes = Buffer.from(key, "hex");
  return {
    seal(plain) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", bytes, nonce);
      const body = Buffer.concat([
        cipher.update(plain, "utf8"),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString(
        "base64",
      );
    },
    open(data) {
      const bytesIn = Buffer.from(data, "base64");
      const cipher = createDecipheriv(
        "aes-256-gcm",
        bytes,
        bytesIn.subarray(0, 12),
      );
      cipher.setAuthTag(bytesIn.subarray(12, 28));
      return Buffer.concat([
        cipher.update(bytesIn.subarray(28)),
        cipher.final(),
      ]).toString("utf8");
    },
  };
}
