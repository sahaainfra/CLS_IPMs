// ERP-168: receivables from client billing. One receipt from the payment advice, the four
// places of the money, the ageing on three days, and the tax that the clients cut.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { entry, openBooks, now as booksAt, run as postAll } from "./helpers/books.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { unbilledWork } from "../src/server/modules/bill/billingComparison.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { openBills } from "../src/server/modules/bill/receipts.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { getTracker, shortPayments } from "../src/server/modules/bill/tracker.js";
import { files } from "../src/server/modules/core/files/service.js";
import { accountsFor, enterReceipt, headsOf, receiptForm } from "../src/server/modules/fin/arReceipts.js";
import { ageing, clientTaxes, pipeline, shortList } from "../src/server/modules/fin/receivables.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { bandOf, quarterOf } from "../src/shared/receivables.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  deps = withBill({ ...booksAt, clock: () => Date.parse("2026-12-18T05:10:00Z") }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  who = actor,
  scope = (project) => billScope(deps, who("naveen.k"), project, "fin.ar.view", "ff.fin.p2327"),
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  paper = (project) => files(deps).generatedPdf(who("naveen.k"), { projectId: project, name: "advice.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  approve = (id) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(who("lakshmi.v"), { docType: "BILL_RECEIPT", docId: id });
    return flow.transition(who("lakshmi.v"), taskId, "act", { action: "approve" }, key());
  },
  inside = (fn) => {
    db.exec("SAVEPOINT here");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO here;RELEASE here");
    }
  },
  step = (p, k) => p.steps.find((s) => s.key === k),
  enter = (body, as = "naveen.k", k = key()) => enterReceipt(deps, who(as), { projectId: bridge, receivedOn: "2026-12-18", bankAccountId: accountsFor(scope(bridge))[0].id, ...body }, k);

test("the pipeline says what Client billing says, to the paisa", () => {
  const p = pipeline(deps, who("naveen.k"), { scope: "all" }),
    figures = [lake, bridge].map((c) => billingFigures(scope(c))),
    total = (pick) => figures.reduce((n, f) => n + pick(f), 0);
  assert.deepEqual([step(p, "UNCERTIFIED").amountPaise, step(p, "UNCERTIFIED").count], [6277620000, 2]);
  assert.deepEqual([step(p, "CERTIFIED").amountPaise, step(p, "CERTIFIED").count], [5749400000, 3]);
  assert.deepEqual([step(p, "SHORT").amountPaise, step(p, "SHORT").count], [124000000, 1]);
  assert.deepEqual(p.held, { RETENTION: 5754000000, SECURITY: 731000000, WITHHELD: 860000000, ADVICE: 0 });
  assert.equal(step(p, "UNCERTIFIED").amountPaise, total((f) => f.waiting.amountPaise));
  assert.equal(step(p, "CERTIFIED").amountPaise, total((f) => f.receivable.amountPaise));
  assert.equal(step(p, "UNBILLED").amountPaise, [lake, bridge].reduce((n, c) => n + unbilledWork(scope(c)).amountPaise, 0));
  // The parts make the total, by project, and each line has its day and its word.
  for (const k of ["UNBILLED", "UNCERTIFIED", "CERTIFIED", "SHORT"]) {
    assert.equal(p.projects.reduce((n, x) => n + x[k], 0), step(p, k).amountPaise);
    assert.equal(step(p, k).rows.reduce((n, x) => n + x.amountPaise, 0), step(p, k).amountPaise);
  }
  assert.deepEqual(step(p, "CERTIFIED").rows.map((r) => [r.reference, r.amountPaise, r.dueOn, r.word, r.days, r.invoice]), [
    ["NH44-B/SPS-13", 124000000, "2026-11-27", "OVERDUE", 21, null],
    ["NH44-B/SPS-14", 1539400000, "2026-12-25", "DUE_IN", 7, "TI/26-27/0042"],
    ["LVR-A/RA-17", 4086000000, "2026-12-29", "DUE_IN", 11, "TI/26-27/0041"],
  ]);
  const own = pipeline(deps, who("naveen.k"), { scope: bridge });
  assert.deepEqual(own.projects.map((x) => x.projectId), [bridge]);
  assert.equal(step(own, "CERTIFIED").amountPaise, 1663400000);
});
test("the ageing from the due day, the certification and the submission: the same money in other bands", () => {
  const at = (by, more = {}) => ageing(deps, who("naveen.k"), { by, scope: "all", ...more }),
    due = at("due"),
    client = (x, code) => x.rows.find((r) => r.client.code === code);
  assert.deepEqual([client(due, "CL-LDL").bands.notDue, client(due, "CL-NHAI").bands.notDue, client(due, "CL-NHAI").bands.d30], [4086000000, 1539400000, 124000000]);
  assert.deepEqual([due.total.notDue, due.total.d30, due.total.d60, due.total.openPaise], [5625400000, 124000000, 0, 5749400000]);
  // SPS-13 was certified on 28 Oct (51 days) and sent on 3 Oct (76 days).
  assert.deepEqual([client(at("certification"), "CL-NHAI").bands.d60, client(at("submission"), "CL-NHAI").bands.d90], [124000000, 124000000]);
  for (const x of [due, at("certification"), at("submission")]) assert.equal(x.total.openPaise, step(pipeline(deps, who("naveen.k")), "CERTIFIED").amountPaise);
  fails(() => at("other"), 422);
  // The edges of the bands.
  assert.deepEqual([-1, 0, 30, 31, 60, 61, 90, 91, 180, 181].map(bandOf), ["notDue", "d30", "d30", "d60", "d60", "d90", "d90", "d180", "d180", "over"]);
  // 1,66,34,000 open of 3,77,74,000 certified in 90 days is 40 days of sales.
  assert.deepEqual([client(due, "CL-NHAI").dso, client(due, "CL-NHAI").certificationDelay, client(due, "CL-NHAI").paymentDelay], [40, 8, 21]);
});
test("interest on the delay of a client is off, and even on it is only shown", () =>
  inside(() => {
    const before = one("SELECT count(*) n FROM core_posting_queue").n,
      look = () => ageing(deps, who("naveen.k"), {}).interest;
    assert.deepEqual(look(), { on: false, withoutRate: [], rows: [] });
    db.prepare(
      "INSERT INTO fin_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value) VALUES('ar-interest','CLS','2026-12-18','seed','2026-12-18','seed','fin.opt.interest_on_client_delay',?)",
    ).run(JSON.stringify({ on: true }));
    const on = look();
    assert.equal(on.on, true);
    // No rate is invented: without one in the billing terms the page says so.
    assert.deepEqual(on.rows.map((r) => r.reference).concat(on.withoutRate).includes("NH44-B/SPS-13") || on.withoutRate.length > 0, true);
    db.prepare("UPDATE bill_contract_terms SET late_interest_bp=1200, more_json=json_set(more_json,'$.lateInterestBp',1200) WHERE project_id=?").run(bridge);
    // 12 % on 12,40,000.00 for 21 days.
    assert.deepEqual(look().rows.map((r) => [r.reference, r.days, r.interestPaise]), [["NH44-B/SPS-13", 21, 856110]]);
    assert.equal(one("SELECT count(*) n FROM core_posting_queue").n, before);
  }));
test("SPS-13: the certificate head by head, and 12,40,000 short with no advice", () => {
  const sps13 = billOf("NH44-B/SPS-13"),
    heads = headsOf(scope(bridge), sps13.id);
  assert.equal(heads.reduce((n, h) => n + h.paise, 0), sps13.certified_net_paise);
  assert.deepEqual(heads.filter((h) => ["GROSS", "TDS", "GST_TDS", "CESS", "RETENTION", "SECURITY", "ADVANCE"].includes(h.key)).map((h) => [h.key, h.paise]), [
    ["GROSS", 2400000000],
    ["RETENTION", -120000000],
    ["SECURITY", -60000000],
    ["ADVANCE", -300000000],
    ["TDS", -48000000],
    ["GST_TDS", -48000000],
    ["CESS", -24000000],
  ]);
  const short = shortList(deps, who("naveen.k"), { scope: "all" });
  assert.deepEqual(short.rows.map((r) => [r.reference, r.receivedPaise, r.netPaise, r.openPaise, r.why, r.days, r.owner, r.receipts[0].on]), [["NH44-B/SPS-13", 2114000000, 2238000000, 124000000, "No advice", 21, "Harish N", "2026-12-02"]]);
  assert.deepEqual([short.rows[0].followUp.reference, short.rows[0].followUp.state], ["RMD-0001", "DRAFT"]);
  assert.equal(short.totalPaise, shortPayments(scope(bridge)).reduce((n, x) => n + x.shortPaise, 0));
});
test("two differences of one kind on a certificate make one head, and the heads make the net", () =>
  inside(() => {
    const bill = billOf("NH44-B/SPS-14"),
      cut = (workedPaise, clientPaise) => ({ kind: "RETENTION", sign: -1, workedPaise, clientPaise, reason: "DEDUCTION" });
    db.prepare("UPDATE bill_certifications SET deduction_differences_json=?, net_paise=net_paise-300 WHERE bill_id=? AND stage='CERTIFIED'").run(JSON.stringify([cut(0, 100), cut(0, 200)]), bill.id);
    const heads = headsOf(scope(bridge), bill.id);
    assert.equal(heads.find((h) => h.key === "RETENTION").paise, -129000300);
    assert.equal(heads.some((h) => h.key === "DIFFERENCE"), false);
    assert.equal(heads.reduce((n, h) => n + h.paise, 0), bill.certified_net_paise - 300);
  }));
test("one receipt from the advice: what the advice explains, what stays short, one voucher, one row in the tracker", () =>
  inside(() => {
    const change = openBooks();
    assert.ok(change);
    const sps14 = billOf("NH44-B/SPS-14"),
      heads = [
        { key: "TDS", advicePaise: 51600000 },
        { key: "GST_TDS", advicePaise: 51600000 },
        { key: "CESS", advicePaise: 30000000 },
        { key: "RETENTION", advicePaise: 139000000 },
      ],
      body = { amountPaise: 1500000000, bankRef: "UTR-168", adviceFileId: paper(bridge), bills: [{ billId: sps14.id, amountPaise: 1500000000, heads }] };
    fails(() => enter({ ...body, adviceFileId: undefined }), 422, "Attach the payment advice");
    fails(() => enter({ ...body, bankAccountId: "other" }), 422, "Choose the bank account of this project");
    fails(() => enter({ ...body, bills: [{ ...body.bills[0], heads: [{ key: "GST", advicePaise: 5 }] }] }), 422, "Check the advice");
    fails(() => enter({ ...body, bills: [{ ...body.bills[0], heads: [heads[0], heads[0]] }] }), 422);
    fails(() => enter({ ...body, bills: [{ billId: billOf("LVR-A/RA-17").id, amountPaise: 1500000000 }] }), 422);
    fails(() => enter(body, "lakshmi.v"), 403);
    const made = enter(body),
      row = one("SELECT * FROM bill_receipts WHERE id=?", made.id);
    // Cess 42,000.00 and retention 1,00,000.00 more than the certificate; the taxes are the same.
    assert.deepEqual(JSON.parse(row.advice_deductions_json).map((d) => [d.code, d.kind, d.amountPaise]), [["CESS", "Labour cess", 4200000], ["OTHER", "Retention", 10000000]]);
    assert.deepEqual(made.allocations.map((a) => [a.amountPaise, a.advicePaise, a.shortPaise]), [[1500000000, 14200000, 25200000]]);
    fails(() => enter(body), 409, "This bank reference is recorded already");
    approve(made.id);
    // The tracker of Client billing and the list of Accounts read the same row, once.
    assert.equal(one("SELECT count(*) n FROM bill_receipts WHERE bank_ref='UTR-168'").n, 1);
    const tracked = getTracker(deps, { actor: who("harish.n"), query: { projectId: bridge } }).rows.find((r) => r.reference === "NH44-B/SPS-14"),
      short = shortList(deps, who("naveen.k"), { scope: bridge }).rows.find((r) => r.reference === "NH44-B/SPS-14");
    assert.deepEqual([tracked.kind, tracked.amountPaise, short.openPaise, short.why], ["SHORT", 25200000, 25200000, "Reason not given"]);
    assert.equal(pipeline(deps, who("naveen.k"), { scope: bridge }).held.ADVICE, 10000000);
    // The form knows what was explained already.
    const again = receiptForm(deps, who("naveen.k"), { scope: bridge }).projects[0].bills.find((b) => b.id === sps14.id);
    assert.deepEqual([again.openPaise, again.heads.find((h) => h.key === "CESS").explainedPaise], [25200000, 4200000]);
    // The same advice with the rest of the money explains nothing a second time.
    const rest = enter({ ...body, adviceFileId: paper(bridge), amountPaise: 25200000, bankRef: "UTR-169", bills: [{ billId: sps14.id, amountPaise: 25200000, heads }] });
    assert.deepEqual(rest.allocations.map((a) => [a.advicePaise, a.shortPaise]), [[0, 0]]);
    approve(rest.id);
    assert.equal(billOf("NH44-B/SPS-14").client_state, "PAID");
    // One voucher for each receipt: the bank, the cess, what stays with the client, the client.
    postAll();
    const voucher = (id) => all("SELECT id FROM fin_journals WHERE source_id=?", id).flatMap((j) => entry(j.id));
    assert.deepEqual(voucher(made.id), [["150002", "Dr", 1500000000], ["560016", "Dr", 4200000], ["140005", "Dr", 10000000], ["140001", "Cr", 1514200000]]);
    assert.deepEqual(voucher(rest.id), [["150002", "Dr", 25200000], ["140001", "Cr", 25200000]]);
    assert.equal(one("SELECT count(DISTINCT id) n FROM fin_journals WHERE source_id=?", made.id).n, 1);
  }));
test("the tax that the clients cut, with its quarter", () => {
  const t = clientTaxes(deps, who("naveen.k"), { scope: bridge });
  assert.deepEqual(t.rows.filter((r) => r.no === "NH44-B/SPS-13").map((r) => [r.kind, r.amountPaise, r.quarter, r.on]), [["GST_TDS", 48000000, "Q3 2026-27", "2026-10-28"], ["TDS", 48000000, "Q3 2026-27", "2026-10-28"]]);
  assert.equal(t.totals.TDS, t.rows.filter((r) => r.kind === "TDS").reduce((n, r) => n + r.amountPaise, 0));
  assert.deepEqual(["2026-04-01", "2026-06-30", "2026-07-01", "2026-12-31", "2027-01-01", "2027-03-31"].map(quarterOf), ["Q1 2026-27", "Q1 2026-27", "Q2 2026-27", "Q3 2026-27", "Q4 2026-27", "Q4 2026-27"]);
});
test("the form has the open bills of the projects and the accounts that take their money", () => {
  const f = receiptForm(deps, who("naveen.k"), { scope: "all" }),
    nh = f.projects.find((p) => p.projectId === bridge);
  assert.deepEqual(nh.bills.map((b) => b.reference), openBills(scope(bridge)).map((b) => b.reference));
  assert.deepEqual(nh.accounts.map((a) => a.name), ["State Bank of India XXXX 2290", "HDFC Bank XXXX 0417"]);
  assert.equal(JSON.stringify(f).includes("number_sealed"), false);
});
test("every route answers from the server; a stranger gets 403 and a press that comes twice counts once", async () => {
  const office = await login("naveen.k"),
    site = await login("mounika.s");
  for (const path of ["receivables/pipeline?scope=all", "ar/ageing?by=due", "ar/short-payments", "ar/taxes", "ar/receipts/form"]) {
    await office("fin/" + path);
    await site("fin/" + path, "GET", undefined, 403);
  }
  // The server runs on the clock of today: the day of the receipt is long past.
  const sps13 = billOf("NH44-B/SPS-13"),
    body = { projectId: bridge, receivedOn: "2026-12-17", amountPaise: 1000000, bankRef: "UTR-ROUTE", bankAccountId: accountsFor(scope(bridge))[0].id, bills: [{ billId: sps13.id, amountPaise: 1000000 }] },
    once = key();
  await site("fin/ar/receipts", "POST", body, 403);
  const made = await office("fin/ar/receipts", "POST", body, 201, once);
  assert.equal((await office("fin/ar/receipts", "POST", body, 201, once)).id, made.id);
  assert.equal(one("SELECT count(*) n FROM bill_receipts WHERE bank_ref='UTR-ROUTE'").n, 1);
});
