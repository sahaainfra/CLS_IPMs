import { randomInt } from "node:crypto";
import { digest } from "../../platform/auth/crypto.js";
import { minute } from "../../platform/auth/index.js";

// Called inside the IAM transaction. Aliases of a known account share one id.
export function passwordCheck({
  db,
  run,
  crypto,
  login,
  address,
  account,
  time,
  verify,
  audit,
  invalid,
  locked,
}) {
  const windowMs = 15 * minute;
  const pair = digest(JSON.stringify(["login-pair", account, address]));
  const ip = digest(JSON.stringify(["login-address", address]));
  const total = digest(JSON.stringify(["login-account", account]));
  const limits = db
    .prepare("SELECT id,hits,expires_at FROM iam_limits WHERE id IN (?,?,?)")
    .all(pair, ip, total);
  const active = new Map();
  let expiredLock = false;
  for (const row of limits) {
    if (row.expires_at > time) active.set(row.id, row);
    else if (
      (row.id === pair && row.hits >= 5) ||
      (row.id === total && row.hits >= 20)
    )
      expiredLock = true;
  }
  if (expiredLock) {
    audit("unlock", { action: "login" });
    run(
      "DELETE FROM iam_limits WHERE id IN (?,?) AND expires_at<=?",
      pair,
      total,
      time,
    );
  }
  const hits = (id) => active.get(id)?.hits ?? 0;
  const attempts = hits(pair);
  const blocked = attempts >= 5 ? pair : hits(total) >= 20 ? total : null;
  if (blocked)
    return locked(Math.ceil((active.get(blocked).expires_at - time) / minute));
  const needsSum = attempts >= 3 || hits(ip) >= 3;
  function solved() {
    try {
      const data = JSON.parse(crypto.open(verify.captcha));
      return (
        data.login === login &&
        data.pair === pair &&
        data.attempts === attempts &&
        data.until > time &&
        data.answer === verify.answer
      );
    } catch {
      return false;
    }
  }
  const failedSum = needsSum && !solved();
  if (!failedSum && verify.password()) {
    run("DELETE FROM iam_limits WHERE id IN (?,?,?)", pair, ip, total);
    return null;
  }
  const now = new Date(time).toISOString();
  const count = attempts + 1;
  const increments = [pair, ip, total].flatMap((id) => {
    const n = hits(id) + 1;
    // Start the full lock interval on the threshold, not on the first error.
    const lock = (id === pair && n === 5) || (id === total && n === 20);
    const expires =
      lock || !active.has(id) ? time + windowMs : active.get(id).expires_at;
    return [id, n, expires, now, now];
  });
  run(
    `INSERT INTO iam_limits(id,hits,expires_at,created_at,updated_at,created_by,updated_by)
     VALUES(?,?,?,?,?,'system','system'),(?,?,?,?,?,'system','system'),(?,?,?,?,?,'system','system') ON CONFLICT(id) DO UPDATE SET hits=excluded.hits,
     expires_at=excluded.expires_at,updated_at=excluded.updated_at,version=iam_limits.version+1`,
    ...increments,
  );
  const lock = count >= 5 || hits(total) + 1 >= 20;
  audit(lock ? "lock" : "failed", {
    action: "login",
    attempts: count,
    captcha: failedSum,
  });
  if (lock) return locked(15);
  if (count < 3 && hits(ip) + 1 < 3) return invalid;
  const left = randomInt(2, 10),
    right = randomInt(1, 10);
  const proof = crypto.seal(
    JSON.stringify({
      login,
      pair,
      attempts: count,
      answer: String(left + right),
      until: time + 5 * minute,
    }),
  );
  return {
    ...invalid,
    details: { captcha: { question: left + " + " + right, proof } },
  };
}
