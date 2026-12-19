import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { createApp } from "../src/server/app.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { createProject } from "../src/server/modules/proj/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { identity } from "../src/server/platform/authz/index.js";
import { readSetup, withSetup } from "../src/server/modules/core/setup.js";
import { seedCoreRows, seedTwoProjects } from "../seeds/demo/two-projects.js";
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
  for (const prefix of ["HR-", "IAM-"]) {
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
    if (user === "sridhar.v") {
      assert.equal((await read("core/setup?projectId=!")).status, 422);
      for (const [project, series, days, checks] of [
        ["LVR-A", 24, 12, 1],
        ["NH44-B", 18, 10, 2],
      ]) {
        const response = await read("core/setup?projectId=" + project);
        assert.equal(response.status, 200);
        const data = (await response.json()).data;
        assert.equal(data.projectId, project);
        assert.equal(data.records.length, 3);
        if (project === "LVR-A") {
          const approval = await read(
            "workflow/instances/" + data.records[2].instanceId,
          );
          assert.equal(approval.status, 200);
          assert.equal((await approval.json()).data.status, "SUBMITTED");
        }
        assert.equal(data.series.length, series);
        assert.equal(data.holidays.length, days);
        assert.ok(data.holidays.every((h) => h.date.startsWith("2027-")));
        assert.equal(data.openChecks, checks);
        assert.deepEqual(data.years, [{ year: "2026-27", state: "Open" }]);
      }
    }
    if (user === "kiran.j") {
      assert.equal((await read("core/setup?projectId=LVR-A")).status, 403);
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
test("company setup records use project series, calendars, GST items and the approval protocol", (t) => {
  const db = setup(t),
    config = loadConfig(env),
    deps = { db, config };
  assert.throws(() => seedCoreRows(db, { ...config, demo: false }));
  seedTwoProjects(db, env);
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const admin = actor("admin.cls"),
    sys = actor("sridhar.v");
  const lake = () => readSetup(deps, sys, "LVR-A");
  const bridge = readSetup(deps, sys, "NH44-B");
  const records = [...lake().records, ...bridge.records];
  assert.deepEqual(
    records.map((r) => [
      r.code,
      r.title,
      r.reference,
      r.state,
      r.dueOn,
      r.owner,
      r.step,
    ]),
    [
      [
        "CORE-1",
        "Holiday list 2027",
        "Lakeview calendar",
        "Draft",
        "2026-12-24",
        "Admin CLS",
        "Draft",
      ],
      [
        "CORE-2",
        "Bill number series",
        "RA/LKV/2026-27",
        "Live",
        "2026-04-01",
        "Admin CLS",
        "Live",
      ],
      [
        "CORE-3",
        "Material receipt number series",
        "GRN/LKV/2026-27",
        "Needs approval",
        "2026-12-22",
        "Sridhar V",
        "Checked",
      ],
      [
        "CORE-4",
        "Night shift calendar",
        "NH-44 · 7-day week",
        "Checked",
        "2026-12-20",
        "Admin CLS",
        "Checked",
      ],
      [
        "CORE-5",
        "GST place of supply",
        "Andhra Pradesh",
        "Missing on 3 items",
        "2026-12-15",
        "Padma L",
        "Checked",
      ],
      [
        "CORE-6",
        "Bill number series",
        "RA/NH44/2026-27",
        "Live",
        "2026-04-01",
        "Admin CLS",
        "Live",
      ],
    ],
  );
  assert.equal(records[3].workingDays, 7);
  assert.equal(records[3].shift, "Night");
  assert.equal(records[4].missing, 3);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_demo_records WHERE id LIKE 'CORE-%'",
      )
      .get().n,
    0,
  );
  assert.equal(seedTwoProjects(db, env), 0);
  const local = { ...sys, roles: [{ code: "SYSADM", projectId: "LVR-A" }] };
  assert.throws(() => readSetup(deps, local, "NH44-B"), { status: 403 });
  assert.equal(seedCoreRows(db, config), 0);
  const service = workflow(withSetup(deps));
  const id = records[2].instanceId;
  const first = service.describe(sys, id);
  assert.equal(first.status, "SUBMITTED");
  service.transition(
    sys,
    first.taskId,
    "act",
    { action: "return", comment: "Please check the year" },
    "return-series",
  );
  const second = service.transition(admin, id, "resubmit", {}, "retry-series");
  assert.equal(second.cycle, 2);
  const done = service.transition(
    sys,
    second.taskId,
    "act",
    { action: "approve" },
    "approve-series",
  );
  assert.equal(done.history[1].remark, "Please check the year");
  assert.equal(seedTwoProjects(db, env), 0);
  assert.equal(lake().openChecks, 0);
  assert.equal(lake().records[2].state, "Live");
  assert.ok(verifyAudit(db, "CLS"));
});
