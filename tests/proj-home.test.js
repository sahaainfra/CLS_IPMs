import { projectHome } from "../src/server/modules/proj/home.js";
import { board, closeAct } from "../src/server/modules/updates/close.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { atomic } from "../src/server/modules/updates/store.js";
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login, startAt } from "./helpers/catchup.js";
import {
  rowToItem,
  value,
} from "../src/client/modules/proj/home/homeConfig.js";
startAt("2027-01-02T06:00:00Z");
test("Project percentages, contract paise, milestone drill-downs and launchpad match all three scopes", async () => {
  const get = await login("sravani.t");
  for (const [code, totals, open, late] of [
    ["all", [54, 234, 7, 3, 1], 4, 1],
    ["LVR-A", [62, 148, 4, 1, 0], 2, 0],
    ["NH44-B", [38, 86, 3, 2, 1], 2, 1],
  ]) {
    const q = "?projectId=" + code,
      h = await get("proj/home" + q);
    assert.deepEqual(
      h.tiles
        .slice(0, 5)
        .map((t) => (t.key === "contract" ? t.value / 1e9 : t.value)),
      totals,
    );
    const registers = await Promise.all(
      (code === "all" ? ["LVR-A", "NH44-B"] : [code]).map((id) =>
        get("proj/projects/" + id + "/milestones"),
      ),
    );
    assert.deepEqual(
      h.tiles.filter(t=>["attention","held"].includes(t.key)).map((t) => [t.key, t.value]),
      [
        [
          "attention",
          registers
            .flatMap((r) => r.rows)
            .filter((m) => ["Late", "At risk"].includes(m.status)).length,
        ],
        ["held", registers.reduce((sum, r) => sum + r.totals.heldPaise, 0)],
      ],
    );
    assert.equal(h.work.length, code === "all" ? 6 : 3);
    assert.ok(h.standard.budget && h.standard.snapshot && h.standard.approvals);
    assert.ok(
      h.tiles.every((t) => t.formula && t.link.includes("project=" + code)),
    );
    assert.equal(
      (await get("proj/milestones" + q + "&filter=month")).rows.length,
      totals[2],
    );
    assert.equal(
      (await get("proj/milestones" + q + "&filter=late")).rows.length,
      totals[3],
    );
    const card = (await get("ui/launchpad" + q)).modules.find(
      (m) => m.path === "/proj/home",
    );
    assert.deepEqual([card.open, card.late], [open, late]);
    if (code === "all") {
      assert.deepEqual(h.chart.data, [
        ["Planned", 66, 45],
        ["Actual", 62, 38],
        ["Billed", 58, 34],
      ]);
      assert.deepEqual(
        h.chips.map((r) => r.count),
        [6, 1, 2, 2],
      );
      const change = h.work.find((r) => r.reference === "CR-07");
      assert.equal(change.approval, "SUBMITTED");
      assert.equal(rowToItem(change).step, 1);
      assert.equal(rowToItem(change).openPermission, "proj.project.view");
      assert.equal(value("done", 54), "54%");
      assert.equal(value("contract", 234000000000), "₹234 Cr");
      assert.equal(value("month", 132840), "1,32,840");
      assert.equal(h.work.find((r) => r.reference === "M-09").daysLate, 3);
    }
  }
  const owner = await login("venkat.s");
  const feed = await owner("ui/home/needs-you");
  assert.ok(feed.items.some((r) => r.title === "Land strip at Ch 2+300"));
  await owner("proj/home?projectId=LVR-A", "GET", undefined, 403);
  await get("proj/home?projectId=!", "GET", undefined, 422);
  await (
    await login("swathi.g")
  )("proj/home", "GET", undefined, 403);
});
test("Project gate blocks dashboard, assigned work, direct links and writes", async () => {
  const get = await login("sravani.t");
  db.exec("SAVEPOINT gate");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.proj.p1004' AND scope='company'",
    );
    await get("proj/home", "GET", undefined, 404);
    await get("proj/projects", "GET", undefined, 404);
    await get("proj/locations", "POST", { projectId: "LVR-A" }, 404);
    assert.ok(
      !(await get("ui/navigation")).paths.some((p) => p.startsWith("/proj/")),
    );
  } finally {
    db.exec("ROLLBACK TO gate;RELEASE gate");
  }
});
test("Project controls blocks Final on open changes and escalates once after department day", () => {
  let day = "2027-01-04";
  const d = withUpdates({ ...deps, clock: () => Date.parse(day + "T06:00Z") });
  const a = actor("ramesh.p"),
    projectId = "LVR-A",
    period = "2026-12";
  const rows = () =>
    board(d, a, { projectId, period }).rows.filter((r) => r.module === "proj");
  const before = rows();
  assert.equal(before.length, 2);
  const item = before.find((r) => r.code === "proj.baseline");
  assert.equal(item.state, "Pending");
  assert.deepEqual(item.checks.lines, ["Change review pending"]);
  assert.equal(
    before.find((r) => r.code === "proj.progress").checks.actual,
    62,
  );
  assert.throws(
    () =>
      atomic(db, () =>
        closeAct(
          d,
          a,
          { reasons: { [item.id + ":0"]: "Waiting" } },
          item.id,
          "finalise",
          crypto.randomUUID(),
        ),
      ),
    { status: 422 },
  );
  day = "2027-01-06";
  for (let i = 0; i < 2; i++) {
    const r = rows().find((r) => r.id === item.id);
    assert.equal(r.state, "Late");
    assert.ok(r.superior);
    assert.equal(
      r.alerts.filter(
        (n) => n.stage === "Superior" && n.recipient === r.superior,
      ).length,
      1,
    );
  }
  const summary = projectHome(d, actor("kiran.j"), projectId).standard.close;
  assert.ok(summary.late);
  assert.deepEqual(
    [summary.final, summary.count, summary.lines],
    [0, 2, ["Change review pending"]],
  );
});
