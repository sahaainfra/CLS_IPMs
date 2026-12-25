import test from "node:test";
import assert from "node:assert/strict";
import { asideIndents } from "./helpers/asideIndents.js";
import { login, db, actor } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withPlan } from "../src/server/modules/plan/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  listPlans,
  onePlan,
  regateProject,
} from "../src/server/modules/proc/plans.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
const clock = () => Date.parse("2026-12-18T06:00Z");
const deps = withProc(
  withPlan(withBudget({ db, clock, config: { mode: "test", demo: true } })),
);
const lake = "LVR-A",
  bridge = "NH44-B";
const plan = (who, reference) => onePlan(deps, actor(who), reference);
const short = (p) =>
  p.lines.map((l) => [l.item, l.orderBy, l.gateWords, l.label]);
// An approved material plan of a month, as Step 13 leaves it.
function materialPlan(projectId, month, code, quantity_milli) {
  const s = store(deps, actor("sravani.t")),
    r = db
      .prepare(
        "SELECT r.*,a.schedule_id,a.wbs_code FROM plan_resources r JOIN plan_activities a ON a.id=r.activity_id WHERE a.project_id=? AND a.code=?",
      )
      .get(projectId, code);
  const id = s.save("plan_material_plans", {
    project_id: projectId,
    month,
    schedule_id: r.schedule_id,
    schedule_revision: 0,
    reference: "MP/" + projectId + "/" + month + "/1",
    state: "APPROVED",
  });
  s.save("plan_material_lines", {
    project_id: projectId,
    plan_id: id,
    wbs_code: r.wbs_code,
    item: r.item,
    quantity_milli,
    unit: r.unit,
    amount_paise: 0,
    balance_paise: 0,
    gate_detail: "{}",
  });
}
test("the demo plans show what their indents say", () => {
  const states = (reference) =>
    plan("rajesh.b", reference).lines.map((l) => [
      l.label,
      l.indents.map((i) => i.reference).join(),
    ]);
  assert.deepEqual(states("PPL-0005"), [
    ["Ordered", "MR-0198"],
    ["Blocked", "MR-0203,MR-0204"],
    // The waiting Rev 1 of PO-0398 took this line.
    ["Ordered", ""],
    ["To indent", ""],
    ["Not in budget", "MR-0205"],
  ]);
  assert.deepEqual(states("PPL-0006"), [
    ["Indented", "MR-0210"],
    ["To indent", ""],
    ["Waiting for item code", "MR-0207"],
    ["Ordered", ""],
  ]);
  const membrane = plan("sravani.t", "PPL-0005").lines[4];
  assert.equal(membrane.revision.reasonType, "NEW_ITEM");
  assert.ok(membrane.revision.canAmend);
});
test("the material plan of Planning says how far buying is", async () => {
  const mahesh = await login("mahesh.r"),
    buying = async (month) =>
      (
        await mahesh("plan/material-plan?projectId=" + lake + "&month=" + month)
      ).rows.map((r) => [r.item, r.buying]);
  assert.deepEqual(await buying("2027-01"), [
    ["Concrete M30 from own plant BP-1", null],
    ["TMT Fe550D · Reinforcement", "Blocked"],
    ["APP waterproofing membrane 4 mm", "Not in budget"],
  ]);
  db.exec("SAVEPOINT bought");
  db.exec(
    "UPDATE proc_purchase_plan_lines SET state='INDENTED' WHERE wbs_code='LVR-A.04.002'",
  );
  assert.equal((await buying("2027-01"))[1][1], "Indented");
  db.exec("ROLLBACK TO bought; RELEASE bought");
});
test("before any indent the demo plans have order-by dates and gate words", () => {
  asideIndents(db);
  for (const projectId of [lake, bridge]) {
    const a = actor("rajesh.b");
    regateProject({ deps, actor: a, s: store(deps, a), projectId });
  }
  const a = plan("rajesh.b", "PPL-0005");
  assert.equal(a.label, "Approved");
  assert.deepEqual(short(a), [
    ["Cement", "2026-12-21", "Within budget · Rev 0", "To indent"],
    [
      "TMT Fe550D · Reinforcement",
      "2026-12-27",
      "Over budget: blocked · 22.000 MT left in Rev 0",
      "Blocked",
    ],
    ["20 mm aggregate", "2026-12-26", "Within budget · Rev 0", "To indent"],
    ["M-sand", "2026-12-25", "Within budget · Rev 0", "To indent"],
    [
      "APP waterproofing membrane 4 mm",
      "2027-01-04",
      "Not in the approved budget · APP waterproofing membrane 4 mm is not in Rev 0",
      "Not in budget",
    ],
  ]);
  const b = plan("rajesh.b", "PPL-0006");
  assert.deepEqual(b.waitingWith, ["Venkat S"]);
  assert.deepEqual(
    b.lines.map((l) => [l.label, l.leadDays]),
    [
      ["To indent", 10],
      ["To indent", 14],
      ["Waiting for item code", 45],
      ["To indent", 7],
    ],
  );
  assert.equal(b.lines[2].gateWords, null);
  const rows = listPlans(deps, actor("rajesh.b")).rows;
  assert.deepEqual(
    rows.map((r) => [r.reference, r.lines, r.toIndent, r.blocked, r.ordered]),
    [
      ["PPL-0006", 4, 3, 0, 0],
      ["PPL-0005", 5, 3, 2, 0],
    ],
  );
});
test("the way out of a stopped line goes to the budget revision", () => {
  const [, tmt, , , membrane] = plan("sravani.t", "PPL-0005").lines;
  assert.equal(tmt.revision.reasonType, "QUANTITY_CHANGE");
  assert.equal(membrane.revision.reasonType, "NEW_ITEM");
  assert.equal(membrane.revision.canAmend, true);
  // A buyer reads the words but cannot start a budget revision.
  assert.equal(plan("rajesh.b", "PPL-0005").lines[4].revision.canAmend, false);
});
test("material quantities of the budget in force", async () => {
  const buyer = await login("rajesh.b");
  const data = await buyer("bud/material-quantities?projectId=LVR-A");
  const tmt = data.rows.find((r) => r.wbsCode === "LVR-A.04.002");
  assert.equal(data.revision, 0);
  assert.deepEqual(
    [tmt.budgetMilli, tmt.committedMilli, tmt.leftMilli, tmt.ratePaise],
    [2140000, 2118000, 22000, 6695000],
  );
  await (
    await login("kiran.j")
  )("bud/material-quantities?projectId=LVR-A", "GET", undefined, 403);
});
test("a plan is made from the approved material plan of its month", async () => {
  const buyer = await login("anand.k"),
    path = "proc/purchase-plans";
  const make = (month, status = 201, more = {}) =>
    buyer(
      path + "/generate",
      "POST",
      { projectId: bridge, month, ...more },
      status,
    );
  await make("2027-01", 409);
  await make("2027-02", 422);
  await make("February", 422);
  materialPlan(bridge, "2027-02", "NH44-B.04.001-P8", 192000);
  // The pier is cast before February, so the month's first day is the need-by date.
  const made = await make("2027-02");
  assert.equal(made.reference, "PPL-0007");
  assert.equal(made.lines.length, 1);
  assert.deepEqual(
    [made.lines[0].quantityMilli, made.lines[0].needBy, made.lines[0].label],
    [192000, "2027-02-01", "Waiting for item code"],
  );
  assert.ok(made.materialPlan);
  // A second open plan of the month is refused.
  await make("2027-02", 409);
  // The buyer adds a line that the material plan does not have.
  const more = await buyer(
    path + "/" + made.id + "/lines",
    "POST",
    {
      wbsCode: "NH44-B.02",
      itemCode: "ITM-04105",
      quantityMilli: 60000,
      needBy: "2027-02-20",
      category: "STL",
    },
    201,
  );
  const line = more.lines[1];
  assert.deepEqual([line.orderBy, line.label], ["2027-02-10", "To indent"]);
  // More than the 69.400 MT that are left is stopped at once.
  const change = (body, status = 200) =>
    buyer(
      path + "/" + made.id + "/lines/" + line.id,
      "PATCH",
      { version: line.version, ...body },
      status,
    );
  await change({ quantityMilli: 0 }, 422);
  const over = await change({ quantityMilli: 80000, needBy: "2027-02-18" });
  assert.deepEqual(
    [over.lines[1].gateWords, over.lines[1].orderBy],
    ["Over budget: blocked · 69.400 MT left in Rev 0", "2027-02-08"],
  );
  await change({ quantityMilli: 1000 }, 409);
  const sent = await buyer(path + "/" + made.id + "/submit", "POST", {}, 202);
  assert.deepEqual(sent.waitingWith, ["Rajesh B"]);
  await buyer(path + "/" + made.id + "/submit", "POST", {}, 409);
});
test("a line becomes one draft indent", async () => {
  const buyer = await login("anand.k"),
    { id, lines } = plan("anand.k", "PPL-0006");
  const path = `proc/purchase-plans/${id}/lines/${lines[0].id}/indent`;
  const made = await buyer(path, "POST", {}, 201);
  assert.match(made.reference, /^MR-\d{4}$/);
  const line = plan("anand.k", "PPL-0006").lines[0];
  assert.deepEqual(
    [line.label, line.indents[0].reference],
    ["Indented", made.reference],
  );
  const saved = db
    .prepare("SELECT * FROM proc_indent_lines WHERE indent_id=?")
    .get(made.id);
  // 46.080 MT at the budget rate of ₹63,500.
  assert.equal(saved.amount_paise, 292608000);
  await buyer(path, "POST", {}, 409);
});
test("rights and projects", async () => {
  const { id } = plan("rajesh.b", "PPL-0006");
  // The In-charge of Lakeview has no right on the other project.
  const lakeview = await login("sunil.t");
  await lakeview("proc/purchase-plans/" + id, "GET", undefined, 403);
  assert.deepEqual(
    (await lakeview("proc/purchase-plans")).rows.map((r) => r.project),
    [lake],
  );
  const reader = await login("venkat.s");
  assert.equal((await reader("proc/purchase-plans/" + id)).canEdit, false);
  await reader(
    "proc/purchase-plans/generate",
    "POST",
    { projectId: bridge, month: "2027-03", empty: true },
    403,
  );
  await (
    await login("kiran.j")
  )("proc/purchase-plans", "GET", undefined, 403);
});
test("an approved budget revision asks the budget again", () => {
  // Rev 1 with 2,200 MT instead of 2,140 MT.
  const rev = db
    .prepare(
      "SELECT * FROM bud_documents WHERE project_id=? AND kind='BUDGET' AND state='SUBMITTED'",
    )
    .get(lake);
  db.prepare(
    "UPDATE bud_lines SET quantity_milli=2200000,amount_paise=amount_paise+60*rate_paise WHERE budget_id=? AND wbs_code='LVR-A.04.002'",
  ).run(rev.id);
  const flow = workflow(deps),
    tmt = () => plan("rajesh.b", "PPL-0005").lines[1];
  assert.equal(tmt().label, "Blocked");
  for (const who of ["mahesh.r", "ravi.s"]) {
    const { taskId } = flow.protocol(actor(who), {
      docType: "BUD_BUDGET",
      docId: rev.id,
    });
    flow.transition(
      actor(who),
      taskId,
      "act",
      { action: "approve", comment: "More steel for the slabs" },
      "rev-" + who,
    );
  }
  assert.deepEqual(
    [tmt().label, tmt().gateWords],
    ["To indent", "Within budget · Rev 1"],
  );
});
