import { workflow } from "../src/server/platform/workflow/service.js";
import test from "node:test";
import assert from "node:assert/strict";
import { login, actor, db, deps, startAt } from "./helpers/catchup.js";
import {
  homeConfig,
  value,
  rowToItem,
} from "../src/client/modules/plant/home/homeConfig.js";
import { store, atomic } from "../src/server/modules/updates/store.js";
import { board, closeAct } from "../src/server/modules/updates/close.js";
import { plantHome, plantList } from "../src/server/modules/plant/home.js";
import { withPlant } from "../src/server/modules/plant/index.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
startAt("2027-01-02T06:00:00Z");

test("Machinery totals, chip counts, weekly utilisation and approval-backed records match the filtered lists", async () => {
  const get = await login("ravi.s");
  for (const [projectId, counts, chart] of [
    [
      "all",
      [38, 33, 6, 4],
      [
        [82, 74],
        [64, 71],
        [58, 66],
      ],
    ],
    ["LVR-A", [21, 19, 2, 1], [[82], [64], [58]]],
    ["NH44-B", [17, 14, 4, 3], [[74], [71], [66]]],
  ]) {
    const d = await get("plant/home?projectId=" + projectId);
    assert.deepEqual(
      d.tiles.map((t) => t.value),
      counts,
    );
    assert.deepEqual(
      d.chart.data.map((r) => r.slice(1)),
      chart,
    );
    assert.ok(
      d.asOf &&
        d.standard.snapshot &&
        d.standard.approvals &&
        d.standard.changes &&
        d.standard.refreshMinutes,
    );
    assert.equal(d.standard.close.count, projectId === "all" ? 6 : 3);
    for (const [i, tile] of d.tiles.entries()) {
      assert.ok(
        tile.link.startsWith(homeConfig.tiles[i].to + "?q=") &&
          tile.filter.projects.length,
      );
      const list = await get(
        "plant/list?projectId=" + projectId + "&filter=" + tile.key,
      );
      assert.equal(list.rows.length, tile.value);
      assert.equal(list.total, tile.value);
      assert.ok(
        list.rows.every(
          (r) => projectId === "all" || r.projectId === projectId,
        ),
      );
    }
    if (projectId === "all") {
      assert.deepEqual(
        d.chips.map((c) => c.count),
        [6, 3, 2, 0],
      );
      assert.deepEqual(
        d.work.map((r) => r.label),
        ["Late", "Waiting", "Waiting", "Late", "Late", "In progress"],
      );
      assert.equal(rowToItem(d.work[0]).step, 1);
      assert.equal(rowToItem(d.work[0]).date, "17 Dec");
      assert.equal(value("machinesOnSite", 123456), "1,23,456");
      for (const row of d.work) {
        assert.equal(row.approval, "SUBMITTED");
        const q = new URL(row.link, "http://test").searchParams;
        const r = await get(
          "plant/record?projectId=" +
            row.project +
            "&id=" +
            encodeURIComponent(q.get("id")),
        );
        assert.equal(r.instanceId, row.instanceId);
      }
    }
  }
  const entry = (await get("ui/launchpad")).modules.filter(
    (x) => x.path === "/plant/home",
  );
  assert.equal(entry.length, 1);
  assert.deepEqual([entry[0].open, entry[0].late], [6, 3]);
  const own = await login("ganesh.p");
  assert.equal(
    (await own("ui/home/needs-you")).items.filter(
      (r) => r.module === "plant" && r.kind === "task",
    ).length,
    3,
  );
});
test("Server enforces scope, input validation, role and feature gates", async () => {
  const own = await login("srinu.m"),
    denied = await login("kiran.j");
  assert.equal((await own("plant/home")).tiles[0].value, 17);
  assert.ok(!(await denied("ui/navigation")).paths.includes("/plant/home"));
  for (const path of [
    "plant/home",
    "plant/list?filter=workingToday",
    "plant/record?id=unknown",
  ]) {
    await denied(path, "GET", undefined, 403);
    await own(
      path + (path.includes("?") ? "&" : "?") + "projectId=LVR-A",
      "GET",
      undefined,
      403,
    );
  }
  for (const path of [
    "plant/home?projectId=bad%20ID",
    "plant/home?projectId=all&projectId=LVR-A",
    "plant/list?filter=constructor",
    "plant/list?filter=repairs&filter=workingToday",
    "plant/record?id=",
  ])
    await own(path, "GET", undefined, 422);
  await own("plant/record?id=other", "GET", undefined, 404);
  db.exec("SAVEPOINT gate");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.plant.p1701' AND scope='company'",
    );
    assert.throws(() => plantHome(deps, actor("srinu.m")), { status: 404 });
  } finally {
    db.exec("ROLLBACK TO gate; RELEASE gate");
  }
});
test("Expiry boundary, seven calendar days, idle fuel, equality and per-machine deduplication", () => {
  const a = actor("ganesh.p"),
    s = store(deps, a);
  const projectId = "LVR-A",
    list = (filter) => plantList(deps, a, { filter, projectId }).total;
  db.exec("SAVEPOINT boundaries");
  try {
    const machines = s.all(
      "SELECT id FROM plant_machines WHERE project_id=? ORDER BY code",
      projectId,
    );
    function add(i, kind, due_on, rate = null) {
      s.save("plant_checks", {
        machine_id: machines[i].id,
        project_id: projectId,
        kind,
        due_on,
        litres_per_hour_milli: rate,
        limit_milli: rate == null ? null : 12000,
      });
    }
    add(0, "RC", "2027-01-20");
    add(1, "permit", "2027-01-21");
    add(2, "PUC", "2025-06-01");
    add(3, "load test", "2026-12-21");
    assert.equal(list("documentsDue"), 5);
    add(0, "idle", "2026-12-15", 12001);
    add(0, "running", "2026-12-21", 14500);
    add(1, "idle", "2026-12-14", 13000);
    add(2, "idle", "2026-12-22", 13000);
    add(3, "running", "2026-12-21", 12000);
    assert.equal(list("dieselOverLimit"), 2);
  } finally {
    db.exec("ROLLBACK TO boundaries; RELEASE boundaries");
  }
});
test("Plant close blocks missing checks, then escalates to the superior once after the configured due date", () => {
  let day = "2027-01-04";
  const d = withUpdates(
    withPlant({ ...deps, clock: () => Date.parse(day + "T06:00Z") }),
  );
  const a = actor("ramesh.p"),
    projectId = "LVR-A",
    period = "2026-12";
  const items = () =>
    board(d, a, { projectId, period }).rows.filter((r) => r.module === "plant");
  const rows = items();
  assert.equal(rows.length, 3);
  assert.ok(
    rows.every(
      (r) => r.state === "Pending" && r.checks.lines.length && r.superior,
    ),
  );
  assert.throws(
    () =>
      atomic(db, () =>
        closeAct(
          d,
          a,
          { reasons: {} },
          rows[0].id,
          "finalise",
          crypto.randomUUID(),
        ),
      ),
    { status: 422 },
  );
  day = "2027-01-06";
  for (let i = 0; i < 2; i++)
    for (const r of items()) {
      assert.equal(r.state, "Late");
      assert.equal(
        r.alerts.filter(
          (n) => n.stage === "Superior" && n.recipient === r.superior,
        ).length,
        1,
      );
    }
  const block = plantHome(d, a, projectId).standard.close;
  assert.equal(block.final, 0);
  assert.equal(block.count, 3);
  assert.ok(block.late && block.lines.length);
});

