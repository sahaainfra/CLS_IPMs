import assert from "node:assert/strict";
import express from "express";
import { routes } from "../src/server/modules/iam/index.js";
import { registry } from "../src/server/modules/registry.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
const db = openDatabase(":memory:");
migrateUp(db);
const roles = new Set(
  db
    .prepare("select id from iam_roles")
    .all()
    .map((r) => r.id),
);
for (const [name, list] of Object.entries(baseline)) {
  assert.ok(list.length, name);
  for (const role of list)
    assert.ok(roles.has(role), name + " unknown role " + role);
}
const router = express.Router();
for (const mod of registry) mod.mount(router, { db, config: { mode: "test" } });
const expected = new Set(["get /health"]);
for (const [method, path, action, access] of routes) {
  assert.ok(
    access === "public" || Object.hasOwn(baseline, access),
    action + " missing permission",
  );
  expected.add(method + " /iam" + path);
}
for (const layer of router.stack) {
  const route = layer.route;
  for (const method of Object.keys(route.methods))
    assert.ok(expected.delete(method + " " + route.path), route.path);
}
assert.equal(expected.size, 0);
db.close();
console.log(
  routes.length,
  "IAM routes checked,",
  roles.size,
  "roles,",
  Object.keys(baseline).length,
  "permissions",
);
