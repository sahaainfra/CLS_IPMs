import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server, messages, startAt } from "./helpers/auth.js";
import { hrHome } from "../src/server/modules/hr/home.js";
import { identity } from "../src/server/platform/authz/index.js";
import { homeConfig as config } from "../src/client/modules/hr/home/homeConfig.js";

// The papers of the demo have fixed days, so the server keeps its own day.
startAt("2027-01-02T06:00:00Z");
async function login(user) {
  const jar = new Map(),
    auth = client(jar);
  const grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  return async (path, status = 200) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      { headers: { cookie: [...jar.values()].join("; ") } },
    );
    assert.equal(res.status, status, path);
    return (await res.json()).data;
  };
}
test("HR totals, filters, chart, launchpad and live pending approvals", async () => {
  const read = await login("suresh.k");
  for (const [project, tiles, counts, chart, open, late] of [
    [
      "all",
      [498, 474, 6, 0],
      [8, 3, 1, 3],
      [
        [34, 18],
        [120, 60],
        [168, 98],
      ],
      5,
      3,
    ],
    ["LVR-A", [322, 305, 2, 0], [4, 0, 1, 2], [[34], [120], [168]], 2, 0],
    ["NH44-B", [176, 169, 4, 0], [4, 3, 0, 1], [[18], [60], [98]], 3, 3],
  ]) {
    const query = "?projectId=" + project;
    const data = await read("hr/home" + query);
    assert.deepEqual(
      data.tiles.map((t) => t.value),
      tiles,
    );
    assert.deepEqual(
      data.chips.map((t) => t.count),
      counts,
    );
    assert.deepEqual(
      data.chart.data.map((row) => row.slice(1)),
      chart,
    );
    assert.equal(data.alerts.length, project === "all" ? 4 : 2);
    assert.ok(Date.parse(data.asOf));
    for (const row of data.work) {
      const item = config.rowToItem(row);
      assert.equal(item.openPermission, row.permission);
      assert.ok(item.link.startsWith(item.to + "?project=" + row.project));
      assert.ok(item.stepBar.steps[item.step]);
    }
    const module = (await read("ui/launchpad" + query)).modules.find(
      (m) => m.path === "/hr/home",
    );
    assert.equal(module.open, open);
    assert.equal(module.late, late);
    const items = (await read("ui/home/needs-you" + query)).items.filter(
      (i) => i.docType === "HR_WORK",
    );
    assert.deepEqual(
      items.map((i) => i.id),
      data.work.filter((w) => w.stepBar.at === 2).map((w) => w.instanceId),
    );
  }
  assert.equal(config.value("staffAndWorkers", 123456), "1,23,456");
  const all = await read("hr/home?projectId=");
  assert.deepEqual(
    all.work.map((r) => r.stepBar.at),
    [2, 1, 3, 3, 0, 1, 0, 3],
  );
  assert.match(all.work[0].link, /id=E1001/);
  assert.match(all.work[4].link, /q=Missing\+ID/);
  const pm = await login("ramesh.p");
  assert.ok(
    (await pm("ui/home/needs-you")).items.some(
      (i) => i.module === "hr" && i.id === all.work[1].instanceId,
    ),
  );
});
test("HR enforces login, project boundaries, private sections, feature gate and live totals", async () => {
  assert.equal(
    (
      await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/v1/hr/home",
      )
    ).status,
    401,
  );
  const denied = await login("kiran.j");
  await denied("hr/home", 403);
  const read = await login("suresh.k");
  await read("hr/home?projectId=!", 422);
  await read("hr/home?projectId=LVR-A&projectId=NH44-B", 422);
  await read("hr/home?projectId=OTHER", 403);
  const actor = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='suresh.k'").get(),
  );
  const deps = { db, config: { mode: "test" } };
  const scoped = { ...actor, roles: [{ code: "HRMGR", projectId: "LVR-A" }] };
  assert.throws(() => hrHome(deps, scoped, "NH44-B"), { status: 403 });
  assert.deepEqual(
    hrHome(deps, scoped).available.map((p) => p.code),
    ["LVR-A"],
  );
  const restricted = hrHome(deps, {
    ...actor,
    roles: [{ code: "DIR", projectId: null }],
  });
  assert.deepEqual(
    restricted.tiles.map((t) => t.key),
    ["withoutDesignation"],
  );
  assert.equal(restricted.chart.data.length, 1);
  assert.ok(
    restricted.work.every((r) => !["proof", "induction"].includes(r.kind)),
  );
  assert.equal(restricted.canCreate, false);
  assert.ok(restricted.alerts.every((a) => a.category !== "contractor"));
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE hr_attendance SET present=0 WHERE person_code='E1001'; UPDATE hr_work SET deleted_at='2026-12-18' WHERE code='HR-2'",
    );
    const changed = hrHome(deps, actor);
    assert.equal(changed.tiles[1].value, 473);
    assert.equal(changed.chips[2].count, 0);
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.hr.p0701' AND scope='company'",
    );
    assert.throws(() => hrHome(deps, actor), { status: 404 });
  } finally {
    db.exec("ROLLBACK");
  }
});
