import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Budget pages enforce project rights and use the baseline", async () => {
  const get = await login("sravani.t"),
    site = await login("kiran.j"),
    projectId = "LVR-A";
  for (const p of [
    "budgets",
    "changes",
    "check-config",
    "departments",
    "dept-report",
    "allocations",
    "alloc/runs",
    "ledger",
    "project-options",
    "structure-options",
    "generate/preview",
    "budgets/BUD-0007",
    "budgets/BUD-0007/margin",
    "budgets/BUD-0007/views?by=wbs",
    "budgets/export?id=BUD-0007",
    "budgets/print?id=BUD-0007",
  ]) {
    const path =
      "bud/" + p + (p.includes("?") ? "&" : "?") + "projectId=" + projectId;
    await site(path, "GET", undefined, 403);
    assert.ok(await get(path));
  }
  const p = await get("bud/generate/preview", "POST", { projectId });
  assert.equal(p.total, 131400000000);
  assert.equal(
    p.fromEstimate.find((r) => r.label === "Total cost").difference,
    0,
  );
  assert.equal(
    p.fromEstimate.find((r) => r.label === "Head office overhead").estimate,
    3940000000,
  );
  assert.ok(p.lines.some((l) => l.category === "PLANT_CONCRETE"));
  assert.equal(p.issues[0].message, "Open BUD-0007");
  for (const [id, gross, credit, margin] of [
    ["0007", 174640000000, 16026000000, 18040000000],
    ["0009", 101480000000, 9708000000, 9910000000],
  ]) {
    const m = await get("bud/budgets/BUD-" + id + "/margin");
    assert.equal(m.withGst, gross);
    assert.equal(m.credit.total, credit);
    assert.equal(m.marginPaise, margin);
    assert.equal(
      m.parts.reduce((a, x) => a + x.margin, 0),
      margin,
    );
  }
  const v = await get("bud/budgets/BUD-0007/views?by=wbs");
  // The concrete and its placing by a subcontractor.
  assert.equal(v.tree["LVR-A.03.004"].pct, 5.52);
  const line = p.lines[0];
  assert.ok(line.cost_code);
  // Other direct costs stay out of the overhead codes. Approval still needs a
  // code on every line, so contingency and reserve keep theirs.
  const codes = new Set(p.lines.map((l) => l.category + ":" + l.cost_code));
  for (const code of [
    "OTHER:MAT-OTH",
    "OVERHEAD:SOH-EST",
    "CONTINGENCY:SOH-EST",
    "RESERVE:HOH-ADMIN",
  ])
    assert.ok(codes.has(code), code);
  assert.ok(!codes.has("OTHER:SOH-EST"));
  const d = await get("bud/budgets/BUD-0007");
  await get("bud/lines/" + d.margin.lines[0].id, "PATCH", { projectId }, 409);
  await site("bud/lines/" + d.margin.lines[0].id, "PATCH", { projectId }, 403);
});
