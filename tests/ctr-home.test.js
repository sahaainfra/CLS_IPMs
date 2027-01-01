import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import { subcontractRows } from "./helpers/subcontractRows.js";
import { ctrNeeds } from "../src/server/modules/ctr/home.js";
import { board } from "../src/server/modules/updates/close.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
const url = "ctr/sub/home";
const { billed, itemsOf, measured, newOrder, placed, s } = subcontractRows(db);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const home = async (who, projectId = "all", status = 200) =>
  (await as(who))(url + "?projectId=" + projectId, "GET", undefined, status);
const tile = (data, key) => data.tiles.find((x) => x.key === key);
const set = (table, id, fields) => s.save(table, fields, s.find(table, id));
const lvr = placed("WOP-0001"),
  nh = placed("WOP-0002");
// The clock of the test is the day of the demo.
const day = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const from = (n) =>
  new Date(Date.parse(day()) + n * 86400000).toISOString().slice(0, 10);

test("the orders placed before the ERP give the first figures", async () => {
  const data = await home("mahesh.r");
  assert.deepEqual(
    data.tiles.map((x) => x.key),
    [
      "waiting",
      "toSign",
      "unbilledValue",
      "billsWaiting",
      "billsDue",
      "certified",
      "committed",
      "budgetUsed",
      "retention",
      "advances",
      "notes",
      "excess",
      "labour",
      "blocked",
      "holds",
    ],
  );
  assert.deepEqual(tile(data, "committed").values, [527730000, 361230000]);
  assert.deepEqual(tile(data, "retention").values, [79097500, 65948500]);
  assert.deepEqual(tile(data, "advances").values, [52773000, 36123000]);
  assert.equal(tile(data, "certified").value, 0);
  // The labour on site comes with its own prompt: no figure is made up.
  assert.equal(tile(data, "labour").value, null);
  assert.equal(data.comparison.length, 2);
  assert.equal(data.standard.budget, undefined);
});

test("each tile counts its own papers", async () => {
  const [item] = itemsOf(lvr),
    [pile] = itemsOf(nh),
    line = { work_order_item_id: item.id, quantity_milli: 25400 };
  measured(lvr, "JMS-9101", [{ ...line, amount_paise: 15748000 }]);
  measured(lvr, "JMS-9102", [{ ...line, amount_paise: 100 }], {
    state: "TO_SIGN",
  });
  measured(lvr, "JMS-9103", [{ ...line, amount_paise: 100 }], {
    state: "SUBMITTED",
  });
  billed(lvr, "SRA-9101", [{ ...line, amount_paise: 32485000 }], {
    state: "SUBMITTED",
    approved_on: null,
    net_paise: 27336449,
  });
  const paid = billed(
    nh,
    "SRA-9102",
    [
      {
        work_order_item_id: pile.id,
        quantity_milli: 100000,
        amount_paise: 118020000,
      },
    ],
    {
      net_paise: 114420000,
      approved_on: day(),
      due_on: from(29),
      hold_words: "bank change being checked",
    },
  );
  for (const [code, amount_paise] of [
    ["RETENTION", 5901000],
    ["ADVANCE", 11802000],
  ])
    s.save("ctr_bill_adjustments", {
      project_id: nh.project_id,
      bill_id: paid,
      code,
      name: code,
      kind: "DEDUCT",
      amount_paise,
    });
  s.save("ctr_debit_notes", {
    project_id: "LVR-A",
    reference: "SDN-9101",
    work_order_id: lvr.id,
    kind: "REPAIR",
    day: "2026-12-14",
    words: "the beam B14 repair",
    amount_paise: 1860000,
    state: "SENT",
    answer: "DISPUTED",
    answer_words: "Concrete came stiff from your plant",
    answered_at: "2026-12-16T05:00:00.000Z",
  });
  s.save("ctr_debit_notes", {
    project_id: "LVR-A",
    reference: "SDN-9102",
    work_order_id: lvr.id,
    kind: "SAFETY",
    day: "2026-12-15",
    words: "no helmets",
    amount_paise: 100000,
    state: "SENT",
  });
  s.save("ctr_material_accounts", {
    project_id: "LVR-A",
    reference: "SMR-9101",
    work_order_id: lvr.id,
    period_from: "2026-11-01",
    period_to: "2026-11-30",
    recovery_paise: 4698551,
    state: "APPROVED",
  });
  s.save("ctr_retention_releases", {
    project_id: "NH44-B",
    reference: "RTR-9101",
    work_order_id: placed("WOP-0003").id,
    amount_paise: 11240000,
    due_on: from(13),
    state: "DRAFT",
  });
  set("ctr_work_orders", placed("WOP-0003").id, { retention_due_on: from(13) });
  // The guarantees of the demo have fixed days: the others end later than is warned of.
  for (const o of db.prepare("SELECT id FROM ctr_work_orders WHERE guarantee_to IS NOT NULL").all())
    set("ctr_work_orders", o.id, { guarantee_to: from(120) });
  set("ctr_work_orders", nh.id, { guarantee_to: from(72) });
  newOrder(lvr, "WO-9101", [
    {
      wbs_code: "LVR-A.06.003",
      description: "Chasing of walls",
      amount_paise: 24000000,
    },
  ]);
  const data = await home("mahesh.r"),
    of = (key) => tile(data, key);
  assert.equal(of("toSign").value, 2);
  assert.equal(of("unbilledValue").value, 15748000 - 118020000);
  assert.deepEqual(
    [
      of("billsWaiting").value,
      of("billsWaiting").gross,
      of("billsWaiting").net,
    ],
    [1, 32485000, 27336449],
  );
  assert.deepEqual(
    [of("billsDue").value, of("billsDue").net, of("billsDue").due],
    [1, 114420000, from(29)],
  );
  assert.deepEqual([of("billsDue").holds, of("billsDue").note], [1, "On hold"]);
  assert.deepEqual(of("certified").values, [0, 118020000]);
  assert.deepEqual(of("committed").values, [527730000, 243210000]);
  assert.deepEqual(of("retention").values, [79097500, 71849500]);
  assert.equal(of("retention").soon, 11240000);
  assert.deepEqual(of("advances").values, [52773000, 24321000]);
  assert.deepEqual(of("advances").guarantees, [
    { reference: "WOP-0002", to: from(72) },
  ]);
  assert.deepEqual(
    [of("notes").value, of("notes").disputed, of("notes").paise],
    [2, 1, 1860000],
  );
  assert.deepEqual([of("excess").value, of("excess").paise], [1, 4698551]);
  assert.equal(of("blocked").value, 2);
  assert.equal(of("budgetUsed").missing, 2);
  // The same figures as the comparison of the same projects.
  const compare = await (
    await as("mahesh.r")
  )("ctr/budget-comparison?projectId=all");
  assert.equal(of("budgetUsed").value, compare.totals.usedBp);
  assert.equal(
    data.comparison.reduce((n, r) => n + r.billedPaise, 0),
    compare.totals.billedPaise,
  );
});

