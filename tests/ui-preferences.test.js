import { test } from "node:test";
import assert from "node:assert/strict";
import { client, password, db } from "./helpers/auth.js";
import { preferences } from "../src/server/modules/ui/preferences.js";
import { identity } from "../src/server/platform/authz/index.js";
test("preferences respect company, user and project with idempotent audited updates", async () => {
  const me = await client()("login", { user: "ramesh.p", password });
  const deps = { db, config: { mode: "test" } };
  const call = (patch, project = "LVR-A") =>
    preferences(deps, me, project, patch);
  assert.throws(() => call({ density: "bad" }), { status: 422 });
  assert.throws(() => call({ openGroups: [2, 2] }), { status: 422 });
  assert.throws(() => call({ textSize: "xl" }, "NH44-B"), { status: 403 });
  assert.throws(() => preferences(deps, { ...me, roles: [] }), { status: 403 });
  assert.equal(call().density, "compact");
  const patch = { density: "comfortable", openGroups: [1], textSize: "xl" };
  call(patch);
  call(patch);
  assert.deepEqual(call(), patch);
  const other = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='mahesh.r'").get(),
  );
  assert.equal(preferences(deps, other).textSize, "normal");
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_audit WHERE entity='ui_preferences'",
      )
      .get().n,
    1,
  );
});
