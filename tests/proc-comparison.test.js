import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { login, db, actor } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  chooseVendors,
  comparisonPdf,
  createComparison,
  listComparisons,
  oneComparison,
  submitComparison,
} from "../src/server/modules/proc/comparisons.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const deps = withProc(
  withBudget({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
);
const flow = workflow(deps),
  one = (who, id) => oneComparison(deps, actor(who), id),
  docType = "PROC_COMPARISON";
let n = 0;
const act = (who, docId, action, comment = "Checked the rates") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType, docId }).taskId,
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
const choose = (who, c, lines, version = c.version) =>
  atomic(db, () => chooseVendors(deps, actor(who), c.id, { version, lines }));
test("the demo statements: rank by landed rate, budget rate and gate words", () => {
  const seen = (who, id) => {
    const c = one(who, id),
      [l] = c.lines;
    return [
      c.amountPaise,
      l.budgetRatePaise,
      l.differencePaise,
      l.gateWords,
      l.offers.map((o) => [o.vendor, o.landedPaise, o.rank, o.chosenMilli]),
    ];
  };
  // Cement is in bags: ₹309.00 a bag is ₹6,180.00 a tonne.
  assert.deepEqual(seen("ramesh.p", "CS-0018"), [
    395520000,
    35000,
    -52480000,
    "Within budget · Rev 0",
    [
      ["Godavari Cement Agencies", 30900, 1, 12800000],
      ["Nalgonda Cement Traders", 31050, 2, 0],
      ["Krishna Cement Distributors", 31200, 3, 0],
    ],
  ]);
  assert.deepEqual(seen("ramesh.p", "CS-0019"), [
    153780000,
    6695000,
    6490000,
    "The order will need Rev 1: ₹64,900.00 more than Rev 0 has",
    [
      ["Deccan TMT Traders", 6990000, 1, 22000],
      ["Rayalaseema Steel Stockists", 7105000, 2, 0],
    ],
  ]);
  // Deccan has the lower bare rate, and still comes second.
  assert.deepEqual(seen("venkat.s", "CS-0021"), [
    287539200,
    6350000,
    -5068800,
    "Within budget · Rev 0",
    [
      ["Rayalaseema Steel Stockists", 6240000, 1, 46080],
      ["Deccan TMT Traders", 6325000, 2, 0],
    ],
  ]);
  assert.deepEqual(
    listComparisons(deps, actor("rajesh.b"), {}).rows.map((r) => [
      r.reference,
      r.label,
      r.waitingWith.join(),
    ]),
    [
      ["CS-0021", "Waiting for approval", "Venkat S"],
      ["CS-0019", "Approved", ""],
      ["CS-0018", "Approved", ""],
      ["CS-0016", "Approved", ""],
    ],
  );
});
test("the Project Director signs only from 25 lakh", () => {
  const states = (id) =>
    Object.fromEntries(
      flow
        .protocol(actor("ramesh.p"), {
          docType,
          docId: one("ramesh.p", id).id,
        })
        .steps.map((s) => [s.code, s.state]),
    );
  assert.equal(states("CS-0018").PD, "APPROVED");
  assert.equal(states("CS-0019").PD, "SKIPPED");
});
test("a choice that is not the lowest needs a reason, a split adds up", () => {
  let c = one("anand.k", "CS-0021");
  refuses(() => choose("anand.k", c, []), 409, /sent back/);
  act("venkat.s", c.id, "return");
  c = one("anand.k", c.id);
  const [line] = c.lines,
    [low, high] = line.offers;
  const pick = (offer, quantityMilli, reason) => ({
    lineId: line.id,
    quoteLineId: offer.quoteLineId,
    quantityMilli,
    reason,
  });
  refuses(() => choose("anand.k", c, [pick(high, 46080)]), 422, /10 letters/);
  refuses(
    () => choose("anand.k", c, [pick(high, 46080, "Nearer")]),
    422,
    /10 letters/,
  );
  refuses(
    () =>
      choose("anand.k", c, [
        pick(low, 30000),
        pick(high, 16000, "Quicker delivery for Pier P8"),
      ]),
    422,
    /add up/,
  );
  refuses(() => choose("rajesh.b", c, [pick(low, 46080)]), 403, /person who/);
  const before = c.version;
  c = choose("anand.k", c, [
    pick(low, 30000),
    pick(high, 16080, "Quicker delivery for Pier P8"),
  ]);
  assert.equal(c.notLowest, true);
  assert.deepEqual(c.chosen, [
    "Rayalaseema Steel Stockists",
    "Deccan TMT Traders",
  ]);
  // 30.000 MT at ₹62,400.00 and 16.080 MT at ₹63,250.00.
  assert.equal(c.amountPaise, 187200000 + 101706000);
  refuses(
    () => choose("anand.k", c, [pick(low, 46080)], before),
    409,
    /changed/,
  );
  c = submitComparison(deps, actor("anand.k"), c.id, "again");
  assert.equal(c.state, "SUBMITTED");
  assert.equal(
    db.prepare("SELECT amount FROM wf_instances WHERE doc_id=?").get(c.id)
      .amount,
    c.amountPaise,
  );
  // An approver reads the reason and cannot change the choice.
  assert.equal(
    one("rajesh.b", c.id).lines[0].offers[1].reason,
    "Quicker delivery for Pier P8",
  );
  for (const who of ["rajesh.b", "venkat.s", "lakshmi.v", "mahesh.r"])
    act(who, c.id, "approve");
  assert.equal(one("anand.k", c.id).state, "APPROVED");
});
test("the gate is told and stops nothing, and commits nothing", () => {
  const c = one("sunil.t", "CS-0019"),
    committed = () =>
      db
        .prepare(
          "SELECT count(*) n,sum(amount_paise) p FROM bud_cost_entries WHERE doc_no LIKE 'CS-%'",
        )
        .get().n;
  assert.equal(c.lines[0].gateResult, "Blocked");
  assert.equal(c.state, "APPROVED");
  assert.equal(committed(), 0);
});
test("one statement per closed request, with rights and projects", async () => {
  const make = (who, rfq) =>
    atomic(db, () => createComparison(deps, actor(who), rfq, "make-" + n++));
  refuses(() => make("sunil.t", "RFQ-0031"), 409, /has a statement/);
  refuses(() => make("ramesh.p", "RFQ-0031"), 403, /denied/);
  refuses(() => one("sunil.t", "CS-0021"), 403, /denied/);
  refuses(() => one("kiran.j", "CS-0018"), 403, /denied/);
  db.exec(
    "UPDATE proc_comparisons SET state='WITHDRAWN' WHERE reference='CS-0018'",
  );
  const api = await login("sunil.t"),
    c = await api("proc/rfqs/RFQ-0031/comparison", "POST", {}, 201);
  assert.equal(c.reference, "CS-0022");
  assert.equal(c.lines[0].offers[0].chosenMilli, 12800000);
  const sent = await api(
    "proc/comparisons/" + c.id + "/submit",
    "POST",
    {},
    202,
  );
  assert.equal(sent.label, "Waiting for approval");
  db.exec("UPDATE proc_rfqs SET state='SENT' WHERE reference='RFQ-0031'");
  refuses(() => make("sunil.t", "RFQ-0031"), 409, /Close the request/);
});
test("the PDF carries the names of the protocol", async () => {
  const { bytes, fileName } = await comparisonPdf(
    deps,
    actor("ramesh.p"),
    "CS-0019",
  );
  assert.equal(fileName, "CS-0019.pdf");
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
  const saved = JSON.parse(
    db
      .prepare(
        "SELECT result_json r FROM core_report_signoffs ORDER BY rowid DESC LIMIT 1",
      )
      .get().r,
  );
  assert.deepEqual(
    saved.signOff.map((s) => s.name),
    ["Sunil T", "Rajesh B / Ramesh P", "Lakshmi V"],
  );
  assert.equal(saved.approved, true);
});
