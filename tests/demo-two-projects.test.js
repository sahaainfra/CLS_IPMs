import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { createApp } from "../src/server/app.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { createProject } from "../src/server/modules/proj/index.js";
import { seedTwoProjects } from "../seeds/demo/two-projects.js";
import { assignments, titles } from "../seeds/demo/catalog.js";
import { seedFixture } from "../e2e/two-projects-fixture.js";
import { seedDemo } from "../seeds/demo/index.js";
const env = {
  NODE_ENV: "development",
  ERP_DEMO_SEED: "true",
  DEMO_PASSWORD: crypto.randomUUID(),
};
function setup(t) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  migrateUp(db);
  return db;
}
test("two-project fixture refuses unsafe environments and replays without writes", (t) => {
  const db = setup(t);
  for (const settings of [
    {},
    { ...env, ERP_DEMO_SEED: "false" },
    { ...env, NODE_ENV: "production" },
    { ...env, ERP_ENV: "staging" },
    { ...env, DEMO_PASSWORD: "" },
  ])
    assert.throws(() => seedTwoProjects(db, settings));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM core_companies").get().n, 0);
  assert.ok(seedTwoProjects(db, env) > 0);
  assert.equal(seedTwoProjects(db, env), 0);
  assert.equal(seedFixture(db, env.DEMO_PASSWORD), 0);
  assert.deepEqual(
    db
      .prepare("SELECT code,value_paise,done FROM proj_projects ORDER BY code")
      .all()
      .map(Object.values),
    [
      ["LVR-A", 148000000000, 62],
      ["NH44-B", 86000000000, 38],
    ],
  );
  for (const [table, n] of [
    ["proj_projects", 2],
    ["proj_wbs", 5],
    ["proj_sites", 2],
    ["proj_stores", 2],
    ["core_number_issues", 7],
  ]) {
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get().n, n);
    assert.equal(
      db.prepare("SELECT count(*) n FROM core_audit WHERE entity=?").get(table)
        .n,
      n,
    );
  }
  assert.ok(verifyAudit(db, "CLS"));
  assert.throws(() => createProject(db, null, { code: "LVR-A" }), {
    status: 403,
  });
  const config = loadConfig(env);
  seedDemo(db, config);
  assert.equal(seedDemo(db, config), 0);
  for (const prefix of ["HR-", "CORE-", "IAM-"]) {
    const rows = db
      .prepare("SELECT payload FROM core_demo_records WHERE id LIKE ?")
      .all(prefix + "%");
    assert.equal(rows.length, 6);
    assert.deepEqual(
      new Set(rows.map((r) => JSON.parse(r.payload).project)),
      new Set(["LVR-A", "NH44-B"]),
    );
  }
});
test("every development account signs in and project reads respect assignments", async (t) => {
  const db = setup(t);
  seedTwoProjects(db, env);
  let code;
  const server = createApp({
    db,
    config: loadConfig(env),
    deliver: (m) => {
      code = m.code;
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  assert.equal(assignments.length, 29);
  for (const [name, role, scope] of assignments) {
    const user = name.toLowerCase().replace(" ", ".");
    let result = await fetch(base + "auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ user, password: env.DEMO_PASSWORD }),
    });
    assert.equal(result.status, 200, user);
    const first = (await result.json()).data;
    if (["DIR", "CFO", "ACCMGR"].includes(role)) {
      assert.equal(first.next, "otp");
      result = await fetch(base + "auth/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ challenge: first.challenge, code }),
      });
      assert.equal(result.status, 200, user);
    }
    const cookie = result.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
    const read = (path) => fetch(base + path, { headers: { cookie } });
    const me = (await (await read("auth/me")).json()).data;
    assert.equal(me.designation, titles[role], user);
    assert.equal(me.name, name);
    assert.deepEqual(
      me.projects.map((p) => p.code),
      [
        ...(scope.includes("A") || scope.includes("C") ? ["LVR-A"] : []),
        ...(scope.includes("B") || scope.includes("C") ? ["NH44-B"] : []),
      ],
    );
    if (user === "kiran.j") {
      assert.equal((await read("proj/projects?projectId=NH44-B")).status, 403);
      assert.equal((await read("proj/projects?projectId=!")).status, 422);
      const rows = (await (await read("proj/projects")).json()).data;
      assert.deepEqual(
        rows.map((r) => r.code),
        ["LVR-A"],
      );
      assert.deepEqual(
        rows[0].wbs.map((r) => r.code),
        ["LVR-A.01", "LVR-A.02"],
      );
      assert.equal(rows[0].stores[0].name, "Tower B store");
    }
    if (user === "swathi.g")
      assert.equal((await read("proj/projects")).status, 403);
  }
});
