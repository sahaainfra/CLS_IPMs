import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withMdm } from "../src/server/modules/mdm/service.js";
import { withPlan } from "../src/server/modules/plan/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  createIndent,
  listIndents,
  oneIndent,
  splitIndent,
  submitIndent,
} from "../src/server/modules/proc/indents.js";
import { onePlan } from "../src/server/modules/proc/plans.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const deps = withProc(
  withPlan(
    withBudget(
      withMdm({
        db,
        clock: () => Date.parse("2026-12-18T06:00Z"),
        config: { mode: "test", demo: true },
      }),
    ),
  ),
);
const lake = "LVR-A",
  bridge = "NH44-B",
  path = "proc/indents";
const indent = (who, reference) => oneIndent(deps, actor(who), reference);
const flow = workflow(deps);
let n = 0;
const act = (who, docId, body, docType = "PROC_INDENT") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType, docId }).taskId,
    "act",
    typeof body === "string" ? { action: body, comment: "Checked" } : body,
    "act-" + n++,
  );
const code = (name) =>
  db.prepare("SELECT code FROM mdm_items WHERE name=? AND in_use=1").get(name)
    .code;
const sand = (quantityMilli = 1000, more = {}) => ({
  projectId: lake,
  needBy: "2027-02-01",
  purpose: "Plaster of the podium",
  lines: [{ wbsCode: "LVR-A.01", itemCode: code("M-sand"), quantityMilli }],
  ...more,
});
test("the seven demo indents have their figures and words", () => {
  const { rows } = listIndents(deps, actor("rajesh.b"), {});
  assert.deepEqual(
    rows.map((r) => [r.reference, r.label, r.amountPaise, r.gateWords]),
    [
      ["MR-0210", "Approved", 292608000, "Within budget · Rev 0"],
      ["MR-0207", "Waiting for item code", 0, "Waiting for the item code"],
      [
        "MR-0205",
        "Blocked",
        38480000,
        "Not in the approved budget · APP waterproofing membrane 4 mm is not in Rev 0",
      ],
      [
        "MR-0204",
        "Blocked",
        166036000,
        "Over budget: blocked · 0.000 MT left in Rev 0",
      ],
      ["MR-0203", "Approved", 147290000, "Within budget · Rev 0"],
      ["MR-0198", "Approved", 448000000, "Within budget · Rev 0"],
      ["MR-0181", "Approved", 165760000, "Within budget · Rev 0"],
    ],
  );
  const after = (reference) => {
    const [l] = indent("rajesh.b", reference).lines;
    return [l.leftAfterMilli, l.leftAfterPaise];
  };
  assert.deepEqual(after("MR-0203"), [0, 0]);
  assert.deepEqual(after("MR-0210"), [23320, 175452000]);
  const bearing = indent("rajesh.b", "MR-0207").lines[0];
  assert.equal(bearing.request.code, "BRG-00012");
  assert.equal(bearing.request.with, "Gopal R");
  // Project controls may start the revision that each stopped line needs.
  const revise = (reference) =>
    indent("sravani.t", reference).lines[0].revision;
  assert.equal(revise("MR-0205").reasonType, "NEW_ITEM");
  assert.equal(revise("MR-0204").reasonType, "QUANTITY_CHANGE");
  assert.equal(revise("MR-0204").open.revision, 1);
  assert.ok(revise("MR-0204").canAmend);
  assert.equal(indent("kiran.j", "MR-0204").lines[0].revision.canAmend, false);
  const log = flow.protocol(actor("rajesh.b"), {
    docType: "PROC_INDENT",
    docId: indent("rajesh.b", "MR-0210").id,
  });
  assert.equal(log.cycle, 2);
  assert.ok(
    log.history.some((h) => h.remark === "Split P7 and P8 by delivery date"),
  );
});
test("the four answers of the budget decide the submit", async () => {
  const kiran = await login("kiran.j");
  const made = await kiran(path, "POST", sand(), 201);
  assert.deepEqual([made.label, made.canSubmit], ["Draft", true]);
  const sent = await kiran(path + "/" + made.id + "/submit", "POST", {}, 202);
  assert.deepEqual([sent.label, sent.waitingWith], ["Waiting", ["Ramesh P"]]);
  await kiran(path + "/" + made.id + "/submit", "POST", {}, 409);
  const refused = async (id, message) => {
    await kiran(path + "/" + id + "/submit", "POST", {}, 409);
    assert.throws(() => submitIndent(deps, actor("kiran.j"), id, "no-" + id), {
      status: 409,
      message,
    });
  };
  await refused(
    indent("kiran.j", "MR-0204").id,
    "TMT Fe550D · Reinforcement · Over budget: blocked · 0.000 MT left in Rev 0",
  );
  const missing = await kiran(
    path,
    "POST",
    sand(1000, {
      lines: [
        {
          wbsCode: "LVR-A.05.007",
          itemCode: code("APP waterproofing membrane 4 mm"),
          quantityMilli: 5000,
          unit: "m²",
          ratePaise: 20800,
        },
      ],
    }),
    201,
  );
  assert.equal(missing.amountPaise, 104000);
  await refused(
    missing.id,
    "APP waterproofing membrane 4 mm · Not in the approved budget · APP waterproofing membrane 4 mm is not in Rev 0",
  );
});
test("a line that waits for a budget revision cannot be sent", () => {
  // Rev 1 of the budget would have enough steel.
  db.exec("SAVEPOINT revision");
  try {
    const rev = db
      .prepare(
        "SELECT id FROM bud_documents WHERE project_id=? AND kind='BUDGET' AND state='SUBMITTED'",
      )
      .get(lake);
    db.prepare(
      "UPDATE bud_lines SET quantity_milli=2200000,amount_paise=amount_paise+60*rate_paise WHERE budget_id=? AND wbs_code='LVR-A.04.002'",
    ).run(rev.id);
    const s = indent("kiran.j", "MR-0204");
    assert.throws(
      () => submitIndent(deps, actor("kiran.j"), s.id, "wait-1"),
      /Waiting for a revision · Allowed once Rev 1 is approved \(waiting with Mahesh R\)/,
    );
  } finally {
    db.exec("ROLLBACK TO revision;RELEASE revision");
  }
});
test("46.800 MT becomes 22.000 MT now and 24.800 MT that waits", async () => {
  // The demo indents are put aside, so that the plan line is free again.
  db.exec("SAVEPOINT split");
  try {
    const old = [
      indent("kiran.j", "MR-0203").id,
      indent("kiran.j", "MR-0204").id,
    ];
    for (const id of old) {
      db.prepare("UPDATE proc_indents SET deleted_at='x' WHERE id=?").run(id);
      db.prepare(
        "UPDATE proc_indent_lines SET deleted_at='x' WHERE indent_id=?",
      ).run(id);
    }
    db.exec("DELETE FROM bud_cost_entries WHERE doc_no='MR-0203'");
    db.exec(
      "UPDATE proc_purchase_plan_lines SET indent_id=NULL WHERE description LIKE 'TMT%' AND project_id='LVR-A'",
    );
    const line = db
      .prepare(
        "SELECT id FROM proc_purchase_plan_lines WHERE description LIKE 'TMT%' AND project_id='LVR-A'",
      )
      .get().id;
    const whole = createIndent(
      deps,
      actor("kiran.j"),
      { planLineId: line },
      "split-1",
    );
    assert.deepEqual(
      [whole.label, whole.lines[0].gateWords, whole.lines[0].splitMilli],
      ["Blocked", "Over budget: blocked · 22.000 MT left in Rev 0", 22000],
    );
    const cut = (qtyNow, key = "split-" + qtyNow) =>
      splitIndent(
        deps,
        actor("kiran.j"),
        whole.id,
        { lineId: whole.lines[0].id, qtyNow },
        key,
      );
    assert.throws(() => cut(46800), { status: 422 });
    assert.throws(() => cut(22001), { status: 409 });
    const { now, rest } = cut(22000);
    assert.deepEqual(
      [now, rest].map((i) => [
        i.label,
        i.lines[0].quantityMilli,
        i.lines[0].gateWords,
        i.lines[0].plan,
      ]),
      [
        ["Draft", 22000, "Within budget · Rev 0", "PPL-0005"],
        [
          "Blocked",
          24800,
          "Over budget: blocked · 0.000 MT left in Rev 0",
          "PPL-0005",
        ],
      ],
    );
    const plan = onePlan(deps, actor("rajesh.b"), "PPL-0005").lines[1];
    assert.equal(plan.label, "Blocked");
    assert.deepEqual(
      plan.indents.map((i) => i.quantityMilli),
      [22000, 24800],
    );
  } finally {
    db.exec("ROLLBACK TO split;RELEASE split");
  }
});
test("approval commits the budget line and checks it again", async () => {
  const kiran = await login("kiran.j");
  const used = () =>
    db
      .prepare(
        "SELECT coalesce(sum(amount_paise),0) n FROM bud_cost_entries WHERE project_id=? AND kind='COMMITTED' AND item='M-sand'",
      )
      .get(lake).n;
  const before = used();
  const made = await kiran(path, "POST", sand(10000), 201);
  await kiran(path + "/" + made.id + "/submit", "POST", {}, 202);
  act("ramesh.p", made.id, "approve");
  assert.equal(used(), before);
  // Someone else takes the sand before the last step.
  const budget = db
    .prepare(
      "SELECT l.id,l.quantity_milli FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id WHERE d.project_id=? AND d.state='APPROVED' AND d.kind='BUDGET' AND l.resource='M-sand'",
    )
    .get(lake);
  const set = (quantity) =>
    db
      .prepare("UPDATE bud_lines SET quantity_milli=? WHERE id=?")
      .run(quantity, budget.id);
  set(9000);
  assert.throws(() => act("lakshmi.v", made.id, "approve"), {
    status: 409,
    // Rev 1 still has the sand.
    message:
      "M-sand · Waiting for a revision · Allowed once Rev 1 is approved (waiting with Mahesh R)",
  });
  set(budget.quantity_milli);
  act("lakshmi.v", made.id, "approve");
  // 10.000 m³ at ₹1,120.00.
  assert.equal(used() - before, 1120000);
  const entry = db
    .prepare("SELECT * FROM bud_cost_entries WHERE doc_no=?")
    .get(made.reference);
  assert.deepEqual(
    [entry.quantity_milli, entry.kind, entry.event_id],
    [10000, "COMMITTED", made.lines[0].id],
  );
});
test("sent back with a remark, changed and sent again", async () => {
  const kiran = await login("kiran.j");
  const made = await kiran(path, "POST", sand(2000), 201),
    url = path + "/" + made.id;
  await kiran(url + "/submit", "POST", {}, 202);
  await kiran(url, "PATCH", { ...sand(3000), version: 2 }, 409);
  act("ramesh.p", made.id, { action: "return", comment: "Ask for 3 m³" });
  const back = await kiran(url);
  assert.deepEqual([back.label, back.canEdit], ["Sent back", true]);
  const change = {
    needBy: "2027-02-02",
    purpose: back.purpose,
    lines: [{ ...back.lines[0], quantityMilli: 3000 }],
  };
  await kiran(url, "PATCH", { ...change, version: 1 }, 409);
  await kiran(url, "PATCH", { ...change, version: back.version });
  // Another person cannot change or send it.
  await (
    await login("sunil.t")
  )(url + "/submit", "POST", {}, 403);
  const again = await kiran(url + "/submit", "POST", {}, 202);
  assert.deepEqual([again.label, again.amountPaise], ["Waiting", 336000]);
  const log = flow.protocol(actor("kiran.j"), {
    docType: "PROC_INDENT",
    docId: made.id,
  });
  assert.equal(log.cycle, 2);
  assert.ok(log.history.some((h) => h.remark === "Ask for 3 m³"));
});
test("an indent waits for the item code until the steward approves it", async () => {
  const gopal = await login("gopal.k"),
    before = indent("gopal.k", "MR-0207"),
    url = path + "/" + before.id;
  await gopal(url + "/submit", "POST", {}, 409);
  assert.throws(
    () => submitIndent(deps, actor("gopal.k"), before.id, "no-code"),
    /^Error: Waiting for the item code/,
  );
  const work = before.lines[0].request.id;
  while (
    flow.protocol(actor("gopal.r"), { docType: "MDM_WORK", docId: work })
      .status === "SUBMITTED"
  ) {
    const step = flow.protocol(actor("gopal.r"), {
      docType: "MDM_WORK",
      docId: work,
    });
    const who = step.waitingWith.names[0];
    act(
      db.prepare("SELECT login FROM iam_users WHERE name=?").get(who).login,
      work,
      "approve",
      "MDM_WORK",
    );
  }
  const now = indent("gopal.k", "MR-0207");
  // The code is there. The budget is asked for the first time.
  assert.equal(now.lines[0].itemCode, "BRG-00012");
  assert.notEqual(now.label, "Waiting for item code");
  assert.match(now.lines[0].gateWords, /^Not in the approved budget/);
  const told = db
    .prepare("SELECT title,user_id FROM ui_work_items WHERE id=?")
    .get("proc-code-" + now.id);
  assert.equal(told.title, "MR-0207 · The item code is ready");
  assert.match(told.user_id, /gopal\.k$/);
});
test("rights, projects and the search", async () => {
  const kiran = await login("kiran.j");
  await kiran(
    path + "/" + indent("rajesh.b", "MR-0210").id,
    "GET",
    undefined,
    403,
  );
  await kiran(path + "?projectId=" + bridge, "GET", undefined, 403);
  await kiran(path, "POST", { ...sand(), projectId: bridge }, 403);
  // The site engineer sees their own indents only.
  const seen = (await kiran(path)).rows;
  assert.ok(seen.every((r) => r.raisedBy === "Kiran J"));
  await kiran(path, "POST", sand(0), 422);
  await kiran(path, "POST", { ...sand(), lines: [] }, 422);
  await kiran(path, "POST", { ...sand(), needBy: "soon" }, 422);
  const planner = await login("anitha.r");
  assert.deepEqual((await planner(path)).canCreate, []);
  await planner(path, "POST", sand(), 403);
  assert.deepEqual(
    (await kiran(path + "?status=BLOCKED")).rows.map((r) => r.label),
    (await kiran(path)).rows.map((r) => r.label).filter((l) => l === "Blocked"),
  );
  const search = (q) =>
    kiran(path + "/search?" + new URLSearchParams({ projectId: lake, ...q }));
  const steel = await search({ kind: "item", wbsCode: "LVR-A.04.002", q: "" });
  assert.deepEqual(
    steel.map((i) => [i.name, i.state]),
    [["TMT Fe550D · Reinforcement", "In the budget"]],
  );
  const block = await search({ kind: "item", wbsCode: "LVR-A.01", q: "AAC" });
  assert.ok(block.some((i) => i.state === "Being checked" && i.requestId));
  assert.ok(
    (await search({ kind: "wbs", q: "04.002" })).some(
      (w) => w.code === "LVR-A.04.002",
    ),
  );
  // Who raises an indent may ask the budget for it, and nothing else of it.
  const ask = (stage, status = 200) =>
    kiran(
      "bud/check",
      "POST",
      {
        projectId: lake,
        stage,
        wbsCode: "LVR-A.01",
        item: "M-sand",
        quantityMilli: 1000,
        amountPaise: 112000,
      },
      status,
    );
  assert.equal((await ask("PR")).result, "Within budget");
  await ask("PO", 403);
});
test("photos are added until the indent is decided", async () => {
  const kiran = await login("kiran.j"),
    { id } = await kiran(path, "POST", sand(), 201);
  assert.equal(
    deps.fileResolvers.proc_indents(actor("kiran.j"), id).canAttach,
    true,
  );
  assert.equal(
    deps.fileResolvers.proc_indents(actor("ramesh.p"), id).canAttach,
    false,
  );
  assert.equal(
    deps.fileResolvers.proc_indents(actor("gopal.k"), id).canView,
    false,
  );
  await kiran(`core/record-files?entityType=proc_indents&entityId=${id}`);
});