test("the work list has the words and the decisions name what is asked", async () => {
  const data = await home("mahesh.r"),
    status = Object.fromEntries(data.work.map((r) => [r.reference, r.status]));
  assert.equal(status["SDN-9101"], "Disputed");
  assert.equal(status["SRA-9102"], "On hold");
  assert.equal(status["WO-0006"], "Blocked");
  assert.equal(status["WO-9101"], "Blocked");
  assert.equal(status["JMS-9102"], "To sign");
  const chips = Object.fromEntries(data.chips.map((c) => [c.key, c.count]));
  assert.deepEqual(
    [chips.disputed, chips["on hold"], chips.blocked, chips["to sign"]],
    [1, 1, 2, 1],
  );
  assert.deepEqual(
    data.decisions.map((d) => [d.reference, d.kind, d.amountPaise]),
    [
      ["SDN-9101", "DISPUTED", 1860000],
      ["SRA-9102", "ON_HOLD", 114420000],
    ],
  );
  assert.equal(data.decisions[0].answer, "Concrete came stiff from your plant");
  const month = data.chart.months.at(-1);
  assert.equal(data.chart.months.length, 6);
  assert.equal(month.certified, 118020000);
  assert.equal(month.committed, tile(data, "committed").value);
  const share = data.chart.orders.find((o) => o.reference === "WOP-0002");
  assert.equal(share.certifiedBp, 8329);
});

test("a Site Engineer sees quantities and words only", async () => {
  const data = await home("kiran.j");
  assert.deepEqual(
    data.projects.map((p) => p.code),
    ["LVR-A"],
  );
  assert.equal(tile(data, "unbilledValue"), undefined);
  assert.equal(tile(data, "unbilled").value, 1);
  for (const key of ["committed", "retention", "billsDue", "budgetUsed"])
    assert.equal(tile(data, key), undefined, key);
  assert.equal(data.chart, null);
  // Not a paisa anywhere in the answer.
  const keys = [];
  JSON.stringify(data, (k, v) => {
    if (/paise$/i.test(k) && v != null) keys.push(k);
    return v;
  });
  assert.deepEqual(keys, []);
});

