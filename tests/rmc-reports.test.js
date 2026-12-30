import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
test("Plant report catalogue, source totals, data permissions and audited downloads", async () => {
  const get = await login("mahesh.r"),
    plan = await login("anitha.r"),
    site = await login("kiran.j");
  const endpoint = "rmc/reports";
  const hub = await get(endpoint + "?projectId=all");
  assert.equal(hub.reports.length, 16);
  assert.equal(hub.tiles.made, 412);
  // Eighteen loads of pile cap P7 came with ERP-105.
  assert.equal(hub.tiles.sent, 23);
  await site(endpoint + "?projectId=LVR-A", "GET", undefined, 403);
  await plan(endpoint + "/cost?projectId=LVR-A", "GET", undefined, 403);
  assert.equal((await plan(endpoint + "?projectId=LVR-A")).reports.length, 11);
  const data = {};
  for (const { key } of hub.reports) {
    const r = (data[key] = await get(endpoint + "/" + key + "?projectId=all"));
    assert.ok(r.columns.length >= 3 && r.digest && r.totals);
    if (!["received", "rejected"].includes(key)) assert.ok(r.rows.length, key);
    for (const row of r.rows)
      for (const c of r.columns) assert.ok(c.key in row, key + " " + c.key);
  }
  assert.equal(data.batches.rows.length, 60);
  assert.equal(data.production.totals.made, data.batches.totals.made);
  assert.equal(
    data.reconciliation.totals.actual,
    data.batches.totals.cement +
      data.batches.totals.stone20 +
      data.batches.totals.stone10 +
      data.batches.totals.sand +
      data.batches.totals.admixture +
      data.batches.totals.water,
  );
  assert.equal(data.pumps.totals.hours, 11.4);
  assert.equal(data.staff.rows.length, 6);
  assert.equal(data.grid.totals.kwh, 564);
  assert.equal(data.close.rows.length, 2);
  assert.equal(data.trips.totals.sent, data.tickets.totals.sent);
  const { from, to, digest, rows } = data.reconciliation;
  const body = {
    reportKey: "bplant-reconciliation",
    filters: { from, to, digest },
    projectId: "all",
    period: from + " – " + to,
    rowCount: rows.length,
    fileName: "bplant-reconciliation-2026-12-18-all.pdf",
  };
  const sign = await get("core/report-signoffs", "POST", body);
  assert.deepEqual(
    sign.signOff.map((s) => s.designation),
    ["Batching Plant In-charge", "Plant Manager", "Director"],
  );
  assert.ok(sign.signOff.every((r) => !r.name));
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM core_report_signoffs WHERE id=?")
      .get(sign.id).n,
    1,
  );
  await get("core/report-signoffs", "POST", { ...body, rowCount: 1 }, 409);
});
