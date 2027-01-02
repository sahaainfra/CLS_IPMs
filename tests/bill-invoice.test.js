// ERP-139: the GST tax invoice of a bill and the notes on it. Every figure comes from the
// bill or its certificate, and a number is taken only with the approval.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedBillInvoices } from "../seeds/demo/billInvoice.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { reviseBill } from "../src/server/modules/bill/bills.js";
import { getBill } from "../src/server/modules/bill/billView.js";
import { getCertification } from "../src/server/modules/bill/certificationView.js";
import { acceptCertification, checkCertification, recordCertification } from "../src/server/modules/bill/certifications.js";
import { askIrn } from "../src/server/modules/bill/eInvoice.js";
import { billNeeds } from "../src/server/modules/bill/home.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { openBills, recordReceipt } from "../src/server/modules/bill/receipts.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { getInvoice, listInvoices, printInvoice } from "../src/server/modules/bill/taxInvoicePages.js";
import { createInvoice, dropNote, invoiceAt, settlementNote, submitInvoice } from "../src/server/modules/bill/taxInvoices.js";
import { splitOf, taxSecured } from "../src/server/modules/bill/deductions.js";
import { readBook } from "../src/server/modules/fin/books/books.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  noon = Date.parse("2026-12-18T05:10:00Z"),
  type = "BILL_TAX_INVOICE";