test("scope and rights of the dashboard", async () => {
  await home("kavitha.n", "all", 403);
  await home("pavan.r", "NH44-B", 403);
  const one = await home("pavan.r");
  assert.deepEqual(
    one.available.map((p) => p.code),
    ["LVR-A"],
  );
  assert.ok(one.work.every((r) => r.project === "LVR-A"));
});

test("Spend this month counts approved work orders and never one of before the ERP", async () => {
  const spend = async () =>
    (await (await as("mahesh.r"))("ui/home")).totals.spendThisMonth;
  const before = await spend(),
    order = db
      .prepare("SELECT id FROM ctr_work_orders WHERE reference='WO-9101'")
      .get();
  set("ctr_work_orders", order.id, { state: "SUBMITTED" });
  assert.equal(await spend(), before);
  set("ctr_work_orders", order.id, { state: "APPROVED", approved_on: day() });
  assert.equal(await spend(), before + 24000000);
  set("ctr_work_orders", order.id, { approved_on: "2026-01-05" });
  assert.equal(await spend(), before);
  set("ctr_work_orders", nh.id, { approved_on: day() });
  assert.equal(await spend(), before);
  // An approved change counts in its own month, on an older order too.
  const change = (id, work_order_id, change_paise, decided_on) =>
    db
      .prepare(
        "INSERT INTO ctr_wo_revisions(id,company_id,project_id,created_at,created_by,updated_at,updated_by,work_order_id,rev_no,kind,state,reason,reason_type,route,data,change_paise,decided_on) SELECT ?,company_id,project_id,created_at,created_by,updated_at,updated_by,id,90,'AMEND','APPROVED','More rock','OTHER','CTR_WO','{}',?,? FROM ctr_work_orders WHERE id=?",
      )
      .run(id, change_paise, decided_on, work_order_id);
  change("spend-1", nh.id, 700000, day());
  assert.equal(await spend(), before + 700000);
  change("spend-2", order.id, 4000000, "2026-01-20");
  assert.equal(await spend(), before + 700000);
  set("ctr_work_orders", order.id, { approved_on: day() });
  assert.equal(await spend(), before + 700000 + 20000000);
  db.prepare("DELETE FROM ctr_wo_revisions WHERE id LIKE 'spend-%'").run();
  set("ctr_work_orders", order.id, { state: "DRAFT", approved_on: null });
});

test("what needs a person", () => {
  const needs = (who, project = "LVR-A") =>
    ctrNeeds(withCtr(deps), actor(who), project).map((n) => n.title);
  db.prepare(
    "UPDATE ctr_measurements SET updated_at='2026-01-01T00:00:00.000Z' WHERE reference='JMS-9102'",
  ).run();
  assert.deepEqual(needs("kiran.j"), ["JMS-9102 · Not signed for a day"]);
  assert.deepEqual(needs("pavan.r"), ["JMS-9101 · Checked and not billed"]);
  assert.deepEqual(needs("lakshmi.v", "NH44-B"), [
    "WOP-0003 · Defect period ending",
    "SRA-9102 · The payment is on hold",
  ]);
  assert.deepEqual(needs("ramesh.p"), ["SDN-9101 · Disputed debit note"]);
  assert.deepEqual(needs("kavitha.n"), []);
});

test("the month close waits for open papers and tells the superior", async () => {
  const close = (day) =>
    board(
      { ...withCtr(deps), clock: () => Date.parse(day + "T06:00Z") },
      actor("mahesh.r"),
      { projectId: "LVR-A", period: "2026-12" },
    ).rows.filter((r) => r.code.startsWith("ctr."));
  const rows = Object.fromEntries(close("2027-01-04").map((r) => [r.code, r]));
  assert.deepEqual(rows["ctr.measurements"].checks.lines, [
    "JMS-9102 · Not checked",
    "JMS-9103 · Not checked",
  ]);
  assert.deepEqual(rows["ctr.bills"].checks.lines, [
    "SRA-9101 · Waiting for a decision",
  ]);
  assert.notEqual(rows["ctr.bills"].state, "Final");
  const block = (await home("pavan.r", "LVR-A")).standard.close;
  assert.ok(block.lines.includes("SRA-9101 · Waiting for a decision"));
  const late = close("2027-01-06").find((r) => r.code === "ctr.bills");
  assert.equal(late.state, "Late");
  assert.ok(late.alerts.some((a) => a.stage === "Superior"));
});
test("the menu has one entry and the launchpad counts the module", async () => {
  const mahesh = await as("mahesh.r");
  const { modules } = await mahesh("ui/launchpad");
  assert.ok(modules.some((m) => m.path === "/ctr/sub" && m.open > 0));
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM ui_navigation_entries WHERE id='/contracts'",
      )
      .get().n,
    0,
  );
});
