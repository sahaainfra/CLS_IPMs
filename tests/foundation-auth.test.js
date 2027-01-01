import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Secret, TOTP } from "otpauth";
import { createApp } from "../src/server/app.js";
import { routes } from "../src/server/modules/iam/index.js";
import { openDatabase } from "../src/server/platform/db/index.js";
import { can } from "../src/server/platform/authz/index.js";
import { token } from "../src/server/platform/auth/crypto.js";
import {
  minute,
  day,
  securityCookies,
} from "../src/server/platform/auth/index.js";
import { loadDemo } from "./helpers/seeded.js";
import { demoRoles, demoUsers } from "./helpers/demoCounts.js";
import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
const db = openDatabase(":memory:"),
  password = token(),
  messages = [];
let now = Date.now(),
  server;
before(async () => {
  const config = {
    mode: "test",
    password,
    demo: true,
    origin: "https://cls.example",
  };
  loadDemo(db, config);
  server = createApp({
    db,
    config,
    clock: () => now,
    deliver: (m) => messages.push(m),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => {
  server.close();
  db.close();
});
function client() {
  const jar = new Map();
  return async (path, body = {}, status = 200, key = token()) => {
    const [name, query] = path.split("?");
    const route = routes.find(([, url]) => url === "/" + name || url === "/auth/" + name);
    assert.ok(route, "Unknown IAM route " + path);
    const [method, url] = route;
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/iam" + url +
        (query === undefined ? "" : "?" + query),
      {
        method: method.toUpperCase(),
        headers: {
          "Idempotency-Key": key,
          "Content-Type": "application/json",
          cookie: [...jar.values()].join("; "),
        },
        body: method === "get" ? undefined : JSON.stringify(body),
      },
    );
    const json = await res.json();
    assert.equal(res.status, status, path + " " + json.error?.code);
    for (const cookie of res.headers.getSetCookie()) {
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      jar.set(cookie.split("=")[0], cookie.split(";")[0]);
    }
    return json.data;
  };
}
test("all IAM routes explicitly public or protected by registered permissions", async () => {
  assert.equal(db.prepare("select count(*) n from iam_users").get().n, demoUsers);
  assert.equal(db.prepare("select count(*) n from iam_roles").get().n, demoRoles);
  const request = client();
  for (const [, url, action, access] of routes) {
    const path = url.replace(/^\/(auth\/)?/, "");
    if (access === "public") {
      assert.ok(
        ["login", "forgot", "reset", "send", "verify", "pinVerify"].includes(
          action,
        ),
      );
      await request(path, {}, 422);
    } else {
      assert.ok(Object.hasOwn(baseline, access));
      await request(path, {}, 401);
    }
  }
  assert.equal(securityCookies({ mode: "production" }).secure, true);
});
test("session identity, mobile, project boundaries, logout and 12-hour expiry", async () => {
  const req = client();
  await req("login", { user: "0000000003", password });
  const actor = await req("me");
  assert.equal(actor.name, "Ramesh P");
  assert.deepEqual(actor.roles, [{ code: "PM", projectId: "LVR-A" }]);
  assert.ok(actor.permissions.includes("proj.project.view"));
  assert.ok(can(actor, "proj.project.view", { projectId: "LVR-A" }));
  assert.ok(!can(actor, "proj.project.view", { projectId: "NH44-B" }));
  assert.ok(!can(actor, "unknown"));
  await req("me?projectId=NH44-B", {}, 403);
  await req("logout");
  await req("me", {}, 401);
  await req("login", { user: actor.user, password });
  now += day / 2;
  await req("me", {}, 401);
});
test("five bad passwords lock the account and expiry records unlock", async () => {
  const req = client(),
    user = "mahesh.r";
  for (let i = 1; i <= 5; i++)
    await req("login", { user, password: token() }, i === 5 ? 423 : 403);
  now += 14 * minute;
  await req("login", { user, password }, 423);
  now += minute;
  await req("login", { user, password });
  const events = db
    .prepare(
      "SELECT after_json FROM core_audit WHERE entity='iam_security' AND record_id=?",
    )
    .all("CLS:" + user)
    .map((r) => JSON.parse(r.after_json).event);
  assert.deepEqual(events.filter((name) => name !== "request").slice(-3), [
    "lock",
    "unlock",
    "session",
  ]);
});
test("OTP sent by SMS or email expires, cannot replay and expires after three failures", async () => {
  const req = client(),
    user = "venkat.s";
  const send = async (channel) =>
    (await req("otp/send", { user, channel })).challenge;
  let challenge = await send("sms");
  const code = messages.at(-1).code;
  assert.match(code, /^\d{6}$/);
  now += 5 * minute;
  await req("otp/verify", { challenge, code }, 403);
  challenge = await send("email");
  const body = { challenge, code: messages.at(-1).code };
  await req("otp/verify", body);
  await req("otp/verify", body, 403);
  now += 30000;
  challenge = await send("sms");
  for (let i = 0; i < 3; i++)
    await req("otp/verify", { challenge, code: "000000" }, 403);
  await req("otp/verify", { challenge, code: messages.at(-1).code }, 403);
  await req("login", { user, password });
});
test("forgot is generic, reset is limited by policy, time and single use, invalidates sessions", async () => {
  const req = client(),
    user = "mahesh.r";
  await req("login", { user, password });
  const answer = await req("forgot", { user: "nonexistent" });
  assert.deepEqual(await req("forgot", { user }), answer);
  const reset = () => messages.at(-1).resetLink.split("token=")[1];
  const next = token() + "1";
  now += 30 * minute;
  await req("reset", { token: reset(), password: next }, 403);
  await req("forgot", { user });
  const body = { token: reset(), password: next };
  await req("reset", { ...body, password: "short" }, 422);
  await req("reset", body);
  await req("me", {}, 401);
  await req("reset", body, 403);
  await req("login", { user, password: next });
  await req("password", { current: next, password: token() + "2" });
  await req("me", {}, 401);
});
test("PIN is device-bound and trusted sessions expire after 30 days", async () => {
  const req = client(),
    body = { pin: "123456" };
  await req("login", { user: "kiran.j", password });
  await req("pin/set", body);
  await req("logout");
  await client()("pin/verify", body, 403);
  await req("pin/verify", body);
  now += 29 * day;
  await req("me");
  now += day;
  await req("me", {}, 401);
  await req("pin/verify", body, 403);
});
test("TOTP secret encrypted, app codes replay protected and ten recovery codes shown once", async () => {
  const req = client(),
    creds = { user: "anil.m", password };
  await req("login", creds);
  const { secret, qr } = await req("totp/setup");
  assert.ok(qr.includes(secret));
  const otp = new TOTP({ secret: Secret.fromBase32(secret) });
  const code = () => otp.generate({ timestamp: now });
  await req("totp/confirm", { code: code() });
  assert.notEqual(
    db.prepare("select totp from iam_users where login=?").get(creds.user).totp,
    secret,
  );
  const { codes } = await req("backup-codes");
  assert.equal(new Set(codes).size, 10);
  await req("backup-codes", {}, 403);
  await req("logout");
  const verify = (challenge, code, status = 200) =>
    req("otp/verify", { challenge, code }, status);
  const { challenge } = await req("login", creds);
  await req("me", {}, 401);
  await verify(challenge, code(), 403);
  now += 30000;
  await verify(challenge, code());
  await req("logout");
  await verify((await req("login", creds)).challenge, codes[0]);
  await req("logout");
  await verify((await req("login", creds)).challenge, codes[0], 403);
});
test("OTP limits reject repeat and distributed identifiers, forgot stays generic", async () => {
  const req = client();
  for (let i = 0; i < 50; i++)
    await req(
      "otp/send",
      { user: i < 7 ? "unknown" : "unknown" + i, channel: "email" },
      i > 0 && i <= 6 ? 429 : 200,
    );
  await req("otp/send", { user: "another", channel: "sms" }, 429);
  const before = messages.length;
  for (let i = 0; i < 8; i++)
    assert.deepEqual(await req("forgot", { user: "anitha.r" }), { ok: true });
  assert.equal(messages.length, before + 6);
});
test("write retries do not create duplicate sessions or replay cookies", async () => {
  now += day;
  const req = client(),
    body = { user: "ramesh.p", password },
    key = token();
  await req("login", body, 200, key);
  await req("login", body, 409, key);
  await req("me");
});
test("a revoked assignment blocks every protected IAM action immediately", async () => {
  const req = client();
  const actor = await req("login", { user: "sridhar.v", password });
  await req("me?projectId=", {}, 422);
  db.prepare("UPDATE iam_assignments SET deleted_at=? WHERE user_id=?").run(
    new Date().toISOString(),
    actor.userId,
  );
  for (const [, url, , access] of routes)
    if (access !== "public")
      await req(url.replace(/^\/(auth\/)?/, ""), {}, 403);
});
