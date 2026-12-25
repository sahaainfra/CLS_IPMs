import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { createOrder, submitOrder } from "../src/server/modules/proc/orders.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const deps = withProc(
    withBudget({
      db,
      clock: () => Date.parse("2026-12-18T06:00Z"),
      config: { mode: "test", demo: true },
    }),
  ),
  flow = workflow(deps);
let n = 0;
const documentOf = (reference) =>
    db
      .prepare(
        "SELECT doc_type AS docType,doc_id AS docId FROM wf_instances WHERE doc_no=? AND doc_type LIKE 'PROC_%' ORDER BY created_at DESC LIMIT 1",
      )
      .get(reference),
  protocol = (who, reference) =>
    flow.protocol(actor(who), { ...documentOf(reference) }),
  act = (who, reference, action = "approve", comment = "Checked") =>
    flow.transition(
      actor(who),
      protocol(who, reference).taskId,
      "act",
      { action, comment },
      "act-" + n++,
    ),
  stateOf = (table, reference) =>
    db.prepare(`SELECT state FROM ${table} WHERE reference=?`).get(reference)
      .state;
const refuses = (run, status, message = /./) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
const waits = (p) => p.waitingWith?.names;
const step = (p, code) => p.steps.find((s) => s.code === code);
// What a test changes is put back.
const undone = (run) => () => {
  db.exec("SAVEPOINT one");
  try {
    run();
  } finally {
    db.exec("ROLLBACK TO one; RELEASE one");
  }
};
const vendor = (code) =>
  db
    .prepare("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?")
    .get(code).id;
const orderBy = (who, ratePaise) =>
  atomic(db, () => {
    const o = createOrder(
      deps,
      actor(who),
      {
        projectId: "NH44-B",
        type: "HIRE",
        vendorId: vendor("KEH"),
        reason: "The only machine free in this week",
        lines: [
          {
            wbsCode: "NH44-B.04.001",
            resource: "Concrete boom pump 36 m, hire",
            detail: "Boom pump",
            machineType: "BOOM_PUMP",
            basis: "MONTH",
            quantityMilli: 1000,
            ratePaise,
            startDate: "2027-01-05",
            operator: true,
            fuelBy: "US",
            gstCode: "GST18",
          },
        ],
      },
      "make-" + n++,
    );
    return submitOrder(deps, actor(who), o.id, "send-" + n++);
  });
