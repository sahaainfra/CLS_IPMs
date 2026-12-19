import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server, messages } from "./helpers/auth.js";
import { iamHome } from "../src/server/modules/iam/home.js";
import { identity } from "../src/server/platform/authz/index.js";
import { homeConfig as config } from "../src/client/modules/iam/home/homeConfig.js";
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
test("IAM totals, chip counts, record links, launchpad and pending approvals", async () => {
  const read = await login("admin.cls");
  for (const [scope, values, chart, counts, open, late] of [
    [
      "all",
      [86, 5, 7, 92],
      [
        [28, 23],
        [16, 8],
        [8, 3],
      ],
      [6, 1, 1, 2],
      4,
      1,
    ],
    ["LVR-A", [52, 2, 4, 94], [[28], [16], [8]], [3, 0, 1, 1], 2, 0],
    ["NH44-B", [34, 3, 3, 88], [[23], [8], [3]], [3, 1, 0, 1], 2, 1],
  ]) {
    const query = "?projectId=" + scope;
    const data = await read("iam/home" + query);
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
    const launch = (await read("ui/launchpad" + query)).modules.find(
      (m) => m.path === "/iam/home",
    );
    assert.equal(launch.open, open);
    assert.equal(launch.late, late);
    const needs = (await read("ui/home/needs-you" + query)).items.filter(
      (i) => i.docType === "IAM_ACCESS",
    );
    assert.deepEqual(
      needs.map((i) => i.id).sort(),
      data.work
        .filter((r) => ["Waiting", "Late"].includes(r.status))
        .map((r) => r.instanceId)
        .sort(),
    );
    assert.ok(needs.every((r) => r.module === "iam" && r.title && r.stepBar));
    assert.equal(
      (await read("iam/home" + query + "&view=users")).accounts.length,
      values[0],
    );
  }
  assert.equal(config.value("users", 123456), "1,23,456");
  assert.equal(config.value("twoStepPercent", 92), "92%");
  for (const entry of config.tiles) {
    assert.ok(!allowed(entry, []));
    assert.ok(allowed(entry, [entry.permission]));
  }
});
test("IAM scope, validation, feature gate and live account totals", async () => {
  const kiran = await login("kiran.j");
  await kiran("iam/home", 403);
  await kiran("iam/home?view=users", 403);
  const read = await login("admin.cls");
  await read("iam/home?projectId=!", 422);
  await read("iam/home?view=bad", 422);
  await read("iam/home?projectId=OTHER", 403);
  const actor = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='admin.cls'").get(),
  );
  const deps = { db, config: { mode: "test" } };
  const scoped = { ...actor, roles: [{ code: "ITADM", projectId: "LVR-A" }] };
  assert.throws(() => iamHome(deps, scoped, "NH44-B"), { status: 403 });
  assert.deepEqual(
    iamHome(deps, scoped).available.map((p) => p.code),
    ["LVR-A"],
  );
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE iam_project_accounts SET deleted_at='2026-12-01' WHERE project_id='LVR-A' AND two_step=0",
    );
    const changed = iamHome(deps, actor);
    assert.deepEqual(
      changed.tiles.map((t) => t.value),
      [83, 5, 4, 95],
    );
    assert.deepEqual(changed.chart.data[2], ["Partners", 5, 3]);
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE scope='company' AND flag='ff.iam.p0203'",
    );
    await read("iam/home", 404);
  } finally {
    db.exec("ROLLBACK");
  }
});