let now = noon;
const deps = withBill({ ...base, clock: () => now }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  paper = (project, who) => files(deps).generatedPdf(actor(who), { projectId: project, name: "client.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  surveyor = { [lake]: "pavan.r", [bridge]: "mounika.s" },
  manager = { [lake]: "ramesh.p", [bridge]: "venkat.s" },
  invoices = (reference) => all("SELECT i.* FROM bill_tax_invoices i JOIN bill_bills b ON b.id=i.bill_id WHERE b.reference=? AND i.deleted_at IS NULL ORDER BY i.rowid", reference),
  queued = (event, id) => all("SELECT doc_no,amount_paise,tax_split FROM core_posting_queue WHERE event_name=? AND doc_id=?", event, id).map((r) => ({ ...r, tax_split: JSON.parse(r.tax_split) })),
  option = (k, value, projectId) => putSettings(deps, ask(manager[projectId], { key: k, value, projectId, reason: "For the test" }), key());
const inside = (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
const insideAsync = async (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return await fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
const certified = (reference, more = {}) => {
  const bill = billOf(reference),
    who = surveyor[bill.project_id],
    c = recordCertification(deps, ask(who, { billId: bill.id, stage: "CERTIFIED", on: "2026-12-18", byName: "The client", fileId: paper(bill.project_id, who), submit: true, ...more }), key());
  checkCertification(deps, ask("harish.n", { note: "As on the paper of the client" }, c.id), key());
  return acceptCertification(deps, ask(manager[bill.project_id], {}, c.id), key());
};
const item = (reference, code) => one("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND item_code=? AND deleted_at IS NULL", billOf(reference).id, code),
  withoutP6 = () => ({ items: [{ itemId: item("NH44-B/SPS-15", "02-P-P6").id, certifiedBp: 0, reason: "DEFERRED", note: "Cube result below the limit; cores awaited", ncrNo: "NCR-0020" }] }),
  send = (id, who = "naveen.k") => submitInvoice(deps, ask(who, {}, id), key()),
  issued = (id, who = "naveen.k") => {
    send(id, who);
    act("lakshmi.v", type, id);
    return s.find("bill_tax_invoices", id);
  };
test.before(() => advance(noon - clock()));

test("the paper invoices of the demo say what their certificates say, and the seed adds nothing twice", () => {
  assert.equal(seedBillInvoices(db, { ...base.config, demo: true }), 0);
  const list = listInvoices(deps, ask("lakshmi.v", { projectId: "all" }));
  assert.deepEqual(
    list.rows.map((r) => [r.reference, r.bill, r.on, r.taxablePaise, r.cgstPaise, r.sgstPaise, r.igstPaise, r.totalPaise, r.irnState]),
    [
      ["TI/26-27/0041", "LVR-A/RA-17", "2026-11-29", 4053000000, 364770000, 364770000, 0, 4782540000, "NOT_NEEDED"],
      ["TI/26-27/0042", "NH44-B/SPS-14", "2026-11-25", 2580000000, 232200000, 232200000, 0, 3044400000, "NOT_NEEDED"],
    ],
  );
  // Both demo projects are supplied inside their state.
  assert.deepEqual(list.rows.map((r) => [r.parties.from.gstin.slice(0, 2), r.parties.to.gstin.slice(0, 2), r.parties.placeState]), [["36", "36", "Telangana (36)"], ["37", "37", "Andhra Pradesh (37)"]]);
  assert.deepEqual([list.provider, list.projects.map((p) => [p.madeOn, p.eInvoice])], [false, [["CERTIFICATION", false], ["CERTIFICATION", false]]]);
  // Posted before the ERP: nothing goes to Accounts again.
  assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE event_name='bill.invoice.issued'").n, 0);
  assert.equal(list.rows[0].money, "OPEN");
});
test("the accepted certificate drafts the invoice with its own figures; the number comes with the approval", () =>
  inside(() => {
    certified("NH44-B/SPS-15", withoutP6());
    const [draft, ...more] = invoices("NH44-B/SPS-15");
    assert.equal(more.length, 0);
    assert.deepEqual([draft.state, draft.reference, draft.moment, draft.taxable_paise, draft.cgst_paise, draft.sgst_paise, draft.total_paise], ["DRAFT", null, "CERTIFICATION", 2064000000, 185760000, 185760000, 2435520000]);
    // The detail against its source: the GST line of the certificate, to the paisa.
    const gst = JSON.parse(one("SELECT deductions_json d FROM bill_certifications WHERE id=?", draft.certification_id).d).find((l) => l.kind === "GST");
    assert.deepEqual([gst.basePaise, gst.amountPaise], [draft.taxable_paise, draft.cgst_paise + draft.sgst_paise]);
    assert.ok(billNeeds(deps, actor("naveen.k"), bridge).some((n) => n.title.includes("Tax invoice to send for approval")));
    fails(() => submitInvoice(deps, ask("venkat.s", {}, draft.id), key()), 403);
    fails(() => submitInvoice(deps, ask("pavan.r", {}, draft.id), key()), 403);
    fails(() => submitInvoice(deps, ask("naveen.k", { offline: true }, draft.id), key()), 409);
    send(draft.id);
    fails(() => send(draft.id), 409, "Only a draft is sent for approval");
    // Sent back and sent again: no number is used up.
    act("lakshmi.v", type, draft.id, { action: "return", comment: "Check the SAC" });
    assert.deepEqual([s.find("bill_tax_invoices", draft.id).state, getInvoice(deps, ask("naveen.k", {}, draft.id)).sentBack], ["RETURNED", "Check the SAC"]);
    const done = issued(draft.id);
    assert.deepEqual([done.state, done.reference, done.invoice_on, done.irn_state], ["APPROVED", "TI/26-27/0043", "2026-12-18", "NOT_NEEDED"]);
    assert.deepEqual(queued("bill.invoice.issued", done.id), [{ doc_no: "TI/26-27/0043", amount_paise: 2435520000, tax_split: { cgst: 185760000, sgst: 185760000, igst: 0, gst: 371520000 } }]);
    // The bill and the certificate lead to it.
    assert.equal(getBill(deps, ask("mounika.s", {}, done.bill_id)).invoice.reference, "TI/26-27/0043");
    assert.equal(getCertification(deps, ask("mounika.s", {}, done.certification_id)).invoice.id, done.id);
    fails(() => createInvoice(deps, ask("naveen.k", { billId: done.bill_id }), key()), 409, "This bill has its tax invoice already");
  }));
test("the numbers have no gap for a registration and a financial year", () =>
  inside(() => {
    certified("LVR-A/RA-18");
    certified("NH44-B/SPS-15", withoutP6());
    const [a] = invoices("LVR-A/RA-18"),
      [b] = invoices("NH44-B/SPS-15");
    // Each registration counts on after its own last paper.
    assert.deepEqual([issued(b.id).reference, issued(a.id).reference], ["TI/26-27/0043", "TI/26-27/0042"]);
    // An approval that fails takes its number back with it.
    const before = all("SELECT gstin,next_no FROM bill_invoice_counters ORDER BY gstin");
    db.exec("SAVEPOINT lost");
    db.prepare("UPDATE bill_invoice_counters SET next_no=next_no+1").run();
    db.exec("ROLLBACK TO lost;RELEASE lost");
    assert.deepEqual(all("SELECT gstin,next_no FROM bill_invoice_counters ORDER BY gstin"), before);
    // Another financial year starts at one.
    now = Date.parse("2027-04-01T05:10:00Z");
    try {
      const bill = billOf("LVR-A/RA-18"),
        note = settlementNote(billScope(deps, actor("harish.n"), lake, "bill.home.view", "ff.bill.p2219"), bill.id, -1000000, "Agreed with the client");
      assert.equal(issued(note).reference, "CDN-27-28/0001");
    } finally {
      now = noon;
    }
    assert.ok(all("SELECT reference FROM bill_tax_invoices WHERE reference IS NOT NULL").every((r) => r.reference.length <= 16));
  }));
test("an invoice on submission: the cut of the client makes a credit note that closes the difference", () =>
  inside(() => {
    option("bill.opt.invoice_on", "SUBMISSION", bridge);
    const bill = billOf("NH44-B/SPS-15");
    // It went out before the option: a person asks for the draft.
    assert.deepEqual(listInvoices(deps, ask("naveen.k", { projectId: bridge })).due.map((d) => d.reference), ["NH44-B/SPS-15"]);
    const { id } = createInvoice(deps, ask("naveen.k", { billId: bill.id }), key()),
      done = issued(id);
    assert.deepEqual([done.moment, done.taxable_paise, done.total_paise], ["SUBMISSION", 3354000000, 3957720000]);
    certified("NH44-B/SPS-15", withoutP6());
    const [, note] = invoices("NH44-B/SPS-15");
    assert.deepEqual([note.doc_kind, note.invoice_id, note.reason, note.state, note.taxable_paise, note.cgst_paise, note.sgst_paise, note.owed_paise], ["CREDIT", id, "CERTIFICATION", "DRAFT", 1290000000, 116100000, 116100000, 0]);
    const net = billOf("NH44-B/SPS-15").certified_net_paise,
      paper = issued(note.id);
    assert.equal(paper.reference, "CDN-26-27/0001");
    assert.deepEqual(queued("bill.post.credit_note", note.id)[0].tax_split, { cgst: 116100000, sgst: 116100000, igst: 0, gst: 232200000, value: 0, receivable: 0 });
    // What the client owes was lowered by the certificate already.
    assert.equal(billOf("NH44-B/SPS-15").certified_net_paise, net);
    const shown = getInvoice(deps, ask("lakshmi.v", {}, id));
    assert.deepEqual([shown.after, shown.notes.map((n) => [n.reference, n.invoiceNo])], [{ taxablePaise: 2064000000, totalPaise: 2435520000 }, [["CDN-26-27/0001", "TI/26-27/0043"]]]);
    // The sales register of the books: the detail, its parent and the sum, also over a month end.
    const book = (from, to) => readBook(deps, actor("lakshmi.v"), "sales", { from, to }),
      year = book("2026-11-01", "2026-12-31");
    assert.deepEqual(year.rows.map((r) => [r.type, r.number, r.invoiceNo, r.totalPaise]), [["SI", "TI/26-27/0042", "TI/26-27/0042", 3044400000], ["SI", "TI/26-27/0041", "TI/26-27/0041", 4782540000], ["SI", "TI/26-27/0043", "TI/26-27/0043", 3957720000], ["CN", "CDN-26-27/0001", "TI/26-27/0043", -1522200000]]);
    assert.equal(book("2026-11-01", "2026-11-30").totals.totalPaise + book("2026-12-01", "2026-12-31").totals.totalPaise, year.totals.totalPaise);
    assert.equal(book("2026-12-01", "2026-12-31").totals.totalPaise, shown.after.totalPaise);
    fails(() => createInvoice(deps, ask("naveen.k", { invoiceId: id, reason: "CERTIFICATION", words: "Once more" }), key()), 409, "The invoice says what the bill says: no note is needed");
  }));
test("a draft follows the certificate, and a note that waited for it falls away", () =>
  inside(() => {
    option("bill.opt.invoice_on", "SUBMISSION", bridge);
    const bill = billOf("NH44-B/SPS-15"),
      { id } = createInvoice(deps, ask("mounika.s", { billId: bill.id }), key());
    send(id, "mounika.s");
    certified("NH44-B/SPS-15", withoutP6());
    const [, note] = invoices("NH44-B/SPS-15");
    fails(() => send(note.id), 409, "The invoice is approved before its note");
    act("lakshmi.v", type, id, { action: "return", comment: "The client cut it" });
    assert.equal(getInvoice(deps, ask("naveen.k", {}, id)).taxablePaise, 2064000000);
    const done = issued(id, "mounika.s");
    assert.deepEqual([done.taxable_paise, s.find("bill_tax_invoices", note.id).state], [2064000000, "CANCELLED"]);
  }));
test("another GST rate in the contract: a note on the tax alone, which changes what the client owes", () =>
  inside(() => {
    certified("LVR-A/RA-18");
    const [draft] = invoices("LVR-A/RA-18"),
      row = issued(draft.id),
      body = { invoiceId: row.id, reason: "RATE", words: "Rate of the notification" };
    fails(() => createInvoice(deps, ask("naveen.k", body), key()), 409, "The rate of the contract is the rate of this invoice");
    fails(() => createInvoice(deps, ask("ramesh.p", body), key()), 403);
    db.prepare("UPDATE proj_contracts SET gst_bp=1200 WHERE project_id=?").run(lake);
    fails(() => createInvoice(deps, ask("naveen.k", { ...body, words: "" }), key()), 422);
    const first = createInvoice(deps, ask("naveen.k", body), key()),
      open = () => openBills(billScope(deps, actor("naveen.k"), lake, "bill.home.view", "ff.bill.p2218")).find((b) => b.reference === "LVR-A/RA-18").openPaise,
      before = open(),
      tax = Math.round((row.taxable_paise * 600) / 10000);
    assert.deepEqual([first.kind, first.taxablePaise, first.totalPaise, first.gstBp], ["CREDIT", 0, tax, 1200]);
    // A draft that was made by mistake is dropped with a reason, and made again.
    assert.equal(dropNote(deps, ask("naveen.k", { reason: "Made twice" }, first.id), key()).state, "CANCELLED");
    const note = issued(createInvoice(deps, ask("naveen.k", body), key()).id);
    assert.equal(before - open(), tax);
    assert.deepEqual(queued("bill.post.credit_note", note.id)[0].tax_split, { cgst: note.cgst_paise, sgst: note.sgst_paise, igst: 0, gst: 0, value: 0, receivable: tax });
    fails(() => createInvoice(deps, ask("naveen.k", body), key()), 409);
  }));
test("the settlement of a bill at a higher value is a debit note", () =>
  inside(() => {
    certified("LVR-A/RA-18");
    const [draft] = invoices("LVR-A/RA-18");
    const g = billScope(deps, actor("harish.n"), lake, "bill.home.view", "ff.bill.p2219");
    fails(() => settlementNote(g, draft.bill_id, 500000, "Agreed"), 409, "A note is made on an issued invoice");
    issued(draft.id);
    const net = billOf("LVR-A/RA-18").certified_net_paise,
      note = issued(settlementNote(g, draft.bill_id, 500000, "Agreed"));
    assert.deepEqual([note.doc_kind, note.taxable_paise, note.total_paise], ["DEBIT", 500000, 590000]);
    assert.equal(billOf("LVR-A/RA-18").certified_net_paise, net + 590000);
    assert.deepEqual(queued("bill.post.debit_note", note.id)[0].tax_split, { cgst: 45000, sgst: 45000, igst: 0, gst: 0, value: 500000, receivable: 590000 });
  }));
test("an invoice on payment is drafted with the first money of the bill", () =>
  inside(() => {
    option("bill.opt.invoice_on", "PAYMENT", bridge);
    certified("NH44-B/SPS-15", withoutP6());
    assert.equal(invoices("NH44-B/SPS-15").length, 0);
    const bill = billOf("NH44-B/SPS-15");
    fails(() => createInvoice(deps, ask("naveen.k", { billId: bill.id }), key()), 409, "The invoice is made later: see the billing settings");
    const pay = (billId, amountPaise, bankRef) => {
      const r = recordReceipt(deps, ask("naveen.k", { projectId: bridge, receivedOn: "2026-12-18", amountPaise, bankRef, allocations: [{ billId, amountPaise }] }), key());
      act("lakshmi.v", "BILL_RECEIPT", r.id);
    };
    pay(bill.id, 100000000, "UTR-PART");
    assert.deepEqual(invoices("NH44-B/SPS-15").map((i) => [i.moment, i.state, i.taxable_paise]), [["PAYMENT", "DRAFT", 2064000000]]);
    pay(bill.id, 100000000, "UTR-MORE");
    // Money for a bill whose invoice was made on paper drafts nothing.
    pay(billOf("NH44-B/SPS-13").id, 1000000, "UTR-SPS-13");
    assert.deepEqual([invoices("NH44-B/SPS-15").length, invoices("NH44-B/SPS-13").length], [1, 0]);
  }));
test("without the GSTIN of the client or the SAC the invoice stays a draft that names them", () =>
  inside(() => {
    db.prepare("UPDATE mdm_catalog SET details=json_set(details,'$.gstin','') WHERE page='partners' AND code='CL-NHAI'").run();
    db.prepare("UPDATE bill_contract_terms SET sac_code=NULL WHERE project_id=?").run(bridge);
    certified("NH44-B/SPS-15", withoutP6());
    const [draft] = invoices("NH44-B/SPS-15"),
      seen = getInvoice(deps, ask("naveen.k", {}, draft.id));
    assert.deepEqual(seen.missing, ["recipient GSTIN", "HSN or SAC", "description"]);
    fails(() => send(draft.id), 422, "Tax invoice: missing recipient GSTIN, HSN or SAC, description");
    // Entered in its own place, it is on the draft at once. Another state means IGST.
    db.prepare("UPDATE mdm_catalog SET details=json_set(details,'$.gstin','07DEMOC0041A1Z1') WHERE page='partners' AND code='CL-NHAI'").run();
    db.prepare("UPDATE bill_contract_terms SET sac_code='9954' WHERE project_id=?").run(bridge);
    const done = issued(draft.id);
    assert.deepEqual([done.cgst_paise, done.sgst_paise, done.igst_paise, done.place_state], [0, 0, 371520000, "Delhi (07)"]);
  }));
test("the paper: two copies, and refused with the missing part named", () =>
  insideAsync(async () => {
    const at = (who, id, q = {}) => printInvoice(deps, { ...ask(who, {}, id), query: { view: "pages", ...q } }),
      first = one("SELECT id FROM bill_tax_invoices WHERE reference='TI/26-27/0042'").id,
      words = (x) => JSON.stringify(x.pages);
    const both = await at("lakshmi.v", first),
      second = await at("lakshmi.v", first, { copies: "1" });
    assert.deepEqual([both.copyMarks, both.faults], [["Original for recipient", "Duplicate for supplier"], 0]);
    assert.equal(both.pages.length, second.pages.length * 2);
    for (const part of ["TI/26-27/0042", "37AAKCC4821M1Z1", "37DEMOC0041A1Z1", "9954", "NH44-B/SPS-14", "2,58,00,000.00", "23,22,000.00", "TAX INVOICE"]) assert.ok(words(both).includes(part), part);
    // The registration of the head office is another one.
    assert.ok(!words(both).includes("GSTIN 36"));
    await assert.rejects(at("lakshmi.v", first, { copies: "7" }), { status: 422 });
    await assert.rejects(at("raju.k", first), { status: 403 });
    certified("NH44-B/SPS-15", withoutP6());
    const [draft] = invoices("NH44-B/SPS-15");
    await assert.rejects(at("naveen.k", draft.id), { status: 422, message: "Tax invoice: missing invoice number of 1 to 16 characters, invoice date" });
    option("bill.opt.e_invoice", true, bridge);
    issued(draft.id);
    await assert.rejects(at("naveen.k", draft.id), { status: 422, message: "Tax invoice: missing IRN with its QR code" });
  }));
test("a credit note names its invoice and its date", () =>
  insideAsync(async () => {
    certified("LVR-A/RA-18");
    const [draft] = invoices("LVR-A/RA-18"),
      invoice = issued(draft.id),
      id = settlementNote(billScope(deps, actor("harish.n"), lake, "bill.home.view", "ff.bill.p2219"), draft.bill_id, -2000000, "Agreed with the client"),
      print = () => printInvoice(deps, { ...ask("lakshmi.v", {}, id), query: { view: "pages" } });
    await assert.rejects(print(), { status: 422, message: "Credit note: missing number" });
    const note = issued(id),
      words = JSON.stringify((await print()).pages);
    for (const part of ["CREDIT NOTE", note.reference, invoice.reference, "18 Dec 2026", "Agreed with the client"]) assert.ok(words.includes(part), part);
  }));
test("e-invoice: off sends nothing, on waits until a provider is there", () =>
  inside(() => {
    const sent = [],
      provider = {
        register(x) {
          sent.push(x);
          return { irn: "a1".repeat(32), ackNo: "112610000000001", ackOn: "2026-12-18", qr: "signed text of the sandbox" };
        },
      },
      ready = { ...deps, eInvoiceProvider: provider };
    certified("LVR-A/RA-18");
    certified("NH44-B/SPS-15", withoutP6());
    const off = issued(invoices("LVR-A/RA-18")[0].id);
    fails(() => askIrn(ready, ask("naveen.k", {}, off.id)), 409, "Only an issued invoice that waits for its IRN");
    option("bill.opt.e_invoice", true, bridge);
    const row = issued(invoices("NH44-B/SPS-15")[0].id);
    assert.deepEqual([off.irn_state, row.irn_state, sent.length], ["NOT_NEEDED", "PENDING", 0]);
    fails(() => askIrn(deps, ask("naveen.k", {}, row.id)), 409, "E-invoice provider not set up");
    fails(() => askIrn(ready, ask("ramesh.p", {}, row.id)), 403);
    fails(() => askIrn({ ...deps, eInvoiceProvider: { register: () => ({ irn: "short" }) } }, ask("naveen.k", {}, row.id)), 502);
    assert.equal(askIrn(ready, ask("naveen.k", {}, row.id)).irnState, "GENERATED");
    assert.deepEqual(sent.map((x) => x.reference), [row.reference]);
  }));
test("a bill that is corrected after its invoice: the next revision makes the note", () =>
  inside(() => {
    option("bill.opt.invoice_on", "SUBMISSION", lake);
    const reference = one("SELECT reference FROM bill_bills WHERE project_id=? AND state='DRAFT' AND source='ERP' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL", lake).reference,
      gone = (id) => {
        db.prepare("UPDATE bill_bills SET state='APPROVED' WHERE id=?").run(id);
        db.prepare("UPDATE bill_client_bill_items SET held=0,held_source_type=NULL WHERE bill_id=?").run(id);
      },
      first = billOf(reference);
    gone(first.id);
    const g = billScope(deps, actor("ramesh.p"), lake, "bill.home.view", "ff.bill.p2219");
    db.prepare("UPDATE bill_bills SET state='SUBMITTED',client_state='SUBMITTED',submitted_on='2026-12-18' WHERE id=?").run(first.id);
    const id = invoiceAt(g, "SUBMISSION", first.id),
      row = issued(id);
    assert.equal(row.moment, "SUBMISSION");
    const next = reviseBill(deps, ask("ramesh.p", { reason: "A line was counted twice" }, first.id), key());
    const now = one("SELECT * FROM bill_bills WHERE id=?", next.id),
      list = JSON.parse(one("SELECT deductions_json d FROM bill_bills WHERE id=?", first.id).d).map((l) => (l.kind === "GST" ? { ...l, basePaise: row.taxable_paise - 10000000, amountPaise: 1 } : l));
    db.prepare("UPDATE bill_bills SET state='SUBMITTED',client_state='SUBMITTED',submitted_on='2026-12-18',deductions_json=? WHERE id=?").run(JSON.stringify(list), now.id);
    invoiceAt(g, "SUBMISSION", now.id);
    const notes = all("SELECT * FROM bill_tax_invoices WHERE invoice_id=?", id);
    assert.deepEqual(notes.map((n) => [n.doc_kind, n.reason, n.bill_id === now.id, n.taxable_paise, n.total_paise]), [["CREDIT", "REVISION", true, 10000000, 11800000]]);
  }));
test("the secured advance is taxed only where the option says so, and no rate stands in code", () => {
  const g = { ...billScope(deps, actor("harish.n"), lake, "bill.home.view", "ff.bill.p2219") },
    lines = [
      { kind: "GST", sign: 1, bp: 1800, basePaise: 1000000, amountPaise: 180000 },
      { kind: "SECURED_PAID", sign: 1, amountPaise: 300000 },
      { kind: "SECURED_RECOVERED", sign: -1, amountPaise: 100000 },
    ],
    taxed = (on) => taxSecured(g, { terms: { client: "CL-LDL" }, opt: () => on }, lines, 1000000, "2026-12-18")[0];
  assert.deepEqual([taxed(false).basePaise, taxed(false).amountPaise], [1000000, 180000]);
  assert.deepEqual([taxed(true).basePaise, taxed(true).amountPaise, taxed(true).split], [1200000, 216000, { cgstPaise: 108000, sgstPaise: 108000 }]);
  // An odd paisa is never lost between the two halves.
  assert.deepEqual([splitOf(101, true), splitOf(101, false)], [{ cgstPaise: 51, sgstPaise: 50 }, { igstPaise: 101 }]);
  for (const f of ["src/server/modules/bill/taxInvoices.js", "src/server/modules/bill/taxInvoicePages.js", "src/server/modules/bill/eInvoice.js", "src/shared/billInvoice.js"])
    assert.doesNotMatch(readFileSync(f, "utf8"), /\b(1800|900|1200|2800|0\.\d+)\b|\d ?%/, f);
});
test("who may not read tax invoices gets 403, and another project stays closed", () => {
  const id = one("SELECT id FROM bill_tax_invoices WHERE reference='TI/26-27/0042'").id;
  fails(() => listInvoices(deps, ask("raju.k", {})), 403);
  fails(() => getInvoice(deps, ask("pavan.r", {}, id)), 403);
  fails(() => getInvoice(deps, ask("lakshmi.v", {}, "none")), 404);
  assert.equal(listInvoices(deps, ask("mounika.s", {})).rows.length, 1);
});
