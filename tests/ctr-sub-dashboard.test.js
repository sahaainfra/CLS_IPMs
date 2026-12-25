import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { subcontractRows } from "./helpers/subcontractRows.js";
import { pace } from "../src/server/modules/ctr/dashboard.js";
const { placed, itemsOf } = subcontractRows(db);
const order = placed("WOP-0001"),
  id = order.subcontractor_id;
const path = "ctr/subcontractors/" + id + "/dashboard";
test("progress includes both ten-point boundaries", () => {
  assert.deepEqual(
    [39.99, 40, 60, 60.01, null].map((x) => pace(x, 50)),
    ["Behind", "On track", "On track", "Ahead", "Unknown"],
  );
});
test("dashboard reconciles to opening documents and the filtered budget", async () => {
  const get = await login("mahesh.r");
  const {
    rows: [r],
  } = await get(path + "?projectId=LVR-A");
  const sum = (k) => itemsOf(order).reduce((n, i) => n + i[k], 0);
  assert.equal(r.balances.value, sum("amount_paise"));
  assert.equal(r.balances.measured, sum("certified_paise"));
  assert.equal(r.balances.billed, sum("certified_paise"));
  assert.equal(
    r.balances.left,
    order.advance_paid_paise - order.advance_recovered_paise,
  );
  assert.equal(r.balances.retention, order.retention_held_paise);
  assert.deepEqual(
    r.budget,
    await get(
      "ctr/budget-comparison?projectId=LVR-A&by=workorder&subcontractorId=" +
        id,
    ),
  );
  await get(
    "ctr/subcontractors/compare?projectId=LVR-A&ids=" + id + "," + id,
    "GET",
    undefined,
    422,
  );
});
test("project boundaries and cost redaction", async () => {
  const site = await login("kiran.j");
  const { rows } = await site(path);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].balances, null);
  assert.equal(rows[0].orders[0].value, undefined);
  assert.doesNotMatch(JSON.stringify(rows), /Paise":\d/);
  await site(path + "?projectId=NH44-B", "GET", undefined, 403);
  await (
    await login("kavitha.n")
  )(path, "GET", undefined, 403);
});
test("monthly ratings preserve weighted evidence and require correction reasons", async () => {
  const call = await login("anil.m"),
    url = "ctr/sub-ratings/run";
  const payload = {
    projectId: "LVR-A",
    period: "2026-11",
    entries: [
      {
        subcontractorId: id,
        progress: 80,
        quality: 100,
        safety: 95,
        compliance: 100,
      },
    ],
  };
  await call(url, "POST", payload, 422);
  await call(url, "POST", { ...payload, reason: "Updated inspection" }, 201);
  const { rows } = await call(
    "ctr/sub-ratings?projectId=LVR-A&subcontractorId=" + id,
  );
  assert.deepEqual(
    rows.map((r) => [r.run, r.score, r.band]),
    [
      [2, 91, "A"],
      [1, 83.05, "B"],
    ],
  );
  await (
    await login("kiran.j")
  )(url, "POST", payload, 403);
});
