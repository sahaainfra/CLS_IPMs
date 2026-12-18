import { test } from "node:test";
import assert from "node:assert/strict";
import { Secret, TOTP } from "otpauth";
import {
  advance,
  clock,
  client,
  messages,
  password,
  db,
} from "./helpers/auth.js";
test("mandatory roles and company setting require both credentials, including on resend", async () => {
  const api = client();
  for (const user of ["ravi.s", "suresh.b", "lakshmi.v", "venkat.s"]) {
    if (user === "venkat.s")
      db.exec(
        "INSERT INTO iam_factor_policy(id,company_id,created_at,created_by,updated_at,updated_by,require_mfa) VALUES ('p','CLS','now','test','now','test',1)",
      );
    const first = await api("login", { user, password });
    assert.equal(first.next, "otp");
    await api("me", {}, 401);
    const body = { user, channel: "email", challenge: first.challenge };
    await api("otp/send", body, 429);
    advance(30000);
    const second = await api("otp/send", body);
    await api("otp/verify", {
      challenge: second.challenge,
      code: messages.at(-1).code,
    });
    assert.equal((await api("me")).user, user);
    await api("logout");
  }
  db.exec("UPDATE iam_factor_policy SET require_mfa=0");
  const { challenge } = await api("otp/send", {
    user: "ravi.s",
    channel: "sms",
  });
  await api("otp/verify", { challenge, code: messages.at(-1).code }, 403);
  await api("me", {}, 401);
});
test("OTP expiry and three guesses", async () => {
  const api = client(),
    send = async () =>
      (await api("otp/send", { user: "anil.m", channel: "sms" })).challenge;
  for (const expired of [false, true]) {
    const challenge = await send(),
      code = messages.at(-1).code;
    if (expired) advance(300000);
    else
      for (let i = 0; i < 3; i++)
        await api("otp/verify", { challenge, code: "000000" }, 403);
    await api("otp/verify", { challenge, code }, 403);
    advance(30000);
  }
});
test("PIN device revoked after five failures, password still works", async () => {
  const api = client(),
    user = "gopal.k";
  await api("login", { user, password });
  await api("pin/set", { pin: "1234567" }, 422);
  await api("pin/set", { pin: "1234" });
  await api("logout");
  await api("pin/verify", { pin: "1234" });
  await api("logout");
  for (let i = 1; i <= 5; i++)
    assert.equal(
      (await api("pin/verify", { pin: "1235" }, 403)).details.passwordRequired,
      i === 5,
    );
  await api("pin/verify", { pin: "1234" }, 403);
  await api("login", { user, password });
});
test("authenticator, replay and single-use backup codes", async () => {
  const api = client(),
    credentials = { user: "ramesh.p", password };
  await api("login", credentials);
  const { secret } = await api("totp/setup");
  const otp = new TOTP({ secret: Secret.fromBase32(secret) });
  const code = () => otp.generate({ timestamp: clock() });
  await api("totp/confirm", { code: code() });
  const { codes } = await api("backup-codes");
  assert.equal(new Set(codes).size, 10);
  await api("backup-codes", {}, 403);
  await api("logout");
  const grant = async () => (await api("login", credentials)).challenge;
  const challenge = await grant();
  await api("otp/verify", { challenge, code: code() }, 403);
  advance(30000);
  await api("otp/verify", { challenge, code: code() });
  await api("otp/verify", { challenge: await grant(), code: codes[0] });
  await api("otp/verify", { challenge: await grant(), code: codes[0] }, 403);
});
