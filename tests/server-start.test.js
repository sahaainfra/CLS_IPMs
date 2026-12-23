import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { serverConfig } from "../src/server/platform/config/index.js";
import { createApp } from "../src/server/app.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";

const web = {
  NODE_ENV: "production",
  AUTH_KEY: randomBytes(32).toString("hex"),
  APP_ORIGIN: "https://erp.example",
  AUTH_RELAY_URL: "https://relay.example/deliver",
  AUTH_RELAY_TOKEN: randomBytes(24).toString("hex"),
};
test("Only explicit staging and production can bind to the network", () => {
  for (const NODE_ENV of [undefined, "development", "test"])
    for (const ERP_DEMO_SEED of ["true", "false"])
      assert.equal(serverConfig({ NODE_ENV, ERP_DEMO_SEED }).host, "127.0.0.1");
  for (const NODE_ENV of ["production", "staging"]) {
    assert.equal(serverConfig({ ...web, NODE_ENV }).host, "0.0.0.0");
    assert.throws(
      () => serverConfig({ ...web, NODE_ENV: undefined, ERP_ENV: NODE_ENV }),
      /NODE_ENV/,
    );
    for (const key of [
      "AUTH_KEY",
      "APP_ORIGIN",
      "AUTH_RELAY_URL",
      "AUTH_RELAY_TOKEN",
    ])
      assert.throws(
        () => serverConfig({ ...web, NODE_ENV, [key]: "" }),
        new RegExp(key),
      );
  }
  for (const APP_ORIGIN of [
    "http://erp.example",
    "https://",
    "https://erp.example/reset",
  ])
    assert.throws(() => serverConfig({ ...web, APP_ORIGIN }), /APP_ORIGIN/);
  assert.throws(
    () => serverConfig({ ...web, AUTH_RELAY_URL: "http://relay.example" }),
    /AUTH_RELAY_URL/,
  );
});
test("Express trusts only the configured proxy", (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  migrateUp(db);
  for (const [TRUST_PROXY, expected] of [
    [undefined, false],
    ["false", false],
    ["1", 1],
    ["loopback", "loopback"],
  ]) {
    const config = serverConfig({ ...web, TRUST_PROXY });
    const app = createApp({ db, config });
    assert.equal(app.get("trust proxy"), expected);
  }
});

import { once } from "node:events";
async function listen(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
test("Unexpected errors produce one safe structured log and a correlated generic response", async (t) => {
  const db = openDatabase(":memory:");
  migrateUp(db);
  t.after(() => db.close());
  const app = createApp({ db, config: serverConfig({ NODE_ENV: "test" }) });
  const secret = randomBytes(24).toString("hex");
  const api = app.router.stack.find((layer) => layer.handle.stack).handle;
  api.post("/failure/:code", (req) => {
    req.actor = { userId: "test-user" };
    throw Object.assign(Error(secret), { iamDetails: { secret } });
  });
  const url = await listen(t, app);
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(args));
  const response = await fetch(
    url + "/api/v1/failure/" + secret + "?code=" + secret,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "unrelated=" + secret,
      },
      body: JSON.stringify({ password: secret, code: secret }),
    },
  );
  assert.equal(response.status, 500);
  const body = await response.text();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].length, 1);
  const entry = JSON.parse(logs[0][0]);
  assert.equal(logs[0][0].split("\n").length, 1);
  assert.ok(!body.includes(secret) && !logs[0][0].includes(secret));
  assert.equal(entry.requestId, response.headers.get("x-request-id"));
  assert.equal(entry.requestId, JSON.parse(body).error.details.requestId);
  assert.equal(entry.method, "POST");
  assert.equal(entry.userId, "test-user");
  assert.equal(entry.path, "/api/v1/failure/:code");
  assert.ok(Number.isFinite(Date.parse(entry.time)) && entry.stack.length);
});

import { mkdtempDisposableSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("Only deployed modes serve the built app with Helmet and separate caching rules", async (t) => {
  const db = openDatabase(":memory:");
  migrateUp(db);
  t.after(() => db.close());
  const folder = mkdtempDisposableSync(join(tmpdir(), "cls-web-"));
  t.after(() => folder.remove());
  const distRoot = folder.path;
  mkdirSync(join(distRoot, "assets"));
  mkdirSync(join(distRoot, "api"));
  const bundle = "/assets/main-abcdefgh.js";
  writeFileSync(join(distRoot, "index.html"), "app shell");
  writeFileSync(join(distRoot, bundle), "bundle");
  writeFileSync(join(distRoot, "api", "secret.txt"), "never public");
  for (const NODE_ENV of ["test", "development", "staging", "production"]) {
    const config = { ...serverConfig({ ...web, NODE_ENV }), distRoot };
    const url = await listen(t, createApp({ db, config }));
    for (const path of ["/", "/index.html", "/work/approvals", bundle]) {
      const r = await fetch(url + path);
      if (["test", "development"].includes(NODE_ENV)) {
        assert.equal(r.status, 404);
        continue;
      }
      assert.equal(r.status, 200);
      assert.ok(r.headers.has("content-security-policy"));
      assert.equal(
        r.headers.get("cache-control"),
        path === bundle ? "public, max-age=31536000, immutable" : "no-store",
      );
      assert.equal(await r.text(), path === bundle ? "bundle" : "app shell");
    }
    for (const path of [
      "/api",
      "/api/secret.txt",
      "/api/v1/missing",
      "/assets/no.js",
      "/.env",
    ]) {
      const r = await fetch(url + path);
      assert.equal(r.status, 404);
      assert.equal((await r.json()).error.code, "NOT_FOUND");
    }
    assert.equal((await fetch(url + "/api/v1/health")).status, 200);
  }
});
