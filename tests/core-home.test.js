import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server, messages } from "./helpers/auth.js";
import { coreHome } from "../src/server/modules/core/home.js";
import { identity } from "../src/server/platform/authz/index.js";
import { homeConfig as config } from "../src/client/modules/core/home/homeConfig.js";
import { allowed } from "../src/client/platform/workdesk/workFilters.js";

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
test("setup totals, chip counts, record links, launchpad and pending approvals", async () => {
  const read = await login("sridhar.v");
  for (const [scope, values, chart, counts, open, late] of [
    [
      "all",
      [42, "2026-27", 22, 3],
      [
        [38, 32],
        [3, 4],
        [2, 1],
      ],
      [6, 1, 1, 2],
      4,
      1,
    ],
    ["LVR-A", [24, "Open", 12, 1], [[38], [3], [2]], [3, 0, 1, 1], 2, 0],
    ["NH44-B", [18, "Open", 10, 2], [[32], [4], [1]], [3, 1, 0, 1], 2, 1],
  ]) {
    const query = "?projectId=" + scope;
    const data = await read("core/home" + query);
    assert.ok(Date.parse(data.asOf));
    assert.deepEqual(
      data.tiles.map((t) => t.value),
      values,
    );
    assert.deepEqual(
      data.chart.data.map((r) => r.slice(1)),
      chart,
    );
    assert.deepEqual(
      data.chips.map((c) => c.count),
      counts,
    );
    assert.equal(data.work.length, counts[0]);
    for (const row of data.work) {
      const item = config.rowToItem(row);
      assert.ok(
        item.link.includes("id=" + row.id) &&
          item.link.includes("project=" + row.project),
      );
      assert.ok(item.stepBar.steps[item.step]);
      assert.equal(item.openPermission, row.permission);
    }
    const company = (await read("ui/launchpad" + query)).modules.find(
      (m) => m.path === "/core/home",
    );
    assert.equal(company.open, open);
    assert.equal(company.late, late);
    const needs = (await read("ui/home/needs-you" + query)).items.filter(
      (i) => i.docType === "CORE_SERIES",
    );
    assert.equal(needs.length, counts[2]);
    if (needs.length)
      assert.equal(
        needs[0].id,
        data.work.find((r) => r.approval === "SUBMITTED").instanceId,
      );
  }
  assert.equal(config.value("series", 123456), "1,23,456");
  assert.equal(config.value("holidays", 12), "12 days");
  for (const entry of [...config.tiles, config.mainAction]) {
    assert.ok(!allowed(entry, []));
    assert.ok(allowed(entry, [entry.permission]));
  }
});
test("server omits denied tiles, work and chart contributions and enforces project scope", async () => {
  const kiran = await login("kiran.j");
  await kiran("core/home", 403);
  const ravi = await login("ravi.s");
  await ravi("core/home?projectId=!", 422);
  await ravi("core/home?projectId=OTHER", 403);
  const limited = await ravi("core/home?projectId=");
  assert.deepEqual(
    limited.tiles.map((t) => t.key),
    ["holidays"],
  );
  assert.deepEqual(
    limited.work.map((r) => r.id),
    ["CORE-1", "CORE-4"],
  );
  assert.deepEqual(limited.chart.data[0], ["Live", 12, 10]);
  const sys = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='sridhar.v'").get(),
  );
  const deps = { db, config: { mode: "test" } };
  const scoped = { ...sys, roles: [{ code: "SYSADM", projectId: "LVR-A" }] };
  assert.throws(() => coreHome(deps, scoped, "NH44-B"), { status: 403 });
  assert.deepEqual(
    coreHome(deps, scoped).projects.map((p) => p.code),
    ["LVR-A"],
  );
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE core_company_holidays SET deleted_at='2026-12-01' WHERE scope='PROJECT' AND scope_id='LVR-A'",
    );
    const changed = coreHome(deps, sys);
    assert.equal(changed.tiles[2].value, 10);
    assert.equal(changed.chart.data[0][1], 26);
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE scope='company' AND flag='ff.core.p0103'",
    );
    await ravi("core/home", 404);
  } finally {
    db.exec("ROLLBACK");
  }
});
