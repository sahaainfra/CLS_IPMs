import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("All budget reports use project data and record the approved sign-off", async () => {
  const get = await login("sravani.t"),
    site = await login("kiran.j");
  const fetchReport = (key) => get("bud/reports/" + key + "?projectId=LVR-A");
  const catalog = await fetchReport("catalog");
  assert.equal(catalog.reports.length, 26);
  for (const { key } of catalog.reports) {
    const r = await fetchReport(key);
    assert.ok(Array.isArray(r.rows) && r.columns && r.totals, key);
    if (key === "resource") assert.equal(r.totals.amount, 131400000000);
    if (key === "wbs") assert.equal(r.totals.margin, 18040000000);
    if (key === "compare")
      assert.equal(
        r.rows.find((x) => x.key === "LVR-A.04.002").difference,
        599200000,
      );
    if (key === "summary") {
      assert.equal(r.totals.cost, 131400000000);
      const res = await get("core/report-signoffs", "POST", {
        reportKey: "bud-summary",
        projectId: "LVR-A",
        period: "Since start",
        filters: { digest: r.digest },
        fileName: "bud-summary-2026-12-20-LVR-A.pdf",
        rowCount: r.rows.length,
        ...r.single,
      });
      assert.deepEqual(
        res.signOff.map((v) => v.name),
        ["Kavitha N", "Ramesh P / Lakshmi V", "Ravi S"],
      );
    }
  }
  assert.match(
    (await get("bud/reports/summary?projectId=LVR-A&version=BUD-0011")).stamp,
    /WAITING FOR APPROVAL/,
  );
  assert.equal(
    (await get("bud/reports/contingency?projectId=NH44-B")).rows.at(-1)
      .remaining,
    1040000000,
  );
  await site("bud/reports/ledger-wbs?projectId=LVR-A", "GET", undefined, 403);
});
