import test from "node:test";
import assert from "node:assert/strict";
import { db, deps, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { settlePenalties } from "./helpers/settlePenalties.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
const d = { ...deps, clock },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  run = (sql, ...args) => db.prepare(sql).run(...args),
  now = (at) => advance(Date.parse(at) - clock()),
  order = (reference) =>
    one("SELECT * FROM ctr_work_orders WHERE reference=?", reference),
  row = (x, code) => x.rows.find((r) => r.code === code),
  open = (x) => x.rows.filter((r) => r.open).map((r) => r.code);
// The rate limit of the sign-in opens again after a minute.
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
async function act(name, docType, docId, body = {}, status = 200) {
  const user = await as(name),
    p = await user("workflow/protocol?docType=" + docType + "&docId=" + docId);
  return user(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "approve", comment: "", ...body },
    status,
  );
}
const road = "projectId=NH44-B",
  lake = "projectId=LVR-A",
  closing = (reference) => "ctr/work-orders/" + reference + "/closure";
test("the no-dues of the demo and the two live checklists", async () => {
  settlePenalties(db);
  now("2026-12-18T06:30:00Z");
  seedMaterial(d);
  assert.equal(seedMaterial(d), 0);
  const qs = await as("mounika.s"),
    list = await qs("ctr/no-dues?" + road);
  assert.deepEqual(
    list.rows.map((r) => [
      r.reference,
      r.order,
      r.firm,
      r.answered,
      r.of,
      r.waitingWith,
    ]),
    [["NDC-0001", "WOP-0003", "Sri Ganga Earthworks", 4, 6, "Deepa S, Rajesh V"]],
  );
  const dues = await qs("ctr/no-dues/NDC-0001");
  assert.deepEqual(
    dues.rows.map((r) => [r.label, r.by, r.word]),
    [
      ["Stores", "Yadagiri M", "Nil"],
      ["Plant and machinery", "Srinu M", "Nil"],
      ["Safety", "Rafi K", "Nil"],
      ["HR", "Suresh K", "Nil"],
      ["Quality", "", "Waiting"],
      ["Accounts", "", "Pending"],
    ],
  );
  assert.equal(dues.rows[3].words, "Labour dues, PF and ESI paid to June 2026");
  assert.deepEqual(
    [dues.maker, dues.madeAt.slice(0, 10), dues.release.reference],
    ["Mounika S", "2026-12-18", "RTR-0001"],
  );
  assert.deepEqual(
    [dues.release.amountPaise, dues.release.dueOn],
    [11240000, "2026-12-31"],
  );
  const closed = await qs(closing("WOP-0003"));
  assert.deepEqual(
    [closed.order.state, closed.noDues.reference, closed.retention.leftPaise],
    ["CLOSED", "NDC-0001", 11240000],
  );
  // Its value was not recorded before the ERP: no certificate is offered.
  assert.deepEqual([closed.can.close, closed.can.certificate], [false, false]);
  assert.deepEqual(
    [closed.noDues.rows[3].by, closed.noDues.rows[3].word],
    ["Suresh K", "Nil"],
  );
  assert.deepEqual(
    (await qs("ctr/closures?" + road)).rows.map((r) => [
      r.reference,
      r.noDues,
      r.word,
    ]),
    [
      ["WOP-0002", "", "Live"],
      ["WOP-0003", "NDC-0001", "Closed"],
    ],
  );
  const lakeQs = await as("pavan.r"),
    first = await lakeQs(closing("WOP-0001")),
    second = await qs(closing("WOP-0002"));
  assert.equal(row(first, "ADVANCE").amountPaise, 52773000);
  assert.deepEqual(
    row(first, "NOTES").lines.map((l) => [l.reference, l.words]),
    [["SDN-0003", "Disputed"]],
  );
  assert.deepEqual(
    row(first, "NCRS").lines.map((l) => [l.reference, l.words]),
    [["NCR-0019", "Honeycombing at beam B14 of slab 12, found when the shuttering came off"]],
  );
  // The steel of the free issue came back on the bill.
  assert.deepEqual(
    [row(first, "MATERIAL").word, row(first, "MATERIAL").note],
    ["Clear", "Recovered on SRA-0001"],
  );
  assert.deepEqual(open(first), ["NOTES", "ADVANCE", "NCRS", "GUARANTEES"]);
  assert.equal(row(second, "ADVANCE").amountPaise, 24321000);
  assert.deepEqual(
    row(second, "MEASUREMENTS").lines.map((l) => l.reference),
    ["JMS-0003"],
  );
  assert.deepEqual(row(second, "NCRS").lines.map((l) => l.reference), ["NCR-0022"]);
  assert.deepEqual(open(second), ["MEASUREMENTS", "ADVANCE", "NCRS", "GUARANTEES"]);
});
test("the right to see, the right to make, and the other project", async () => {
  const quality = await as("deepa.s"),
    keeper = await as("yadagiri.m"),
    lakeQs = await as("pavan.r");
  await quality("ctr/no-dues", "POST", { workOrderId: "WOP-0002" }, 403);
  await quality(closing("WOP-0002"), "POST", {}, 403);
  await keeper("ctr/work-orders/WOP-0002/close", "POST", {}, 403);
  await keeper(
    "ctr/completion-certificates",
    "POST",
    { workOrderId: "WOP-0003" },
    403,
  );
  await lakeQs("ctr/closures?" + road, "GET", undefined, 403);
  await lakeQs("ctr/no-dues?" + road, "GET", undefined, 403);
  await lakeQs("ctr/no-dues/NDC-0001", "GET", undefined, 403);
  await lakeQs(closing("WOP-0002"), "GET", undefined, 403);
  // Nobody of the shop floor sees it.
  const operator = await as("naveen.k");
  await operator("ctr/no-dues/NDC-0001", "GET", undefined, 403);
});
test("Quality answers from My day, the managers approve, and the retention goes on", async () => {
  const quality = await as("deepa.s"),
    dues = one("SELECT * FROM ctr_closures WHERE reference='NDC-0001'"),
    release = one(
      "SELECT * FROM ctr_retention_releases WHERE reference='RTR-0001'",
    );
  const day = await quality("ui/my-day?" + road),
    mine = day.sections.find((s) => s.code === "ctr.no_dues");
  assert.equal(mine.rows[0].title, "NDC-0001 · Sri Ganga Earthworks");
  assert.deepEqual(
    [mine.rows[0].noDues.department, mine.rows[0].noDues.open],
    ["Quality", []],
  );
  // The next department has no row yet.
  const fin = await as("lakshmi.v");
  assert.equal(
    (await fin("ui/my-day?" + road)).sections.some(
      (s) => s.code === "ctr.no_dues",
    ),
    false,
  );
  // An open NCR of the firm: nil is refused by the server.
  run(
    `INSERT INTO qa_ncrs(id,company_id,project_id,created_by,created_at,updated_by,updated_at,reference,severity,status,location,responsible_type,responsible_id,defect)
     VALUES ('ncr-close','CLS','NH44-B','q','2026-12-18','q','2026-12-18','NCR-NH-9','MAJOR','OPEN','Pier 2','WORK_ORDER',?,'Loose fill')`,
    order("WOP-0003").id,
  );
  const page = await quality("ctr/no-dues/NDC-0001");
  assert.deepEqual(
    page.acting.open.map((l) => [l.reference, l.words]),
    [["NCR-NH-9", "Loose fill"]],
  );
  await act("deepa.s", "CTR_NO_DUES", dues.id, {}, 409);
  // The order is closed: an amount cannot become a note on a next bill.
  await act(
    "deepa.s",
    "CTR_NO_DUES",
    dues.id,
    { amountPaise: 100, comment: "Repair" },
    409,
  );
  run("UPDATE qa_ncrs SET status='CLOSED' WHERE id='ncr-close'");
  // The release waits for the no-dues before it reaches Finance.
  const qs = await as("mounika.s");
  await qs("ctr/retention-releases/" + release.id + "/submit", "POST", {});
  await act("gopal.k", "CTR_RET_RELEASE", release.id);
  await act("deepa.s", "CTR_RET_RELEASE", release.id);
  await act("venkat.s", "CTR_RET_RELEASE", release.id, {}, 409);
  await act("deepa.s", "CTR_NO_DUES", dues.id);
  await act("venkat.s", "CTR_NO_DUES", dues.id);
  await act("lakshmi.v", "CTR_NO_DUES", dues.id);
  const done = await qs("ctr/no-dues/NDC-0001");
  assert.deepEqual(
    [done.state, done.rows.map((r) => r.word).join()],
    ["APPROVED", "Nil,Nil,Nil,Nil,Nil,Nil"],
  );
  assert.equal(
    one("SELECT count(*) n FROM wf_outbox WHERE event='ctr.nodues.approved'").n,
    1,
  );
  await act("venkat.s", "CTR_RET_RELEASE", release.id);
  const print = await qs("ctr/no-dues/NDC-0001/print?view=pages");
  assert.equal(print.faults, 0);
});
let dues2, noteId;
test("each department: nil, an amount that makes a debit note, and a return", async () => {
  const qs = await as("mounika.s");
  const body = { workOrderId: "WOP-0002" },
    made = await qs("ctr/no-dues", "POST", body, 201);
  dues2 = made.id;
  assert.equal(made.reference, "NDC-0002");
  await qs("ctr/no-dues", "POST", body, 409);
  await qs("ctr/no-dues/" + dues2 + "/submit", "POST", {});
  await qs("ctr/no-dues/" + dues2 + "/submit", "POST", {}, 409);
  // Only the person of the step answers.
  await act("srinu.m", "CTR_NO_DUES", dues2, {}, 403);
  // Generic approval is the word nil.
  await act("yadagiri.m", "CTR_NO_DUES", dues2);
  await act("srinu.m", "CTR_NO_DUES", dues2, { amountPaise: -1 }, 422);
  await act("srinu.m", "CTR_NO_DUES", dues2, { amountPaise: 250000 }, 422);
  await act("srinu.m", "CTR_NO_DUES", dues2, {
    amountPaise: 250000,
    comment: "Two hired pumps came back broken",
  });
  let page = await qs("ctr/no-dues/" + dues2);
  noteId = page.rows[1].note.id;
  assert.deepEqual(
    [page.rows[1].word, page.rows[1].amountPaise, page.rows[1].note.state],
    ["Amount", 250000, "DRAFT"],
  );
  const note = await qs("ctr/debit-notes/" + noteId);
  assert.deepEqual(
    [note.amount, note.words, note.order, note.maker, note.costCode.code],
    [
      250000,
      "Two hired pumps came back broken",
      "WOP-0002",
      "Mounika S",
      "PLT-OWN",
    ],
  );
  assert.equal(note.canSend, true);
  // Sent back: every department looks again and the unsent note is taken back.
  await act("rafi.k", "CTR_NO_DUES", dues2, { action: "return" }, 422);
  await act("rafi.k", "CTR_NO_DUES", dues2, {
    action: "return",
    comment: "The camp is not vacated",
  });
  page = await qs("ctr/no-dues/" + dues2);
  assert.deepEqual(
    [page.state, page.sentBack, page.canSubmit],
    ["DRAFT", "The camp is not vacated", true],
  );
  await qs("ctr/no-dues/" + dues2 + "/submit", "POST", {});
  await act("yadagiri.m", "CTR_NO_DUES", dues2);
  await act("srinu.m", "CTR_NO_DUES", dues2, {
    amountPaise: 200000,
    comment: "One hired pump came back broken",
  });
  assert.equal(
    one("SELECT state FROM ctr_debit_notes WHERE id=?", noteId).state,
    "CANCELLED",
  );
  page = await qs("ctr/no-dues/" + dues2);
  noteId = page.rows[1].note.id;
  await act("rafi.k", "CTR_NO_DUES", dues2);
  await act("suresh.k", "CTR_NO_DUES", dues2);
  // NCR-0022 on the piles of this order is not closed yet: Quality cannot say nil.
  await act("deepa.s", "CTR_NO_DUES", dues2, {}, 409);
  const ncr = one("SELECT id FROM qa_ncrs WHERE reference='NCR-0022'").id;
  await act("murali.d", "QA_NCR_CLOSURE", ncr);
  await act("venkat.s", "QA_NCR_CLOSURE", ncr);
  await act("deepa.s", "CTR_NO_DUES", dues2);
  await act("venkat.s", "CTR_NO_DUES", dues2);
  // Accounts cannot say nil while the note is open.
  await act("lakshmi.v", "CTR_NO_DUES", dues2, {}, 409);
  run(
    "UPDATE ctr_debit_notes SET state='APPROVED',approved_on='2026-12-18' WHERE id=?",
    noteId,
  );
  await act("lakshmi.v", "CTR_NO_DUES", dues2);
  assert.equal((await qs("ctr/no-dues/" + dues2)).state, "APPROVED");
});
let finalId;
test("the final measurement, its saving and excess, and the final bill", async () => {
  const qs = await as("mounika.s"),
    o = order("WOP-0002"),
    path = closing("WOP-0002"),
    sheet = one("SELECT * FROM ctr_measurements WHERE reference='JMS-0003'");
  // The work goes on until March: the reason is written down.
  await qs(path, "POST", {}, 422);
  const reason = "The client stopped the remaining piles";
  let x = await qs(path, "POST", { reason });
  assert.deepEqual([x.started.by, x.started.why], ["Mounika S", reason]);
  await qs(path, "POST", { final: true }, 409);
  // A final sheet never goes above the order.
  run(
    "UPDATE ctr_measurements SET state='APPROVED',signed_at='2026-12-18T09:00:00.000Z',signed_by='Ravi',checked_on='2026-12-18',review_json=json_object('approvedOn','2026-12-18') WHERE id=?",
    sheet.id,
  );
  const [item] = db
      .prepare(
        "SELECT * FROM ctr_work_order_items WHERE work_order_id=? ORDER BY position",
      )
      .all(o.id),
    set = (milli) =>
      run(
        "UPDATE ctr_work_order_items SET quantity_milli=? WHERE id=?",
        milli,
        item.id,
      );
  set(1000);
  x = await qs(path);
  assert.equal(x.final.items[0].word, "Excess");
  await qs(path, "POST", { final: true }, 409);
  set(item.quantity_milli);
  // An item without any measurement asks for the reason.
  const last = one(
    "SELECT id,certified_milli FROM ctr_work_order_items WHERE id=?",
    x.final.items[1].id,
  );
  run("UPDATE ctr_work_order_items SET certified_milli=0 WHERE id=?", last.id);
  const lines = one(
    "SELECT count(*) n FROM ctr_measurement_lines WHERE work_order_item_id=? AND deleted_at IS NULL",
    last.id,
  ).n;
  if (!lines) await qs(path, "POST", { final: true }, 422);
  run(
    "UPDATE ctr_work_order_items SET certified_milli=? WHERE id=?",
    last.certified_milli,
    last.id,
  );
  x = await qs(path, "POST", { final: true });
  assert.deepEqual([x.final.sheet.reference, x.final.done], ["JMS-0003", true]);
  const saved = x.final.items[0];
  assert.equal(saved.word, "Saving");
  assert.equal(saved.differenceMilli, saved.finalMilli - saved.orderedMilli);
  assert.equal(
    saved.differencePaise,
    Math.round((saved.differenceMilli * item.rate_paise) / 1000),
  );
  // The final bill: not without the no-dues, then the whole advance on it.
  const pool = await qs(
      "ctr/sub-bills?" + road + "&entry=1&workOrderId=" + o.id,
    ),
    bill = await qs(
      "ctr/sub-bills",
      "POST",
      {
        projectId: "NH44-B",
        workOrderId: o.id,
        kind: "FINAL",
        lineIds: pool.available.map((l) => l.id),
        invoice: { number: "KP/76", date: "2026-12-18" },
      },
      201,
    );
  finalId = bill.id;
  const figure = (code) => bill.figures.rows.find((r) => r.code === code);
  assert.equal(figure("ADVANCE").amount, 24321000);
  assert.equal(figure("ADVANCE").left, 0);
  assert.equal(figure("DEBIT").amount, 200000);
  assert.equal(
    bill.figures.release.heldPaise,
    x.retention.heldPaise + (figure("RETENTION")?.amount ?? 0),
  );
  assert.match(bill.figures.release.dueOn, /^20\d\d-\d\d-\d\d$/);
  const submit = "ctr/sub-bills/" + finalId + "/submit";
  run("UPDATE ctr_closures SET state='SUBMITTED' WHERE id=?", dues2);
  await qs(submit, "POST", {}, 409);
  run("UPDATE ctr_closures SET state='APPROVED' WHERE id=?", dues2);
  run("UPDATE ctr_measurements SET final=0 WHERE id=?", sheet.id);
  await qs(submit, "POST", {}, 409);
  run("UPDATE ctr_measurements SET final=1 WHERE id=?", sheet.id);
  await qs("ctr/work-orders/WOP-0002/close", "POST", {}, 409);
  const sent = await qs(submit, "POST", {});
  // Whatever its amount, the Project Director decides a final bill.
  assert.equal(
    sent.protocol.steps.find((s) => s.role === "PD").state,
    "PENDING",
  );
});
test("closing sets the rest of the commitment free once and starts the defects period", async () => {
  const qs = await as("mounika.s"),
    o = order("WOP-0002"),
    path = "ctr/work-orders/WOP-0002/close";
  for (const step of (await qs("ctr/sub-bills/" + finalId)).protocol.steps)
    if (step.state !== "SKIPPED") {
      const invoice = one(
          "SELECT bill_json FROM ctr_bills WHERE id=?",
          finalId,
        ),
        open = JSON.parse(invoice.bill_json).comparison.some((l) => l.open);
      await act(
        { SE: "gopal.k", PM: "venkat.s", ACCMGR: "lakshmi.v", PD: "mahesh.r" }[
          step.role
        ],
        "CTR_SUB_BILL",
        finalId,
        step.role === "ACCMGR" && open
          ? { acceptDifference: true, comment: "Rounded by the firm" }
          : {},
      );
    }
  let x = await qs(closing("WOP-0002"));
  assert.equal(x.bill.state, "APPROVED");
  assert.deepEqual(open(x), ["GUARANTEES"]);
  await qs(path, "POST", {}, 409);
  // Finance gives the guarantee back; nobody else can.
  const bg = one(
      "SELECT * FROM ctr_sub_guarantees WHERE work_order_id=?",
      o.id,
    ),
    back = "ctr/sub-guarantees/" + bg.id + "/actions";
  await qs(back, "POST", { action: "RETURN", version: bg.version }, 403);
  const fin = await as("lakshmi.v");
  assert.equal(
    (await fin(back, "POST", { action: "RETURN", version: bg.version }))
      .returned,
    "2026-12-18",
  );
  await fin(back, "POST", { action: "EXTEND", version: bg.version + 1 }, 409);
  const openCost = () =>
    one(
      "SELECT count(*) n FROM wf_outbox WHERE event='ctr.workorder.closed' AND json_extract(payload,'$.docNo')='WOP-0002'",
    ).n;
  assert.equal(openCost(), 0);
  x = await qs(path, "POST", {});
  assert.deepEqual([x.state, x.protocol.waitingWith.role], ["SUBMITTED", "SE"]);
  await qs(path, "POST", {}, 409);
  await act("gopal.k", "CTR_WO_CLOSE", x.id);
  // Something opens again on the way: the next step is stopped.
  run("UPDATE ctr_measurements SET state='TO_SIGN' WHERE reference='JMS-0003'");
  await act("venkat.s", "CTR_WO_CLOSE", x.id, {}, 409);
  run("UPDATE ctr_measurements SET state='BILLED' WHERE reference='JMS-0003'");
  await act("venkat.s", "CTR_WO_CLOSE", x.id);
  await act("lakshmi.v", "CTR_WO_CLOSE", x.id);
  assert.equal(order("WOP-0002").state, "APPROVED");
  await act("mahesh.r", "CTR_WO_CLOSE", x.id);
  const after = order("WOP-0002");
  assert.deepEqual([after.state, after.closed_on], ["CLOSED", "2026-12-18"]);
  const events = openCost();
  assert.ok(events > 0);
  x = await qs(closing("WOP-0002"));
  assert.ok(x.released > 0);
  const free = one(
    "SELECT sum(json_extract(payload,'$.releasedCommitment')) n FROM wf_outbox WHERE event='ctr.workorder.closed' AND json_extract(payload,'$.docNo')='WOP-0002'",
  ).n;
  assert.equal(free, x.released);
  const part = one(
    "SELECT * FROM ctr_defect_parts WHERE work_order_id=? AND deleted_at IS NULL",
    o.id,
  );
  assert.deepEqual(
    [part.start_on, part.end_on, part.share_bp],
    ["2026-12-18", x.retention.dueOn, 10000],
  );
  assert.equal(after.retention_due_on, part.end_on);
  assert.ok(x.rating);
  // Closed once: neither the button nor the server closes it again.
  assert.equal(x.can.close, false);
  await qs(path, "POST", {}, 409);
  assert.equal(openCost(), events);
  await qs(
    "ctr/measurements",
    "POST",
    { projectId: "NH44-B", workOrderId: o.id, lines: [] },
    403,
  );
});
test("the completion certificate, its remarks and its print", async () => {
  const qs = await as("mounika.s"),
    body = { workOrderId: "WOP-0002" };
  // WOP-0003 was closed before the ERP: its value is not recorded here.
  await qs(
    "ctr/completion-certificates",
    "POST",
    { workOrderId: "WOP-0003" },
    409,
  );
  assert.deepEqual(
    (await qs("ctr/completion-certificates?" + road)).orders.map(
      (r) => r.reference,
    ),
    ["WOP-0002"],
  );
  const c = await qs("ctr/completion-certificates", "POST", body, 201);
  assert.equal(c.reference, "SCC-0001");
  await qs("ctr/completion-certificates", "POST", body, 409);
  assert.deepEqual([c.from, c.to], ["2025-08-01", "2026-12-18"]);
  assert.equal(
    c.valuePaise,
    one(
      "SELECT sum(certified_paise) n FROM ctr_work_order_items WHERE work_order_id=?",
      order("WOP-0002").id,
    ).n +
      one(
        "SELECT sum(gross_paise) n FROM ctr_bills WHERE work_order_id=? AND state='APPROVED'",
        order("WOP-0002").id,
      ).n,
  );
  assert.equal(c.items.length, 3);
  await qs("ctr/completion-certificates/" + c.id + "/submit", "POST", {});
  await act("gopal.k", "CTR_SUB_CERT", c.id);
  await act("venkat.s", "CTR_SUB_CERT", c.id, {
    comment: "Good work on the deep piles",
  });
  await act("mahesh.r", "CTR_SUB_CERT", c.id);
  const done = await qs("ctr/completion-certificates/SCC-0001");
  assert.deepEqual(
    [done.state, done.remarks],
    ["APPROVED", "Good work on the deep piles"],
  );
  assert.equal(
    (await qs("ctr/completion-certificates/" + c.id + "/print?view=pages"))
      .faults,
    0,
  );
  assert.deepEqual(
    (await qs("ctr/completion-certificates?" + road)).rows.map((r) => [
      r.reference,
      r.word,
    ]),
    [["SCC-0001", "Approved"]],
  );
  const lakeQs = await as("pavan.r");
  await lakeQs(
    "ctr/completion-certificates/" + c.id + "/print",
    "GET",
    undefined,
    403,
  );
});
test("switched off, an order closes on the final bill and the Project Manager", async () => {
  run(
    "INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,created_by,updated_at,updated_by) VALUES ('opt-close','CLS','LVR-A','ctr.opt.closure_no_dues','false','Not used on this site','2026-12-18','m','2026-12-18','m')",
  );
  const qs = await as("pavan.r"),
    path = "ctr/work-orders/WOP-0001/close";
  let x = await qs(closing("WOP-0001"));
  assert.deepEqual([x.enabled, x.rows], [false, []]);
  assert.deepEqual(x.blockers, ["Final bill not approved"]);
  await qs(closing("WOP-0001"), "POST", {}, 409);
  await qs("ctr/no-dues", "POST", { workOrderId: "WOP-0001" }, 409);
  await qs(path, "POST", {}, 409);
  run(
    "UPDATE ctr_bills SET state='APPROVED',approved_on='2026-12-18',final=1 WHERE reference='SRA-0001'",
  );
  x = await qs(path, "POST", {});
  assert.deepEqual(
    x.protocol.steps.map((s) => [s.role, s.state]),
    [
      ["SE", "SKIPPED"],
      ["PM", "WAITING"],
      ["ACCMGR", "SKIPPED"],
      ["PD", "SKIPPED"],
    ],
  );
  await act("ramesh.p", "CTR_WO_CLOSE", x.id);
  assert.equal(order("WOP-0001").state, "CLOSED");
  assert.equal((await qs("ctr/no-dues?" + lake)).enabled, false);
});
