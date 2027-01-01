import assert from "node:assert/strict";
import test from "node:test";
import { login, db, actor, deps, startAt } from "./helpers/catchup.js";
import { value, rowToItem } from "../src/client/modules/pay/home/homeConfig.js";
import { payrollHome } from "../src/server/modules/pay/home.js";
startAt("2027-01-02T06:00:00Z");
test("pay home reads both projects, scoped tiles and source rows, approval and owner work", async () => {
  const send = await login("swathi.g");
  for (const [p, expected] of [
    ["all", [1620000000, 17, 9, 182000000]],
    ["LVR-A", [1050000000, 9, 3, 118000000]],
    ["NH44-B", [570000000, 8, 6, 64000000]],
  ]) {
    const h = await send("pay/home?projectId=" + p);
    assert.deepEqual(
      h.tiles.map((x) => x.value),
      expected,
    );
    assert.ok(
      h.tiles.every(
        (x) => x.value === h.periods.reduce((n, y) => n + y[x.key], 0),
      ),
    );
    assert.equal(h.work.length, p === "all" ? 6 : 3);
    assert.ok(
      h.work.every(
        (r) => r.stepBar.steps.length === 5 && r.link.includes("id="),
      ),
    );
    if (p === "all") {
      assert.deepEqual(
        h.chart.data.map((r) => r.slice(1)),
        [
          [77, 40],
          [24, 15],
          [4, 2],
        ],
      );
      assert.deepEqual(
        h.chips.map((r) => r.count),
        [6, 1, 1, 1],
      );
      assert.ok(h.standard.approvals);
      assert.ok(h.standard.close);
      const r = h.work.find((r) => r.kind === "overtime");
      assert.equal(r.approval, "SUBMITTED");
      assert.equal(rowToItem(r).step, 3);
    }
  }
  const launch = await send("ui/launchpad"),
    feed = await send("ui/home/needs-you");
  assert.equal(launch.modules.find((r) => r.path === "/pay/home").open, 5);
  assert.ok(
    feed.items.some((r) => r.module === "pay" && r.title.includes("salary")),
  );
  const denied = await login("kiran.j");
  await denied("pay/home", "GET", undefined, 403);
  await (
    await login("ramesh.p")
  )("pay/home?projectId=NH44-B", "GET", undefined, 403);
  assert.equal(value("payrollPaise", 1620000000), "₹1.62 Cr");
  assert.equal(value("statutoryPaise", 182000000), "₹18.2 L");
  assert.equal(value("attendanceGaps", 123456), "1,23,456");
});
test("MIS payroll waits for approval, escalates after the department deadline", () => {
  const d = { ...deps, clock: () => Date.parse("2027-01-06T08:00:00Z") };
  const data = payrollHome(d, actor("suresh.k"), "LVR-A");
  assert.ok(data.standard.close.lines.includes("Payroll not approved"));
  assert.ok(data.standard.close.late);
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM mis_escalations e JOIN mis_close_items i ON e.item_id=i.id WHERE i.module='pay' AND i.project_id='LVR-A' AND i.period='2026-12' AND e.recipient=i.superior",
      )
      .get(),
  );
});
