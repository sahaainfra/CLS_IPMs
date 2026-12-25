import test from "node:test";
import assert from "node:assert/strict";
import { asideIndents } from "./helpers/asideIndents.js";
import { login, db, actor } from "./helpers/catchup.js";
import { procHome, procNeeds } from "../src/server/modules/proc/home.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { store, today } from "../src/server/modules/updates/store.js";
import { uiHome } from "../src/server/modules/ui/home.js";
import { board } from "../src/server/modules/updates/close.js";
const clock = () => Date.parse("2026-12-18T06:00Z");
const deps = withBudget(
  withProc({ db, clock, config: { mode: "test", demo: true } }),
);
// The plans of the demo have their own test. Here every row is a fixture.
asideIndents(db);
db.exec("UPDATE proc_purchase_plans SET deleted_at='2026-12-18'");
const lake = "LVR-A",
  bridge = "NH44-B";
const of = (who, project = "all") => procHome(deps, actor(who), project);
const values = (home) =>
  Object.fromEntries(home.tiles.map((t) => [t.key, t.value]));
// The documents of the demo story, until their own prompts seed them.
function fixtures() {
  const s = store(deps, actor("rajesh.b")),
    vendor = db
      .prepare("SELECT vendor_id v FROM proc_orders WHERE reference='OPN-0001'")
      .get().v,
    line = db
      .prepare(
        "SELECT * FROM proc_order_lines WHERE wbs_code='LVR-A.04.002' AND deleted_at IS NULL",
      )
      .get();
  const indent = (project_id, reference, who, more = {}) => {
    const id = s.save("proc_indents", {
      project_id,
      reference,
      raised_by: actor(who).userId,
      need_by: "2027-01-10",
      purpose: "Slabs " + reference,
    });
    s.save("proc_indent_lines", {
      project_id,
      indent_id: id,
      wbs_code: line.wbs_code,
      item_id: line.item_id,
      quantity_milli: 24800,
      unit: "MT",
      amount_paise: 1000,
      gate_result: "Blocked",
      gate_words: "Over budget: blocked",
      ...more,
    });
    return id;
  };
  indent(lake, "MR-0204", "kiran.j");
  indent(lake, "MR-0205", "sunil.t");
  indent(bridge, "MR-0207", "gopal.k", {
    item_id: null,
    description: "Bearing",
    gate_result: null,
    gate_words: null,
  });
  const order = (project_id, reference, state, more = {}, dates = [], gate) => {
    const id = s.save("proc_orders", {
      project_id,
      reference,
      type: "PO",
      vendor_id: vendor,
      route: "PROC_ORDER",
      state,
      ...more,
    });
    const order_line_id = s.save("proc_order_lines", {
      project_id,
      order_id: id,
      wbs_code: line.wbs_code,
      item_id: line.item_id,
      quantity_milli: 22000,
      unit: "MT",
      rate_paise: 6990000,
      taxable_paise: 153780000,
      ...gate,
    });
    for (const due_on of dates)
      s.save("proc_order_schedules", {
        project_id,
        order_line_id,
        due_on,
        quantity_milli: 1000,
      });
    return id;
  };
  const approved = (on, paise) => ({ approved_on: on, approved_paise: paise });
  order(lake, "PO-0398", "ISSUED", approved("2026-12-02", 162400000), [
    "2026-12-19",
    "2026-12-26",
    "2027-01-20",
  ]);
  order(lake, "PO-0412", "APPROVED", approved("2026-12-17", 395520000));
  order(bridge, "SO-0009", "APPROVED", {
    ...approved("2026-11-30", 48000000),
    type: "SERVICE",
  });
  order(lake, "PO-0415", "DRAFT", {}, [], {
    gate_result: "Blocked",
    gate_words: "Waiting for a revision",
  });
  order(bridge, "HO-0021", "SUBMITTED", { type: "HIRE" });
  const rfq_id = s.save("proc_rfqs", {
    project_id: bridge,
    reference: "RFQ-0034",
  });
  s.save("proc_comparisons", {
    project_id: bridge,
    reference: "CS-0021",
    rfq_id,
    state: "SUBMITTED",
  });
  const plan_id = s.save("proc_purchase_plans", {
    project_id: lake,
    reference: "PPL-0009",
    month: "2027-01",
    state: "APPROVED",
  });
  for (const [order_by, budget_line_id] of [
    ["2026-12-25", line.budget_line_id],
    ["2026-12-26", null],
  ])
    s.save("proc_purchase_plan_lines", {
      project_id: lake,
      plan_id,
      budget_line_id,
      wbs_code: line.wbs_code,
      quantity_milli: 1000,
      unit: "MT",
      need_by: "2027-01-05",
      order_by,
    });
}
test("every tile counts its own rows in the chosen projects", () => {
  const before = values(of("rajesh.b"));
  // Only the 12 tonnes of OPN-0002 are late, and it is not spend.
  assert.deepEqual(before, {
    indents: 0,
    blocked: 0,
    comparisons: 0,
    orders: 0,
    spend: 0,
    due: 0,
    late: 1,
    orderBy: 0,
  });
  fixtures();
  assert.deepEqual(values(of("rajesh.b", lake)), {
    indents: 2,
    blocked: 3,
    comparisons: 0,
    orders: 0,
    spend: 557920000,
    due: 2,
    late: 0,
    orderBy: 1,
  });
  assert.deepEqual(values(of("rajesh.b", bridge)), {
    indents: 1,
    blocked: 0,
    comparisons: 1,
    orders: 1,
    spend: 0,
    due: 0,
    late: 1,
    orderBy: 0,
  });
  const both = of("rajesh.b");
  assert.equal(values(both).blocked, 3);
  assert.deepEqual(both.tiles.find((t) => t.key === "indents").values, [2, 1]);
  assert.deepEqual(
    Object.fromEntries(both.chips.map((c) => [c.key, c.count])),
    {
      all: 5,
      blocked: 3,
      "waiting with me": 0,
      waiting: 1,
      "sent back": 0,
      late: 1,
    },
  );
});
test("a stopped line names the budget revision that would release it", () => {
  const { releases } = of("rajesh.b", lake);
  assert.deepEqual(
    releases.map((r) => [r.reference, r.inForce, r.with, r.documents]),
    [["BUD-0011 · Rev 1", "BUD-0007 · Rev 0", "Mahesh R", ["PO-0415"]]],
  );
});
test("the chart has six months of orders and three of plans", () => {
  const { chart } = of("rajesh.b", lake);
  assert.equal(chart.data.length, 9);
  assert.deepEqual(chart.data[5], ["2026-12", 557920000]);
  assert.deepEqual(chart.planned, ["2027-01", "2027-02", "2027-03"]);
  // One tonne of the plan at the budget rate.
  assert.deepEqual(chart.data[6], ["2027-01", 6695000]);
  assert.deepEqual(of("rajesh.b", bridge).chart.data[4], ["2026-11", 48000000]);
});
test("a site engineer sees the indents they raised and no order", () => {
  const home = of("kiran.j", lake);
  assert.deepEqual(values(home), { indents: 1, blocked: 1 });
  assert.deepEqual(
    home.work.map((r) => r.reference),
    ["MR-0204"],
  );
  assert.equal(home.chart, null);
  assert.deepEqual(home.compare, []);
  assert.throws(() => of("kiran.j", bridge), { status: 403 });
});
test("the budget comparison needs the budget right", () => {
  assert.deepEqual(of("rajesh.b").compare, []);
  const material = of("ramesh.p", lake).compare.find(
    (r) => r.code === "MATERIAL",
  );
  assert.equal(material.committed, 14_18_00_100_00);
});
test("Spend this month on the home page leaves out opening orders", () => {
  const home = uiHome(deps),
    totals = (who, project) => home(actor(who), project).totals;
  assert.equal(totals("mahesh.r", "all").spendThisMonth, 557920000);
  assert.equal(totals("mahesh.r", "all").spendReason, undefined);
  // The one order of NH-44 was approved in November.
  assert.equal(totals("mahesh.r", bridge).spendThisMonth, 0);
  const site = home(actor("kiran.j"), lake);
  assert.equal(site.totals.spendThisMonth, null);
});
test("needs-you has the stopped indent and the late delivery", () => {
  const needs = (who, project) =>
    procNeeds(deps, actor(who), project).map((r) => r.title);
  assert.deepEqual(needs("kiran.j", lake), ["MR-0204"]);
  assert.deepEqual(needs("anand.k", bridge), ["OPN-0002 · Late delivery"]);
  assert.deepEqual(needs("venkat.s", bridge), []);
  const s = store(deps, actor("anand.k")),
    order = db
      .prepare("SELECT id FROM proc_orders WHERE reference='OPN-0002'")
      .get().id;
  s.save("proc_followups", {
    project_id: bridge,
    order_id: order,
    followed_on: today(deps),
    followed_by: s.me,
    note: "Vendor called",
  });
  assert.deepEqual(needs("anand.k", bridge), []);
});
test("the month close of Procurement waits for decisions and tells the superior", () => {
  const close = (day) =>
    board(
      { ...deps, clock: () => Date.parse(day + "T06:00Z") },
      actor("rajesh.b"),
      { projectId: bridge, period: "2026-12" },
    ).rows.filter((r) => r.code.startsWith("proc."));
  const pending = Object.fromEntries(
    close("2027-01-04").map((r) => [r.code, r]),
  );
  assert.deepEqual(
    pending["proc.orders"].checks.lines.map((l) => l.split(" ")[0]).sort(),
    ["CS-0021", "HO-0021"],
  );
  assert.deepEqual(pending["proc.deliveries"].checks.lines, []);
  const block = of("rajesh.b", bridge).standard.close;
  assert.equal(block.lines.length > 0, true);
  const late = close("2027-01-06").find((r) => r.code === "proc.orders");
  assert.equal(late.state, "Late");
  assert.ok(late.alerts.some((a) => a.stage === "Superior"));
});
test("the route answers with the right and refuses without it", async () => {
  const data = await (await login("rajesh.b"))("proc/home?projectId=LVR-A");
  assert.equal(data.module, "proc");
  assert.ok(data.standard);
  await (
    await login("raju.k")
  )("proc/home", "GET", undefined, 403);
  const { modules } = await (await login("rajesh.b"))("ui/launchpad");
  assert.ok(modules.some((m) => m.path === "/proc" && m.open > 0));
});