test("the demo documents stand where their approvals stand", () => {
  const mr = protocol("venkat.s", "MR-0210");
  assert.deepEqual(
    mr.history.map((h) => [h.cycle, h.by, h.action, h.remark ?? null]),
    [
      [1, "Gopal K", "submit", null],
      [1, "Venkat S", "approve", null],
      [1, "Lakshmi V", "return", "Split P7 and P8 by delivery date"],
      [2, "Gopal K", "resubmit", null],
      [2, "Venkat S", "approve", null],
      [2, "Lakshmi V", "approve", null],
    ],
  );
  const cs = protocol("venkat.s", "CS-0021");
  assert.equal(cs.generatedBy.name, "Anand K");
  assert.deepEqual(waits(cs), ["Venkat S"]);
  assert.equal(step(cs, "PD").state, "PENDING");
  assert.deepEqual(
    [step(cs, "DIR").state, step(cs, "DIR").reason],
    ["SKIPPED", "Below ₹5 crore"],
  );
  const ho = protocol("lakshmi.v", "HO-0021");
  assert.deepEqual(waits(ho), ["Lakshmi V"]);
  assert.equal(step(ho, "PD").reason, "Below ₹25 lakh");
  assert.equal(protocol("ramesh.p", "PO-0412").status, "APPROVED");
  const plan = protocol("venkat.s", "PPL-0006");
  assert.deepEqual(waits(plan), ["Venkat S"]);
  assert.deepEqual(
    [step(plan, "FIN").state, step(plan, "FIN").reason],
    ["SKIPPED", "nothing is committed"],
  );
});
test("the card has the amount, the vendor, the gate word and the rank", () => {
  const { card } = protocol("venkat.s", "CS-0021");
  assert.equal(card.amountPaise, 287539200);
  assert.equal(card.totalPaise, 339296256);
  assert.equal(card.lowest, true);
  assert.match(card.gateWords, /^Within budget/);
  const items = flow.homeItems(actor("venkat.s"), "waiting", "NH44-B");
  assert.deepEqual(items.find((r) => r.docNo === "CS-0021").card, card);
  const plan = items.find((r) => r.docNo === "PPL-0006").card;
  assert.equal(plan.amountPaise, undefined);
  assert.ok(plan.items.length);
  const ho = protocol("lakshmi.v", "HO-0021").card;
  assert.deepEqual(
    [ho.vendor, ho.amountPaise, ho.totalPaise],
    ["Kurnool Equipment Hire", 32000000, 37760000],
  );
});
test(
  "a statement of 25 lakh or more goes on to the Project Director",
  undone(() => {
    for (const who of ["venkat.s", "lakshmi.v"]) act(who, "CS-0021");
    assert.deepEqual(waits(protocol("mahesh.r", "CS-0021")), ["Mahesh R"]);
    assert.equal(act("mahesh.r", "CS-0021").status, "APPROVED");
    assert.equal(stateOf("proc_comparisons", "CS-0021"), "APPROVED");
  }),
);
test(
  "sent back with a remark, then a second cycle",
  undone(() => {
    refuses(() => act("venkat.s", "CS-0021", "return", ""), 422);
    act("venkat.s", "CS-0021", "return", "Ask for a shorter delivery");
    assert.equal(stateOf("proc_comparisons", "CS-0021"), "RETURNED");
    const back = protocol("anand.k", "CS-0021");
    assert.ok(back.canResubmit);
    const again = flow.transition(
      actor("anand.k"),
      back.instanceId,
      "resubmit",
      {},
      "again-" + n++,
    );
    assert.equal(again.cycle, 2);
    assert.deepEqual(waits(again), ["Rajesh B"]);
  }),
);
test(
  "a refused order commits nothing",
  undone(() => {
    const entries = () =>
        db.prepare("SELECT COUNT(*) n FROM bud_cost_entries").get().n,
      before = entries();
    act("lakshmi.v", "HO-0021", "reject", "The machine is not needed");
    assert.equal(stateOf("proc_orders", "HO-0021"), "REJECTED");
    assert.equal(entries(), before);
  }),
);
test(
  "the approval stops when the budget moved, and says why",
  undone(() => {
    // Another order took the whole line in the meantime.
    const line = db
      .prepare(
        "SELECT l.budget_line_id id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='HO-0021'",
      )
      .get();
    db.prepare(
      "UPDATE bud_lines SET rate_paise=1000,amount_paise=4000 WHERE id=?",
    ).run(line.id);
    refuses(() => act("lakshmi.v", "HO-0021"), 409, /^Waiting for a revision · Needs ₹3,19,960.00 more/);
    assert.equal(stateOf("proc_orders", "HO-0021"), "SUBMITTED");
  }),
);
test(
  "the maker never approves, and the Procurement Manager's own order skips that step",
  undone(() => {
    refuses(() => act("anand.k", "HO-0021"), 403);
    refuses(() => act("venkat.s", "HO-0021"), 403);
    const o = orderBy("rajesh.b", 32000000),
      p = protocol("rajesh.b", o.reference);
    assert.deepEqual(
      [step(p, "PROCMGR").state, step(p, "PROCMGR").reason],
      ["SKIPPED", "maker is the Procurement Manager"],
    );
    assert.deepEqual(waits(p), ["Venkat S"]);
    refuses(() => act("rajesh.b", o.reference), 403);
    // Before the first approval the maker may take it back.
    flow.transition(
      actor("rajesh.b"),
      p.instanceId,
      "withdraw",
      {},
      "take-" + n++,
    );
    assert.equal(stateOf("proc_orders", o.reference), "WITHDRAWN");
  }),
);
test(
  "a person with two roles of the chain acts once",
  undone(() => {
    db.prepare(
      "INSERT INTO iam_assignments(id,company_id,user_id,role_code,project_id,created_at,updated_at,created_by,updated_by) VALUES('two','CLS',?,'ACCMGR','NH44-B','now','now','test','test')",
    ).run(actor("venkat.s").userId);
    act("venkat.s", "CS-0021");
    refuses(() => act("venkat.s", "CS-0021"), 403);
    assert.deepEqual(waits(protocol("lakshmi.v", "CS-0021")), ["Lakshmi V"]);
  }),
);
test("the routes of the screens answer, and refuse without the right", async () => {
  const pm = await login("venkat.s"),
    maker = await login("anand.k"),
    keeper = await login("raju.k"),
    where = "workflow/protocol?" + new URLSearchParams(documentOf("CS-0021"));
  const mine = await pm(
    "workflow/protocol/mine?status=waiting&projectId=NH44-B",
  );
  assert.ok(mine.find((r) => r.docNo === "CS-0021").card.lowest);
  const needs = await pm("ui/home/needs-you?projectId=NH44-B");
  assert.equal(
    needs.items.find((r) => r.docNo === "CS-0021").card.amountPaise,
    287539200,
  );
  const p = await pm(where);
  await keeper(where, "GET", undefined, 403);
  const say = (action, comment) => ({ action, comment });
  await maker(
    `workflow/tasks/${p.taskId}/act`,
    "POST",
    say("approve", ""),
    403,
  );
  await pm(`workflow/tasks/${p.taskId}/act`, "POST", say("return", ""), 422);
  await pm(
    `workflow/tasks/${p.taskId}/act`,
    "POST",
    say("return", "Ask for a shorter delivery"),
  );
  const again = await maker(
    `workflow/instances/${p.instanceId}/resubmit`,
    "POST",
    {},
  );
  assert.equal(again.cycle, 2);
  await maker(`workflow/instances/${p.instanceId}/withdraw`, "POST", {});
  assert.equal(stateOf("proc_comparisons", "CS-0021"), "WITHDRAWN");
});
