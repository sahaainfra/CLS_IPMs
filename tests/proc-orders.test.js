import test from "node:test";
import assert from "node:assert/strict";
import { procHome } from "../src/server/modules/proc/home.js";
import { PDFDocument } from "pdf-lib";
import { login, db, actor, startAt } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { ledger } from "../src/server/modules/bud/ledger.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  changeOrder,
  createOrder,
  issueOrder,
  listOrders,
  oneOrder,
  orderGate,
  orderPdf,
  ordersFromComparison,
  submitOrder,
} from "../src/server/modules/proc/orders.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
startAt("2027-01-02T06:00:00Z");
const deps = withProc(
  withBudget({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
);
const flow = workflow(deps),
  one = (who, id) => oneOrder(deps, actor(who), id);
let n = 0;
const act = (who, order, action, comment = "Checked the order") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType: order.route, docId: order.id }).taskId,
    "act",
    { action, comment },
    "act-" + n++,
  );
const refuses = (run, status, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
const make = (who, body) =>
  atomic(db, () => createOrder(deps, actor(who), body, "make-" + n++));
const send = (who, id) =>
  atomic(db, () => submitOrder(deps, actor(who), id, "send-" + n++));
const change = (who, o, fields = {}, line = {}) =>
  atomic(db, () =>
    changeOrder(deps, actor(who), o.id, {
      version: o.version,
      paymentTermId: o.paymentTerm.id,
      priceBasis: o.priceBasis,
      reason: o.reason,
      lines: o.lines.map((l) => ({ ...l, ...line })),
      ...fields,
    }),
  );
// What the ledger has committed on a project: the scope of the whole company's reader.
const committed = (projectId, by = "wbs") => {
  const who = actor("mahesh.r");
  return ledger(
    { deps, actor: who, s: store(deps, who), projectId },
    { by },
  ).reduce((sum, r) => sum + r.committed, 0);
};
const vendor = (code) =>
  db
    .prepare("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?")
    .get(code).id;
// A small order without a statement: cement for the bridge.
const urgent = (fields = {}, line = {}) => ({
  projectId: "NH44-B",
  vendorId: vendor("GCA"),
  reason: "Pier P7 is poured on Monday",
  lines: [
    {
      wbsCode: "NH44-B.01",
      itemCode: "ITM-04100",
      quantityMilli: 100000,
      ratePaise: 34000,
      schedule: [{ dueOn: "2026-12-21", quantityMilli: 100000 }],
      ...line,
    },
  ],
  ...fields,
});
const inside = (run) => {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
};
test("the demo orders: value, GST, terms and route", () => {
  const o = one("sunil.t", "PO-0412"),
    [l] = o.lines;
  // 12,800 bags at ₹309.00 are 640.000 t at ₹6,180.00.
  assert.deepEqual(
    [l.quantityMilli, l.ratePaise, o.amountPaise],
    [12800000, 30900, 395520000],
  );
  assert.deepEqual(
    [o.cgstPaise, o.sgstPaise, o.igstPaise, o.totalPaise],
    [35596800, 35596800, 0, 466713600],
  );
  assert.deepEqual(
    [o.supplyState, l.gstCode, o.gstin, o.paymentTerm.days, o.shorterCredit],
    ["Telangana", "GST18", "36DEMOA0001A1Z1", 45, false],
  );
  assert.deepEqual(
    [o.route, o.state, o.approvedOn, o.issuedOn, o.comparison.reference],
    ["PROC_RELEASE", "ISSUED", "2026-12-17", "2026-12-17", "CS-0018"],
  );
  assert.deepEqual(
    l.schedule.map((s) => [s.dueOn, s.quantityMilli]),
    ["04", "11", "18", "25"].map((d) => ["2027-01-" + d, 3200000]),
  );
  const steps = flow.protocol(actor("sunil.t"), {
    docType: "PROC_RELEASE",
    docId: o.id,
  }).steps;
  assert.deepEqual(
    steps.map((s) => s.state),
    // Its terms are all standard, so nobody more decides them (ERP-241).
    ["APPROVED", "APPROVED", "SKIPPED", "SKIPPED"],
  );
  const stone = one("sunil.t", "PO-0398");
  assert.deepEqual(
    [stone.amountPaise, stone.gstPaise, stone.approvedOn, stone.revision],
    [162400000, 29232000, "2026-12-02", 0],
  );
  const steel = one("sunil.t", "PO-0415");
  assert.deepEqual(
    [steel.amountPaise, steel.gstPaise, steel.totalPaise],
    [153780000, 27680400, 181460400],
  );
});
test("the ledger holds the orders at their value and the indents no more", () => {
  // Rev 0: steel placed before the ERP, PO-0398 without its two received loads,
  // PO-0412 and the indent MR-0203. What is open of WOP-0001 stands beside them.
  assert.equal(committed("LVR-A"), 14885220000 - 80649000 + 527730000);
  assert.equal(committed("LVR-A", "item"), 14885220000 - 80649000 + 527730000);
  const rows = db
    .prepare(
      "SELECT kind,amount_paise FROM bud_cost_entries WHERE doc_no='PO-0412' ORDER BY kind",
    )
    .all()
    .map((r) => [r.kind, r.amount_paise]);
  // The indent gave back all it had, at the budget rate; GST is in neither.
  assert.deepEqual(rows, [
    ["COMMITTED", 395520000],
    ["RELEASED", 448000000],
  ]);
  const line = db
    .prepare(
      "SELECT l.ordered_milli,p.state,o.reference FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id JOIN proc_purchase_plan_lines p ON p.id=l.plan_line_id JOIN proc_orders o ON o.id=p.order_id WHERE i.reference='MR-0198'",
    )
    .get();
  assert.deepEqual(
    { ...line },
    {
      ordered_milli: 12800000,
      state: "ORDERED",
      reference: "PO-0412",
    },
  );
});
test("PO-0415 stops, and passes by itself once Rev 1 is approved", () => {
  const words =
    "Waiting for a revision · Needs ₹64,900.00 more than Rev 0 has on LVR-A.04.002. Allowed once Rev 1 is approved (waiting with Mahesh R)";
  const answer = orderGate(deps, actor("sunil.t"), "PO-0415");
  assert.deepEqual(
    [answer.blocked, answer.words, answer.releasedPaise, answer.netPaise],
    [true, words, 147290000, 6490000],
  );
  // The home page says what Rev 1 lets go, net of the order's own indent.
  assert.deepEqual(
    procHome(deps, actor("sunil.t"), "LVR-A").releases.map((r) => [
      r.reference,
      r.with,
      r.documents,
    ]),
    [["BUD-0011 · Rev 1", "Mahesh R", ["PO-0415"]]],
  );
  refuses(() => send("sunil.t", "PO-0415"), 409, /Needs ₹64,900\.00 more/);
  inside(() => {
    const rev = db
      .prepare(
        "SELECT id FROM bud_documents WHERE project_id='LVR-A' AND kind='BUDGET' AND state='SUBMITTED'",
      )
      .get().id;
    for (let i = 0; i < 4; i++) {
      const p = flow.protocol(actor("mahesh.r"), {
        docType: "BUD_BUDGET",
        docId: rev,
      });
      if (!p.waitingWith) break;
      const who = db
        .prepare("SELECT login FROM iam_users WHERE name=?")
        .get(p.waitingWith.names[0]).login;
      const { taskId } = flow.protocol(actor(who), {
        docType: "BUD_BUDGET",
        docId: rev,
      });
      flow.transition(
        actor(who),
        taskId,
        "act",
        { action: "approve", comment: "The steel rate is checked" },
        "rev-" + i,
      );
    }
    // Nobody touched the order: its kept words changed with the revision.
    assert.deepEqual(
      {
        ...db
          .prepare(
            "SELECT l.gate_result r,l.gate_words w FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='PO-0415'",
          )
          .get(),
      },
      { r: "Allowed", w: "Within budget · Rev 1" },
    );
    const before = committed("LVR-A"),
      sent = send("sunil.t", "PO-0415");
    assert.deepEqual([sent.route, sent.state], ["PROC_RELEASE", "SUBMITTED"]);
    act("rajesh.b", sent, "approve");
    assert.equal(committed("LVR-A"), before);
    act("lakshmi.v", sent, "approve");
    // Its own clause leaves the library, so the Project Director decides last.
    assert.equal(committed("LVR-A"), before);
    act("mahesh.r", sent, "approve");
    // MR-0203's ₹14,72,900.00 ends and the order's ₹15,37,800.00 begins.
    assert.equal(committed("LVR-A") - before, 6490000);
    assert.equal(one("sunil.t", "PO-0415").label, "Approved");
  });
});
test("a statement makes its order once, and the route follows the statement", () => {
  const again = () =>
    atomic(db, () =>
      ordersFromComparison(deps, actor("sunil.t"), "CS-0018", "cs-" + n++),
    );
  refuses(again, 409, /has its orders/);
  refuses(
    () => ordersFromComparison(deps, actor("anand.k"), "CS-0021", "x"),
    409,
    /approved first/,
  );
  refuses(
    () => ordersFromComparison(deps, actor("sunil.t"), "CS-0021", "x"),
    403,
    /denied/,
  );
  inside(() => {
    let o = one("sunil.t", "PO-0415");
    // One paise a unit above the statement takes the longer way.
    o = change("sunil.t", o, {}, { ratePaise: 6990001 });
    assert.equal(o.route, "PROC_ORDER");
    o = change("sunil.t", o, {}, { ratePaise: 6690000 });
    assert.deepEqual([o.route, o.gateResult], ["PROC_RELEASE", "Allowed"]);
    o = change(
      "sunil.t",
      o,
      {},
      {
        quantityMilli: 22001,
        schedule: [{ dueOn: "2026-12-28", quantityMilli: 22001 }],
      },
    );
    assert.equal(o.route, "PROC_ORDER");
  });
  inside(() => {
    // Sent back, and then dearer than the statement: it starts on the longer way.
    let o = change(
      "sunil.t",
      one("sunil.t", "PO-0415"),
      {},
      {
        ratePaise: 6600000,
      },
    );
    o = send("sunil.t", o.id);
    act("rajesh.b", o, "return");
    o = one("sunil.t", o.id);
    assert.equal(o.state, "RETURNED");
    o = change("sunil.t", o, {}, { ratePaise: 6600000 });
    o = send("sunil.t", o.id);
    assert.deepEqual([o.route, o.waitingWith], ["PROC_RELEASE", ["Rajesh B"]]);
    act("rajesh.b", o, "return");
    db.exec(
      "UPDATE proc_quote_lines SET landed_paise=6500000 WHERE landed_paise=6990000",
    );
    o = change("sunil.t", one("sunil.t", o.id));
    o = send("sunil.t", o.id);
    assert.deepEqual([o.route, o.state], ["PROC_ORDER", "SUBMITTED"]);
    act("rajesh.b", o, "approve");
    assert.deepEqual(one("sunil.t", o.id).waitingWith, ["Ramesh P"]);
  });
});
test("an order without a statement: reason, IGST and the commitment without GST", () => {
  refuses(() => make("anand.k", urgent({ reason: "Urgent" })), 422, /reason/);
  refuses(
    () =>
      make("anand.k", urgent({ forReceipts: [{ grnLineId: "x", qty: 1 }] })),
    422,
    /waits for its order/,
  );
  refuses(() => make("sunil.t", urgent()), 403, /denied/);
  refuses(() => make("venkat.s", urgent()), 403, /denied/);
  refuses(
    () => make("anand.k", urgent({}, { wbsCode: "NH44-B.02" })),
    422,
    /not in the approved budget/,
  );
  refuses(
    () =>
      make(
        "anand.k",
        urgent(
          {},
          { schedule: [{ dueOn: "2026-12-21", quantityMilli: 90000 }] },
        ),
      ),
    422,
    /add up/,
  );
  inside(() => {
    // Godavari is in Telangana and the bridge in Andhra Pradesh.
    let o = make("anand.k", urgent());
    assert.deepEqual(
      [o.reference, o.route, o.interState, o.supplyState],
      ["PO-0416", "PROC_ORDER", true, "Andhra Pradesh"],
    );
    assert.deepEqual(
      [o.amountPaise, o.igstPaise, o.cgstPaise, o.totalPaise],
      [3400000, 612000, 0, 4012000],
    );
    assert.match(o.terms, /^Quality\n/);
    const before = committed("NH44-B");
    o = send("anand.k", o.id);
    refuses(() => act("anand.k", o, "approve"), 403, /./);
    for (const who of ["rajesh.b", "venkat.s", "lakshmi.v"])
      act(who, o, "approve");
    assert.equal(committed("NH44-B") - before, 3400000);
    assert.equal(issueOrder(deps, actor("anand.k"), o.id).label, "Issued");
    refuses(() => issueOrder(deps, actor("anand.k"), o.id), 409, /approved/);
  });
  inside(() => {
    // A vendor without a GSTIN charges none.
    db.exec(
      "UPDATE mdm_catalog SET details=json_set(details,'$.gstin','') WHERE page='partners' AND code='GCA'",
    );
    const o = make("anand.k", urgent());
    assert.deepEqual([o.gstPaise, o.lines[0].gstCode], [0, null]);
  });
});
test("a vendor on hold, an item not Active and a blocked term are refused", () => {
  const trial = (sql, run, message) =>
    inside(() => {
      const id = make("anand.k", urgent()).id;
      db.exec(sql);
      refuses(() => run(id), 422, message);
    });
  const sent = (id) => send("anand.k", id),
    made = () => make("anand.k", urgent());
  const change = `INSERT INTO mdm_catalog SELECT 'hold',company_id,project_id,'approvals','HOLD','Bank change','{"partner":"GCA"}',effective_on,rate_paise,NULL,source_version,'SUBMITTED',created_at,created_by,updated_at,updated_by,NULL,1,NULL FROM mdm_catalog WHERE page='approvals' LIMIT 1`;
  for (const run of [sent, made]) {
    trial(change, run, /Vendor on hold/);
    trial(
      "UPDATE mdm_items SET in_use=0 WHERE code='ITM-04100'",
      run,
      /not Active/,
    );
  }
  trial(
    "UPDATE mdm_payment_terms SET state='BLOCKED' WHERE code='SUP-45'",
    sent,
    /Payment term blocked/,
  );
});
test("every step asks the budget again", () => {
  inside(() => {
    const o = send("anand.k", make("anand.k", urgent()).id);
    act("rajesh.b", o, "approve");
    db.exec(
      "UPDATE bud_lines SET amount_paise=3000000 WHERE wbs_code='NH44-B.01' AND resource='Cement'",
    );
    refuses(() => act("venkat.s", o, "approve"), 409, /more than Rev 0 has/);
  });
});
test("two lines of one order share what the budget has left", () => {
  inside(() => {
    db.exec(
      "UPDATE bud_lines SET amount_paise=5000000 WHERE wbs_code='NH44-B.01' AND resource='Cement' AND project_id='NH44-B'",
    );
    const [line] = urgent().lines,
      o = make("anand.k", urgent({ lines: [line, line] }));
    assert.deepEqual(
      o.gate.lines.map((l) => l.result),
      ["Allowed", "Blocked"],
    );
    assert.match(o.gate.words, /Needs ₹18,000\.00 more/);
  });
});
test("the routes answer, and people without the right get 403", async () => {
  const sunil = await login("sunil.t"),
    kiran = await login("kiran.j"),
    rajesh = await login("rajesh.b");
  assert.deepEqual(
    (await sunil("proc/orders?projectId=LVR-A&type=PO")).rows.map((r) => [
      r.reference,
      r.label,
      r.nextDelivery,
    ]),
    [
      ["PO-0415", "Draft", "2027-01-06"],
      ["PO-0412", "Issued", "2027-01-04"],
      ["PO-0398", "Approved", "2026-12-19"],
    ],
  );
  assert.equal((await sunil("proc/orders?status=ISSUED")).rows.length, 1);
  await sunil("proc/orders?projectId=NH44-B", "GET", undefined, 403);
  await kiran("proc/orders", "GET", undefined, 403);
  await kiran("proc/orders/PO-0412", "GET", undefined, 403);
  await sunil("proc/orders/PO-9999", "GET", undefined, 404);
  const start = await sunil("proc/orders/start?projectId=LVR-A");
  assert.ok(start.items.some((i) => i.item === "M-sand" && !i.indent));
  assert.ok(start.vendors.find((v) => v.name === "Godavari Cement Agencies"));
  const draft = await sunil("proc/orders/PO-0415");
  assert.equal(draft.canEdit, true);
  const body = {
    version: draft.version,
    paymentTermId: draft.paymentTerm.id,
    priceBasis: "DELIVERED",
    terms: "Quality\nMill certificate with every lorry",
    lines: draft.lines,
  };
  await rajesh("proc/orders/" + draft.id, "PATCH", body, 403);
  const saved = await sunil("proc/orders/" + draft.id, "PATCH", body);
  assert.equal(saved.terms, body.terms);
  await sunil("proc/orders/" + draft.id, "PATCH", body, 409);
  await sunil("proc/orders/" + draft.id + "/submit", "POST", {}, 409);
  assert.equal(
    (await sunil("proc/orders/" + draft.id + "/gate")).blocked,
    true,
  );
  await sunil("proc/orders/" + draft.id + "/issue", "POST", {}, 409);
  await sunil("proc/orders", "POST", { projectId: "LVR-A" }, 422);
  await sunil("proc/orders/from-comparison/CS-0018", "POST", {}, 409);
  const terms = { type: "PO", terms: "Delivery\nOn the day of the schedule" };
  await sunil("proc/orders/terms", "PUT", terms, 403);
  await rajesh("proc/orders/terms", "PUT", terms);
  assert.equal(
    (await sunil("proc/orders/start?projectId=LVR-A")).terms,
    terms.terms,
  );
  // CS-0018 again, through the route: the same order as the demo's.
  db.exec(`UPDATE proc_orders SET state='CANCELLED' WHERE reference='PO-0412';
    UPDATE proc_indent_lines SET ordered_milli=0 WHERE indent_id IN (SELECT id FROM proc_indents WHERE reference='MR-0198')`);
  const {
    orders: [made],
  } = await sunil("proc/orders/from-comparison/CS-0018", "POST", {}, 201);
  assert.deepEqual(
    [made.route, made.amountPaise, made.cgstPaise, made.sgstPaise],
    ["PROC_RELEASE", 395520000, 35596800, 35596800],
  );
  assert.ok((await sunil("proc/orders/PO-0398/pdf")).length > 1000);
});
test("the PDF: sign-off names, the vendor's box and Draft until approved", async () => {
  const pages = (id, who = "sunil.t") =>
    orderPdf(deps, actor(who), id, { view: "pages" });
  const words = (paper) =>
    paper.pages.flatMap((p) => p.ops.map((o) => o.s ?? "")).join(" ");
  const done = await pages("PO-0412"),
    all = words(done);
  assert.equal(done.faults, 0);
  for (const word of [
    "Sunil T",
    "Rajesh B",
    "Lakshmi V",
    "Godavari Cement Agencies",
    "36DEMOA0001A1Z1",
    "CS-0018",
    "CLS/PUR/F-01",
  ])
    assert.ok(all.includes(word), word);
  assert.match(all, /39,55,200\.00/);
  assert.match(all, /46,67,136\.00/);
  assert.deepEqual(done.pages[0].marks ?? [], []);
  const draft = await pages("PO-0415");
  assert.equal(draft.faults, 0);
  assert.ok(draft.pages[0].marks.length);
  const { bytes, fileName } = await orderPdf(
    deps,
    actor("ramesh.p"),
    "PO-0398",
    {},
  );
  assert.equal(fileName, "PO-0398.pdf");
  assert.ok((await PDFDocument.load(bytes)).getPageCount() <= 2);
  assert.equal(
    listOrders(deps, actor("rajesh.b"), { type: "HIRE" }).rows.length,
    1,
  );
});
