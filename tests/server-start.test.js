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
