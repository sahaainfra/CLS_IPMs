import { login } from "./helpers/catchup.js";
import {
  lagSplit,
  spread,
  cashFlow,
} from "../src/client/modules/bud/cashFlow.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Resource lags, reconciled profiles, signed budgets and scenarios", async () => {
  assert.deepEqual(lagSplit(100), [40, 60]);
  for (const profile of ["EVEN", "FRONT", "BACK", "SCURVE"])
    assert.equal(
      spread(100003, 31, profile).reduce((a, b) => a + b),
      100003,
    );
  const get = await login("sravani.t"),
    site = await login("kiran.j");
  for (const [id, cost, sale, projectId] of [
    ["BUD-0007", 131400000000, 148000000000, "LVR-A"],
    ["BUD-0009", 76900000000, 86000000000, "NH44-B"],
  ]) {
    const path = "bud/budgets/" + id + "/";
    const p = await get(path + "phasing");
    assert.equal(p.months.length, 31);
    assert.equal(p.reconciled, true);
    const { plan, input } = await get(path + "cashflow");
    // The signed demo terms and sparse stages differ from the illustrative projections.
    assert.deepEqual(
      [plan.lowest.month, plan.lowest.cumulative, plan.positive, plan.income],
      projectId === "LVR-A"
        ? ["2025-03", -159145381, "2025-04", 137640000000]
        : ["2025-06", -96220334, "2025-07", 79980000000],
    );
    assert.ok(
      cashFlow(input, { noAdvance: true }).lowest.cumulative <=
        plan.lowest.cumulative,
    );
    assert.equal(plan.out, cost);
    assert.equal(plan.retention, sale * 0.05);
    assert.equal(
      plan.rows.reduce((a, x) => a + x.billed, 0),
      sale,
    );
    assert.ok(
      cashFlow(input, { delay: true }).lowest.cumulative <
        plan.lowest.cumulative,
    );
    assert.equal(cashFlow(input, { extend: true }).out, cost);
    assert.equal(
      (await get(path + "billing-plan")).rows.reduce(
        (a, x) => a + x.receipt_paise,
        0,
      ),
      plan.income,
    );
    for (const route of ["phasing", "cashflow", "billing-plan"])
      await site(path + route, "GET", undefined, 403);
    await get(
      path + "phasing/generate",
      "POST",
      { projectId, profile: "EVEN" },
      409,
    );
  }
});

test("Stage dates, milestones and next-month BOQ billing respect deductions", () => {
  const input = {
    months: [{ month: "2026-01", items: { steel: 10000 }, profile: "EVEN" }],
    lines: [{ id: "steel", type: "MATERIAL", amount: 10000, credit: 1800 }],
    terms: {
      advance: 1000,
      advanceMonth: "2026-01",
      retention: 500,
      days: 60,
      gst: 1800,
      tds: 2,
      gstTds: 2,
    },
    parts: [
      { amount: 5000, names: [], events: [{ month: "2026-01", amount: 5000 }] },
      { amount: 3000, names: [], events: [{ month: "2026-03", amount: 3000 }] },
      { amount: 2000, boq: true, names: ["steel"], events: [] },
    ],
    lags: [],
    actual: {},
  };
  const plan = cashFlow(input);
  assert.deepEqual(
    plan.rows.map((r) => r.billed),
    [5000, 2000, 3000, 0, 0],
  );
  assert.deepEqual(
    plan.rows.map((r) => r.received),
    [1000, 0, 4150, 1660, 2490],
  );
  assert.equal(plan.retention, 500);
  assert.equal(plan.remaining, 0);
  assert.equal(cashFlow(input, { gst: true }).income, 10900);
  assert.equal(cashFlow(input, { delay: true }).rows.at(-1).month, "2026-06");
});
