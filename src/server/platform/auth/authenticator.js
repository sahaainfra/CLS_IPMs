import { TOTP, Secret } from "otpauth";
import { box } from "./crypto.js";
// The six figures of the person's own authenticator. A code works once.
export function authenticatorPasses(deps, user, code, at) {
  if (!user.totp || typeof code !== "string" || !/^\d{6}$/.test(code))
    return false;
  const time = Date.parse(at),
    otp = new TOTP({
      secret: Secret.fromBase32(box(deps.authKey).open(user.totp)),
    });
  const delta = otp.validate({ token: code, timestamp: time, window: 1 }),
    step = Math.floor(time / 30000) + delta;
  return (
    delta !== null &&
    step > user.last_step &&
    !!deps.db
      .prepare(
        "UPDATE iam_users SET last_step=?,version=version+1,updated_at=?,updated_by=? WHERE id=? AND last_step<?",
      )
      .run(step, at, user.id, user.id, step).changes
  );
}
