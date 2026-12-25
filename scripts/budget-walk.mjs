import assert from "node:assert/strict";
import { seedBudRows } from "../seeds/demo/bud.js";
export async function budgetWalk(login, db, config) {
  const maker = await login("kavitha.n"),
    control = await login("sravani.t"),
    pm = await login("venkat.s"),
    fin = await login("lakshmi.v"),
    pd = await login("mahesh.r"),
    dir = await login("ravi.s");
  const n = { projectId: "NH44-B" },
    l = { projectId: "LVR-A" };
  const step = (api, p, comment) =>
    api("workflow/tasks/" + p.taskId + "/act", {
      action: comment ? "return" : "approve",
      comment: comment || "Approved after review",
    });
  assert.equal((await maker("bud/generate/preview", n)).unrated.length, 0);
  const draft = await maker("bud/generate", n),
    path = "bud/budgets/" + draft.id;
  const phase = async () => {
    await maker(path + "/phasing/generate", { ...n, profile: "SCURVE" });
    assert.ok((await maker(path + "/phasing")).reconciled);
  };
  await phase();
  const { month, cumulative } = (await maker(path + "/cashflow")).plan.lowest;
  console.log("NH-44 trough", month, cumulative, "paise");
  const pile = async () =>
    (await maker(path + "/views?by=wbs")).tree["NH44-B.03.002"];
  // The sale of the piles covers the concrete. The labour of the subcontractor,
  // ₹1,62,00,000.00, stands on the same node and takes it below cost.
  const labour = 1620000000;
  assert.equal((await pile()).word, "Loss");
  let p = await maker(path + "/submit", n);
  for (const a of [control, pm]) p = await step(a, p);
  await step(fin, p, "Add the rate basis for the pile concrete");
  assert.equal((await maker(path)).state, "RETURNED");
  await maker(path + "/reopen", n);
  const line = (await maker(path)).margin.lines.find(
    (r) => r.wbs_code === "NH44-B.03.002" && r.category === "PLANT_CONCRETE",
  );
  await maker(path + "/adjust", {
    ...n,
    reason: "Pile concrete rate from approved pack",
    lines: [{ id: line.id, ratePaise: line.rate_paise }],
  });
  await phase();
  p = await maker(path + "/submit", n);
  assert.equal(p.cycle, 2);
  for (const a of [control, pm, fin, pd, dir]) p = await step(a, p);
  assert.equal(p.status, "APPROVED");
  seedBudRows(db, { ...config, baselineOnly: false });
  const lines = (await maker(path)).margin.lines;
  const draw = {
    ...n,
    from: lines.find((x) => x.category === "CONTINGENCY").id,
    to: line.id,
    amountPaise: 350000000,
    kind: "DRAWDOWN",
    reasonType: "RISK_REALISED",
    reason: "Pile liner extra length",
  };
  assert.equal((await maker("bud/changes/preview", draw)).approvers.length, 3);
  const d = await maker("bud/changes", draw);
  p = await maker("bud/documents/" + d.id + "/submit", n);
  for (const a of [pm, fin, pd]) p = await step(a, p);
  assert.equal((await maker(path + "/margin")).contingency, 1040000000);
  // The load test of ₹19,20,000.00 is on this node too, so ₹35,00,000.00 more
  // takes the cost above the sale of ₹2,35,66,400.00.
  const spent = await pile();
  assert.deepEqual([spent.margin, spent.word], [-162306400 - labour, "Loss"]);
  const check = (wbsCode, amountPaise, item) =>
    maker("bud/check", {
      ...l,
      stage: item ? "PR" : "PO",
      wbsCode,
      amountPaise,
      item,
    });
  assert.ok((await check("LVR-A.03.004", 12000000000)).blocked);
  // The steel alone: the labour of the subcontractor has its own line.
  const steel = () =>
    check("LVR-A.04.002", 14800000000, "TMT Fe550D · Reinforcement");
  assert.ok((await steel()).waiting);
  const item = "APP waterproofing membrane 4 mm",
    wbsCode = "LVR-A.05.007";
  assert.equal((await check(wbsCode, 49580000, item)).reasonType, "NEW_ITEM");
  const home = async () => (await maker("bud/home?projectId=LVR-A")).stats[0];
  const first = await home();
  assert.equal(first.cost, 131400000000);
  const rev = first.revision;
  assert.equal(rev.total, 132599800000);
  const original = (await maker("bud/budgets?projectId=LVR-A")).rows.find(
    (x) => x.revision === 0,
  );
  const ref = "bud/budgets/" + original.id;
  const wbs = "LVR-A.03.004";
  const totals = async () => (await maker("bud/ledger?projectId=LVR-A")).rows;
  assert.equal((await maker(ref + "/margin")).withGst, 174640000000);
  assert.equal(
    (await control("proj/projects/LVR-A/terms")).gstPaise,
    26640000000,
  );
  assert.equal(
    (await maker("bud/reports/summary?projectId=LVR-A")).totals.cost,
    first.cost,
  );
  const slab = (await maker(ref + "/views?by=wbs")).tree[wbs];
  assert.equal(slab.cost, 11714680800);
  assert.equal((await totals()).find((x) => x.code === wbs).budget, slab.cost);
  assert.equal((await maker("bud/home?projectId=LVR-A")).pct, 12.19);
  assert.equal(rev.pct, 11.38);
  const budget = (await maker("bud/budgets?projectId=LVR-A")).rows.find(
    (x) => x.revision === 1,
  );
  assert.equal(budget.reference, "BUD-0011");
  const url = "bud/budgets/" + budget.id;
  await step(dir, await step(pd, (await pd(url)).protocol));
  assert.equal((await home()).cost, rev.total);
  assert.equal(
    (await totals()).reduce((sum, x) => sum + x.budget, 0),
    rev.total,
  );
  assert.equal((await steel()).result, "Within budget");
  const reason = "New item: waterproofing",
    next = await maker(url + "/amend", {
      ...l,
      reason,
      reasonType: "NEW_ITEM",
    });
  assert.equal(next.revision, 2);
  assert.equal(next.reference, "BUD-0012");
  const base = "bud/budgets/" + next.id;
  await maker(base + "/lines", {
    ...l,
    wbsCode,
    resource: item,
    unit: "m²",
    category: "MATERIAL",
    ratePaise: 26800,
    quantityMilli: 1850000,
    reason,
  });
  await maker(base + "/phasing/generate", { ...l, profile: "SCURVE" });
  await maker(base + "/submit", l);
  assert.ok((await check(wbsCode, 49580000, item)).waiting);
  console.log(
    "PASS NH-44 two cycles, drawdown and Lakeview gate through Rev 2",
  );
}