test("The owner task closes after the last reviewer and the approved meter feeds month close", () => {
  const a = actor("ganesh.p"),
    projectId = "LVR-A";
  const d = withUpdates(
    withPlant({ ...deps, clock: () => Date.parse("2027-01-03T07:00Z") }),
  );
  const s = store(d, a),
    flow = workflow(d);
  db.exec("SAVEPOINT decision");
  try {
    const home = plantHome(d, a, projectId);
    assert.equal(home.standard.close.canOpen, false);
    assert.ok(
      home.standard.close.outstanding.every((x) => x.projectId === projectId),
    );
    const shift = home.work.find((r) => r.kind === "shift");
    let result = flow.protocol(a, { docType: "PLANT_RECORD", docId: shift.id });
    for (const login of ["ramesh.p", "mahesh.r"]) {
      assert.equal(s.find("ui_work_items", shift.id).completed_at, null);
      result = flow.transition(
        actor(login),
        result.taskId,
        "act",
        { action: "approve" },
        crypto.randomUUID(),
      );
    }
    assert.equal(result.status, "APPROVED");
    assert.ok(s.find("ui_work_items", shift.id).completed_at);
    const after = plantHome(d, a, projectId);
    assert.equal(after.work.find((x) => x.id === shift.id).status, "Done");
    assert.equal(after.chips.find((c) => c.key === "done").count, 1);
    const check = board(d, actor("ramesh.p"), {
      period: "2026-12",
      projectId,
    }).rows.find((r) => r.code === "plant.logs");
    assert.equal(check.state, "Ready");
    assert.equal(check.checks.logs[0].meter_milli, 4612000);
  } finally {
    db.exec("ROLLBACK TO decision; RELEASE decision");
  }
});
test("Previous-month comparison uses the same reader and project, and live date windows move", () => {
  db.exec("SAVEPOINT compare");
  // Other tests may already have opened a dashboard in the same month.
  db.exec("DELETE FROM ui_home_samples WHERE module='plant'");
  try {
    const a = actor("ganesh.p"),
      projectId = "LVR-A";
    let day = "2026-12-21";
    const d = withUpdates(
      withPlant({
        ...deps,
        config: { ...deps.config, demo: false },
        clock: () => Date.parse(day + "T07:00Z"),
      }),
    );
    const read = () =>
      plantHome(d, a, projectId).tiles.find((t) => t.key === "dieselOverLimit");
    assert.equal(read().value, 1);
    day = "2027-01-02";
    assert.deepEqual(read().compare, { previous: 1, change: -1, word: "Down" });
    assert.equal(
      plantHome(d, actor("srinu.m"), "NH44-B").tiles[3].compare,
      undefined,
    );
  } finally {
    db.exec("ROLLBACK TO compare; RELEASE compare");
  }
});
