import test from "node:test";
import assert from "node:assert/strict";
import { login, actor, db, deps, startAt } from "./helpers/catchup.js";
import {
  homeConfig,
  value,
  rowToItem,
} from "../src/client/modules/rmc/home/homeConfig.js";
import { withRmc } from "../src/server/modules/rmc/index.js";
import { rmcHome } from "../src/server/modules/rmc/home.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { board, closeAct } from "../src/server/modules/updates/close.js";
import { atomic } from "../src/server/modules/updates/store.js";
startAt("2027-01-02T06:00:00Z");

test("Batching tiles, source registers, weekly totals, work and launchpad agree", async () => {
  const get = await login("mahesh.r");
  for (const [p, totals, chips] of [
    ["all", [412, 5, 7, 3], [6, 1, 2, 0]],
    ["LVR-A", [186, 2, 3, 1], [3, 0, 1, 0]],
    ["NH44-B", [226, 3, 4, 2], [3, 1, 1, 0]],
  ]) {
    const q = "?projectId=" + p,
      d = await get("rmc/home" + q);
    assert.equal(d.module, "rmc");
    assert.ok(
      d.asOf &&
        d.standard.snapshot &&
        d.standard.approvals &&
        d.standard.changes &&
        d.standard.budget,
    );
    assert.equal(d.standard.close.count, p === "all" ? 2 : 1);
    assert.deepEqual(
      d.tiles.map((r) => r.value),
      totals,
    );
    assert.deepEqual(
      d.chips.map((r) => r.count),
      chips,
    );
    assert.equal(d.chart.data.length, 7);
    assert.deepEqual(
      d.chart.data.find((r) => r[0] === "Fri").slice(1),
      d.tiles[0].values,
    );
    assert.deepEqual(
      d.tiles.map((r) => r.key),
      homeConfig.tiles.map((r) => r.key),
    );
    for (const tile of d.tiles) {
      const rows = await get("rmc/list" + q + "&filter=" + tile.key);
      assert.equal(rows.value, tile.value);
      assert.ok(tile.formula && tile.link.includes("project=" + p));
      assert.ok(rows.rows.every((r) => p === "all" || r.project === p));
    }
    const launch = (await get("ui/launchpad" + q)).modules.filter(
      (m) => m.module === "rmc",
    );
    assert.deepEqual(
      launch.map((m) => [m.path, m.open, m.late]),
      [["/rmc/home", chips[0], chips[1]]],
    );
    for (const r of d.work) {
      const row = await get(
        "rmc/record?projectId=" + r.project + "&id=" + encodeURIComponent(r.id),
      );
      assert.equal(row.title, r.title);
      assert.equal(r.stepBar.steps[rowToItem(r).step], r.step);
      assert.ok(r.link.includes(encodeURIComponent(r.id)));
    }
  }
  assert.equal(value("concrete", 123456.25), "1,23,456.25 m³");
  assert.equal(value("waiting", 123456), "1,23,456");
});
test("Workflow actions, reminders and record photos use the target's actual project", async () => {
  const get = await login("ramesh.p"),
    other = await login("kiran.b");
  const home = await get("rmc/home");
  const request = home.work.find((r) => r.title === "Columns, level 12");
  assert.equal(request.approval, "SUBMITTED");
  assert.ok(request.next?.includes("RMC_POUR"));
  const truck = home.work.find((r) => r.code === "DT-0412");
  assert.ok(truck.canPhoto && truck.canRemind && !truck.next);
  const body = { projectId: "LVR-A", id: truck.id },
    key = crypto.randomUUID();
  const proof =
    "core/record-files?entityType=rmc_record&entityId=" +
    encodeURIComponent(truck.id);
  await get(proof);
  await other(proof, "GET", undefined, 403);
  const reply = await get("rmc/remind", "POST", body, 200, key);
  assert.deepEqual(await get("rmc/remind", "POST", body, 200, key), reply);
  await get("rmc/remind", "POST", body);
  const recipient = await login("ravi.t");
  const pending = (await recipient("ui/home/needs-you")).items;
  assert.equal(pending.filter((r) => r.id === reply.id).length, 1);
  assert.ok(pending.some((r) => r.id === truck.id));
  await other("rmc/remind", "POST", body, 403);
  await get("rmc/remind", "POST", {}, 422);
  await get("rmc/remind", "POST", { ...body, id: request.id }, 403);
});
test("Batching reads reject denied roles, wrong project, malformed filters and disabled navigation", async () => {
  const get = await login("ravi.t"),
    denied = await login("kiran.j");
  for (const url of [
    "rmc/home",
    "rmc/list?filter=waiting",
    "rmc/record?id=unknown",
  ]) {
    const path = (p) =>
      url + (url.includes("?") ? "&" : "?") + "projectId=" + p;
    await denied(path("LVR-A"), "GET", undefined, 403);
    await get(path("NH44-B"), "GET", undefined, 403);
  }
  for (const path of [
    "rmc/home?projectId=%20",
    "rmc/home?projectId=all&projectId=LVR-A",
    "rmc/list?filter=unknown",
    "rmc/record?projectId=LVR-A",
  ])
    await get(path, "GET", undefined, 422);
  await get("rmc/record?projectId=LVR-A&id=unknown", "GET", undefined, 404);
  const toggle = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE flag='ff.rmc.p2002' AND scope='company' AND target='CLS'",
  );
  try {
    assert.equal(toggle.run(0).changes, 1);
    await get("rmc/home", "GET", undefined, 404);
    assert.ok(!(await get("ui/navigation")).paths.includes("/rmc/home"));
  } finally {
    toggle.run(1);
  }
});
test("Batching material and unit cost must be present before Final, with one superior escalation", () => {
  let day = "2027-01-04";
  const d = withUpdates(
    withRmc({ ...deps, clock: () => Date.parse(day + "T06:00Z") }),
  );
  const a = actor("ramesh.p"),
    projectId = "LVR-A",
    period = "2026-12";
  const row = () =>
    board(d, a, { projectId, period }).rows.find((r) => r.module === "rmc");
  const before = row();
  assert.equal(before.state, "Pending");
  assert.ok(before.checks.lines[0].includes("material or cost"));
  assert.throws(
    () =>
      atomic(db, () =>
        closeAct(
          d,
          a,
          { reasons: {} },
          before.id,
          "finalise",
          crypto.randomUUID(),
        ),
      ),
    { status: 422 },
  );
  day = "2027-01-06";
  for (let i = 0; i < 2; i++) {
    const r = row();
    assert.equal(r.state, "Late");
    assert.equal(
      r.alerts.filter(
        (n) => n.stage === "Superior" && n.recipient === r.superior,
      ).length,
      1,
    );
  }
  const close = rmcHome(d, a, projectId).standard.close;
  assert.ok(close.late && close.lines.length);
  assert.equal(close.final, 0);
});
