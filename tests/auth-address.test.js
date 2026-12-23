import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { db, password, clock, advance } from "./helpers/auth.js";
import { createApp } from "../src/server/app.js";
import { minute } from "../src/server/platform/auth/index.js";
import { box, token } from "../src/server/platform/auth/crypto.js";
import { passwordCheck } from "../src/server/modules/iam/loginLimits.js";

test("A password lock follows the account and address, including login aliases", async (t) => {
  const app = createApp({
    db,
    clock,
    config: { mode: "test", demo: true, trustProxy: "loopback" },
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const attempt = async (ip, status, secret = token(), user = "ramesh.p") => {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
        body: JSON.stringify({ user, password: secret }),
      },
    );
    assert.equal(response.status, status);
    return (await response.json()).error?.details;
  };
  const first = "192.0.2.10",
    second = "192.0.2.11";
  await attempt(first, 403);
  await attempt(first, 403);
  assert.ok((await attempt(first, 403)).captcha);
  assert.ok((await attempt(first, 403, password)).captcha);
  await attempt(first, 423, password, "0000000003");
  await attempt(second, 200, password);
  await attempt(first, 423, password);
  for (let i = 0; i < 25; i++) await attempt(first, 423, password);
  await attempt(second, 200, password);
  advance(15 * minute);
  await attempt(first, 200, password);
});

test("Challenge precedes password work and a distributed failure ceiling remains", () => {
  const options = {
    db,
    run: (sql, ...args) => db.prepare(sql).run(...args),
    crypto: box(token()),
    login: "test",
    account: token(),
    time: clock(),
    audit: () => {},
    invalid: { status: 403 },
    locked: () => ({ status: 423 }),
  };
  let checks = 0;
  const verify = {
    password: () => {
      checks++;
      return false;
    },
  };
  const attempt = (address, account = options.account) =>
    passwordCheck({ ...options, account, address, verify });
  for (let n = 0; n < 3; n++) assert.equal(attempt("192.0.2.30").status, 403);
  assert.equal(checks, 3);
  assert.ok(attempt("192.0.2.30", token()).details.captcha);
  assert.ok(attempt("192.0.2.30").details.captcha);
  assert.equal(checks, 3);
  for (let n = 1; n <= 16; n++)
    assert.equal(attempt("198.51.100." + n).status, n === 16 ? 423 : 403);
  assert.equal(attempt("192.0.2.31").status, 423);
  assert.equal(checks, 19);
});
