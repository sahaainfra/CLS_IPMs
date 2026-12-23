import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
test("An unbudgeted baseline supports missing rates, fallback, safe draft writes and per-line phasing", async () => {
  const maker = await login("kavitha.n"),
    site = await login("kiran.j");
  const projectId = "LVR-A",
    project = { projectId };
  const pack = db
    .prepare(
      "SELECT id,budget_snapshot FROM proj_records WHERE project_id=? AND kind='PACK' AND state='APPROVED' AND budget_snapshot IS NOT NULL",
    )
    .get(projectId);
  const snap = JSON.parse(pack.budget_snapshot);
  const entries = Object.values(snap.itemsByLine);
  const concrete = entries.find((l) => l.rows.length > 1);
  concrete.rows.find((l) => l.resource === "Curing compound").rate_paise = 0;
  entries.find((l) => l !== concrete).rows = [];
  db.prepare("UPDATE proj_records SET budget_snapshot=? WHERE id=?").run(
    JSON.stringify(snap),
    pack.id,
  );
  db.prepare(
    "UPDATE bud_documents SET deleted_at='test' WHERE project_id=? AND kind='BUDGET'",
  ).run(projectId);
  const path = "bud/generate";
  const p = await maker(path + "/preview", "POST", project);
  assert.equal(p.unrated[0].resource, "Curing compound");
  assert.ok(p.lines.some((l) => l.wbs_code && l.category === "OTHER"));
  await maker(path, "POST", project, 422);
  const body = {
    ...project,
    rates: [{ type: "MATERIAL", description: "Curing compound", rate: 18000 }],
  };
  const draft = await maker(path, "POST", body, 200, "one");
  assert.equal(draft.id, (await maker(path, "POST", body, 200, "one")).id);
  const url = "bud/budgets/" + draft.id;
  const d = await maker(url);
  assert.equal(d.state, "DRAFT");
  const edit = "bud/lines/" + d.margin.lines[0].id;
  await maker(edit, "PATCH", { ...project, ratePaise: 1000 }, 422);
  await maker(edit, "PATCH", {
    ...project,
    ratePaise: 1000,
    reason: "Updated quote",
  });
  const input = {
    resource: "Tie wire",
    unit: "kg",
    quantityMilli: 1000,
    ratePaise: 8000,
    wbsCode: "LVR-A.04.002",
    category: "MATERIAL",
  };
  for (const [suffix, data] of [
    ["lines", input],
    ["import", { lines: [input] }],
    ["phasing/generate", { profile: "EVEN" }],
  ]) {
    const b = { ...project, ...data, reason: "Cost of reinforcement" };
    await site(url + "/" + suffix, "POST", b, 403);
    await maker(url + "/" + suffix, "POST", b);
  }
  await maker(
    url + "/phasing/generate",
    "POST",
    { ...project, method: "FROM_SCHEDULE" },
    200,
  );
  const phases = await maker(url + "/phasing");
  assert.equal(phases.reconciled, true);
  assert.ok(phases.months.every((m) => m.profile === "FROM_SCHEDULE"));
  const line = (await maker(url)).margin.lines.find(
    (l) => l.id === d.margin.lines[0].id,
  );
  await maker(edit + "/phasing", "PUT", {
    ...project,
    months: [{ month: phases.months[0].month, amount: line.amount_paise }],
  });
  assert.equal((await maker(url + "/phasing")).reconciled, true);
  await maker(url + "/payment-lags", "PUT", {
    ...project,
    term: "STANDARD",
    days: 45,
    type: "MATERIAL",
  });
  const data = await maker(url + "/cashflow");
  assert.equal(data.input.lags[0].days, 45);
  await maker(url + "/billing-plan", "PUT", {
    ...project,
    rows: data.plan.rows,
  });
});
