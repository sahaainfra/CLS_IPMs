import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("Planning reports are scoped and agree with the registers", async () => {
  const api = await login("sravani.t"),
    root = "plan/reports",
    q = "?projectId=NH44-B";
  const catalog = await api(root + q);
  assert.equal(catalog.reports.length, 21);
  for (const { key } of catalog.reports) {
    const d = await api(root + "/" + key + q);
    assert.ok(d.columns.length);
    assert.equal(d.totals.count, d.rows.length);
  }
  const list = await api(root + "/milestones" + q);
  assert.equal(list.rows.length, 9);
  assert.equal(list.stamp, "WAITING");
  assert.equal(
    list.rows.find((m) => m.code === "M-13").word,
    "22 days late · At risk",
  );
  assert.equal((await api(root + "/claim" + q)).rows.length, 15);
  assert.equal((await api(root + "/revisions?projectId=LVR-A")).rows.length, 2);
});
test("Project permissions and report filters apply to reads and downloads", async () => {
  const site = await login("kiran.j");
  const projectId = "LVR-A",
    root = "plan/reports/",
    q = "?projectId=" + projectId;
  await site(root + "tia" + q, "GET", undefined, 403);
  await site(root + "programme?projectId=NH44-B", "GET", undefined, 403);
  await site(
    root + "photos" + q + "&from=2026-12-31&to=2026-12-01",
    "GET",
    undefined,
    422,
  );
  const r = await site(root + "photos" + q + "&from=2026-12-09&to=2026-12-09");
  assert.equal(r.rows.length, 2);
  assert.equal(Object.keys(r.thumbnails).length, 2);
  const control = await login("sravani.t");
  const id = (await control("plan/schedules" + q)).rows[0].id;
  const programme = await control("plan/schedules/" + id + "/print");
  assert.equal(programme.rows.length, 286);
  await control(
    "core/report-signoffs",
    "POST",
    {
      reportKey: "planning-programme",
      projectId,
      period: "Since start",
      filters: { digest: "incorrect" },
      rowCount: programme.rows.length,
      fileName: "planning-programme-2026-12-18-LVR-A.pdf",
      ...programme.single,
    },
    409,
  );
});
