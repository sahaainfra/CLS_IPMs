import { test } from "node:test";
import assert from "node:assert/strict";
import { client, password, advance } from "./helpers/auth.js";
import { day, minute } from "../src/server/platform/auth/index.js";
const user = "0000000003";
test("scoped me and device-bound remembered sessions", async () => {
  const jar = new Map(),
    call = client(jar);
  await call("login", { user, password });
  const me = await call("me");
  assert.equal(me.company, "CLS Infra");
  assert.deepEqual(
    me.projects.map((p) => p.code),
    ["LVR-A"],
  );
  assert.equal(me.roles[0].code, "PM");
  await call("me?projectId=NH44-B", {}, 403);
  advance(day / 2);
  await call("me", {}, 401);
  await call("login", { user, password, remember: true });
  await client(new Map([["cls_session", jar.get("cls_session")]]))(
    "me",
    {},
    401,
  );
  advance(day * 30 - 1);
  await call("me");
  advance(2);
  await call("me", {}, 401);
  await call("login", { user, password });
  await call("logout");
  await call("me", {}, 401);
});
test("generic errors, CAPTCHA, lock countdown and recovery", async () => {
  const call = client(),
    wrong = () => call("login", { user, password: "wrong" }, 403);
  assert.deepEqual(
    (await wrong()).message,
    (await call("login", { user: "unknown", password: "wrong" }, 403)).message,
  );
  await wrong();
  const {
    details: { captcha },
  } = await wrong();
  const answer = String(
    captcha.question.split(" + ").reduce((a, b) => a + Number(b), 0),
  );
  await call("login", { user, password, captcha: captcha.proof, answer });
  for (let i = 0; i < 4; i++) await wrong();
  assert.equal(
    (await call("login", { user, password: "wrong" }, 423)).details.minutesLeft,
    15,
  );
  advance(2 * minute);
  assert.equal(
    (await call("login", { user, password }, 423)).details.minutesLeft,
    13,
  );
  advance(13 * minute);
  await call("login", { user, password });
});
