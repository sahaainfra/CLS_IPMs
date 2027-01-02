// ERP-138: what the client certified and paid, step by step, until the money is in.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedBillCertification } from "../seeds/demo/billCert.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getBill } from "../src/server/modules/bill/billView.js";
import { saveBill } from "../src/server/modules/bill/bills.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { clearCarried } from "../src/server/modules/bill/carried.js";
import { certificationForm, getCertification, listCertifications, previewCertification } from "../src/server/modules/bill/certificationView.js";
import { acceptCertification, checkCertification, recordCertification, returnCertification, submitCertification } from "../src/server/modules/bill/certifications.js";
import { decideClientDeduction, recordClientDeduction } from "../src/server/modules/bill/clientDeductions.js";
import { decideDispute, disputeCertification } from "../src/server/modules/bill/disputes.js";
import { billNeeds } from "../src/server/modules/bill/home.js";
import { monthlyRests } from "../src/server/modules/bill/lateInterest.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { giveReason, listReceipts, taxesTaken } from "../src/server/modules/bill/receiptPages.js";
import { recordReceipt } from "../src/server/modules/bill/receipts.js";
import { approveReminder, askClient, dropReminder, getReminder, reminderSent, scheduledReminders } from "../src/server/modules/bill/reminders.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { getTracker, shortPayments } from "../src/server/modules/bill/tracker.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { dueOf, dueText } from "../src/shared/billCert.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  noon = Date.parse("2026-12-18T05:10:00Z");
let now = noon;
const deps = withBill({ ...base, clock: () => now }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  scope = (project, who = "harish.n") => billScope(deps, actor(who), project, "bill.home.view", "ff.bill.p2218"),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who) => files(deps).generatedPdf(actor(who), { projectId: project, name: "client.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  item = (reference, code) => one("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND item_code=? AND deleted_at IS NULL", billOf(reference).id, code),
  queued = (event, id) => all("SELECT doc_no,amount_paise,tax_split FROM core_posting_queue WHERE event_name=? AND (?2 IS NULL OR doc_id=?2) ORDER BY rowid", event, id ?? null),
  on = (day, fn) => {
    now = Date.parse(day + "T05:10:00Z");
    try {
      return fn();
    } finally {
      now = noon;
    }
  },
  surveyor = { [lake]: "pavan.r", [bridge]: "mounika.s" },
  manager = { [lake]: "ramesh.p", [bridge]: "venkat.s" };
const inside = (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
// The client's paper as the Quantity Surveyor enters it, and the two steps after it.
const certify = (reference, more = {}) => {
  const bill = billOf(reference),
    who = surveyor[bill.project_id];
  return recordCertification(deps, ask(who, { billId: bill.id, stage: "CERTIFIED", on: "2026-12-18", byName: "The client", fileId: paper(bill.project_id, who), ...more }), key());
};
const checked = (c, note = "The cut is as on the paper") => checkCertification(deps, ask("harish.n", { note }, c.id), key());
const accepted = (reference, more) => {
  const c = certify(reference, { submit: true, ...more });
  checked(c);
  return acceptCertification(deps, ask(manager[c.projectId], {}, c.id), key());
};
// Pier P6 is not accepted: the cube result of NCR-0020 is open.
const withoutP6 = () => ({ items: [{ itemId: item("NH44-B/SPS-15", "02-P-P6").id, certifiedBp: 0, reason: "DEFERRED", note: "Cube result below the limit; cores awaited", ncrNo: "NCR-0020" }] });
test.before(() => advance(noon - clock()));

test("a certification is entered only from the client's paper, by the Quantity Surveyor of the project", () => {
  const { id } = billOf("NH44-B/SPS-15"),
    body = { billId: id, stage: "CERTIFIED", on: "2026-12-18", byName: "Deepak R, PIU Kurnool" },
    record = (who, more = {}) => recordCertification(deps, ask(who, { ...body, ...more }), key());
  fails(() => record("mounika.s"), 422, "Attach the client's document");
  fails(() => record("mounika.s", { fileId: paper(lake, "pavan.r") }), 422, "Attach the client's document");
  const fileId = paper(bridge, "mounika.s");
  fails(() => record("venkat.s", { fileId }), 403);
  fails(() => record("pavan.r", { fileId }), 403);
  fails(() => record("mounika.s", { fileId, byName: "" }), 422);
  fails(() => record("mounika.s", { fileId, offline: true }), 409);
  fails(() => record("mounika.s", { fileId, on: "2026-12-01" }), 422, "The client cannot answer before the bill was sent");
  const cut = withoutP6().items[0];
  fails(() => record("mounika.s", { fileId, items: [{ ...cut, reason: undefined }] }), 422, "Give the reason of each difference");
  fails(() => record("mounika.s", { fileId, items: [{ ...cut, note: "" }] }), 422, "Say it in words");
  fails(() => record("mounika.s", { fileId, items: [{ ...cut, ncrNo: "NCR-9999" }] }), 422, "This NCR is not in this project");
  fails(() => certificationForm(deps, ask("venkat.s", { billId: id })), 403);
});
test("a certificate that comes back is entered again, and only the new one counts", () =>
  inside(() => {
    const water = { kind: "WATER_POWER", description: "Water of November", amountPaise: 2500000 },
      first = certify("LVR-A/RA-18", { clientDeductions: [water], submit: true }),
      back = (who, reason = "The paper says 25,500") => returnCertification(deps, ask(who, { reason }, first.id), key());
    fails(() => certify("LVR-A/RA-18"), 409, "The client is past this step");
    fails(() => back("ramesh.p"), 403);
    fails(() => back("harish.n", ""), 422);
    assert.equal(back("harish.n").state, "RETURNED");
    assert.deepEqual(getCertification(deps, ask("pavan.r", {}, first.id)).can, { submit: true, again: true, check: false, giveBack: false, accept: false, decide: false, clear: true });
    const second = certify("LVR-A/RA-18", { clientDeductions: [{ ...water, amountPaise: 2550000 }] });
    assert.equal(submitCertification(deps, ask("pavan.r", {}, second.id), key()).state, "SUBMITTED");
    assert.equal(s.find("bill_certifications", first.id).state, "WITHDRAWN");
    // The deduction that only the first one named went with it.
    assert.deepEqual(all("SELECT amount_paise,state FROM bill_client_deductions WHERE kind='WATER_POWER' ORDER BY rowid").map(Object.values), [[2500000, "CLOSED"], [2550000, "EXPECTED"]]);
  }));
test("SPS-15 is approved at 2,06,40,000 with pier P6 carried forward, accepted by two and posted once", () =>
  inside(() => {
    const bill = billOf("NH44-B/SPS-15"),
      form = certificationForm(deps, ask("mounika.s", { billId: bill.id }));
    assert.deepEqual([form.bill.grossPaise, form.steps.map((x) => [x.step, x.by])], [3354000000, [["RECOMMENDED", ["AE"]], ["CERTIFIED", ["PIU"]]]]);
    // What the Authority's Engineer said before is the first figure of the form.
    assert.deepEqual(form.before.differences.map((d) => [d.code, d.certifiedPaise]), [["02-P-P6", 0]]);
    assert.ok(form.ncrs.includes("NCR-0020"));
    const preview = previewCertification(deps, ask("mounika.s", { billId: bill.id, ...withoutP6() }));
    const c = certify("NH44-B/SPS-15", { ...withoutP6(), submit: true });
    assert.deepEqual([c.certifiedPaise, c.netPaise, c.bigDifference, c.state], [2064000000, preview.netPaise, true, "SUBMITTED"]);
    // The net from its lines: nothing is rounded away between the detail and the total.
    assert.equal(c.certifiedPaise + c.deductions.reduce((n, l) => n + l.sign * l.amountPaise, 0), c.netPaise);
    assert.equal(c.submittedPaise - c.differences.reduce((n, d) => n + d.claimedPaise - d.certifiedPaise, 0), c.certifiedPaise);
    const accept = (who) => acceptCertification(deps, ask(who, {}, c.id), key());
    fails(() => accept("venkat.s"), 409, "The Billing Manager checks it first");
    fails(() => act("harish.n", "BILL_CERTIFICATION", c.id), 422, "The difference is big: write a note for the Project Manager");
    checked(c);
    fails(() => accept("mounika.s"), 403);
    fails(() => accept("ramesh.p"), 403);
    assert.equal(accept("venkat.s").state, "ACCEPTED");
    fails(() => accept("venkat.s"), 409);
    const after = billOf("NH44-B/SPS-15"),
      posted = queued("bill.post.client_bill_certified", bill.id),
      split = JSON.parse(posted[0].tax_split);
    assert.deepEqual([after.state, after.certified_paise, after.payment_due_on], ["CERTIFIED", 2064000000, "2027-01-17"]);
    assert.deepEqual(posted.map((p) => p.amount_paise), [2064000000]);
    assert.deepEqual([split.receivable, split.difference], [c.netPaise, 0]);
    // P6 waits for its NCR, and the next bill names both.
    const view = getCertification(deps, ask("venkat.s", {}, c.id));
    assert.deepEqual(view.carried.map((x) => [x.code, x.amountPaise, x.state, x.ncrNo]), [["02-P-P6", 1290000000, "WAITING", "NCR-0020"]]);
    const next = () => previewBill(deps, ask("mounika.s", { projectId: bridge, periodFrom: "2026-12-01", periodTo: "2026-12-31" })),
      held = next().held.find((l) => l.code === "02-P-P6");
    assert.deepEqual([held.held.source, held.held.no, held.amountPaise], ["NCR", "NCR-0020", 1290000000]);
    fails(() => clearCarried(deps, ask("mounika.s", { on: "2026-12-18", note: "Cores are good", fileId: paper(bridge, "mounika.s") }, view.carried[0].id), key()), 409, "The NCR clears it when Quality closes it");
    db.prepare("UPDATE qa_ncrs SET status='CLOSED' WHERE reference='NCR-0020'").run();
    const again = next();
    assert.equal(again.lines.find((l) => l.code === "02-P-P6")?.amountPaise, 1290000000);
    assert.ok(!again.held.some((l) => l.code === "02-P-P6"));
    assert.equal(getCertification(deps, ask("venkat.s", {}, c.id)).carried[0].state, "CLEARED");
  }));
test("the panel that RA-17 put off comes back in the next bill when a paper clears it, once", () =>
  inside(() => {
    const row = one("SELECT * FROM bill_carried_lines WHERE item_code='E-4.05'"),
      preview = () => previewBill(deps, ask("pavan.r", { projectId: lake, periodFrom: "2026-12-01", periodTo: "2026-12-31" })),
      line = (list) => list.find((l) => l.code === "E-4.05"),
      before = preview();
    assert.equal(row.amount_paise, 72000000);
    assert.deepEqual([line(before.held).amountPaise, line(before.held).held], [72000000, { source: "CLIENT_DEFERRED", no: "CERT-0002", reason: "Main LT panel: pay on testing" }]);
    const clear = (who, body = {}) => clearCarried(deps, ask(who, { on: "2026-12-17", note: "Tested in front of the client", fileId: paper(lake, "pavan.r"), ...body }, row.id), key());
    fails(() => clear("pavan.r", { fileId: undefined }), 422, "Attach the paper that clears it");
    fails(() => clear("mounika.s"), 403);
    assert.equal(clear("pavan.r").state, "CLEARED");
    fails(() => clear("pavan.r"), 409);
    const after = preview();
    assert.equal(line(after.lines).amountPaise, 72000000);
    assert.equal(after.grossPaise, before.grossPaise + 72000000);
    // Left out by hand, it stays for a later bill.
    assert.ok(!line(previewBill(deps, ask("pavan.r", { projectId: lake, periodFrom: "2026-12-01", periodTo: "2026-12-31", leaveOut: [row.id] })).lines));
    const draft = billOf("LVR-A/RA-19"),
      saved = saveBill(deps, ask("pavan.r", { periodFrom: "2026-12-01", periodTo: "2026-12-31", version: draft.version }, draft.id));
    assert.equal(line(saved.lines).amountPaise, 72000000);
    assert.equal(one("SELECT count(*) n FROM bill_client_bill_items WHERE carried_id=? AND deleted_at IS NULL", row.id).n, 1);
    // The bill is certified: the line is no longer carried.
    s.save("bill_bills", { state: "SUBMITTED", client_state: "SUBMITTED", submitted_on: "2026-12-18" }, billOf("LVR-A/RA-19"));
    accepted("LVR-A/RA-19");
    assert.equal(s.find("bill_carried_lines", row.id).state, "BILLED");
  }));
test("RA-18: the safety penalty is as expected, and it is never taken twice", () =>
  inside(() => {
    const bill = billOf("LVR-A/RA-18"),
      csp = one("SELECT * FROM bill_client_deductions WHERE source_no='CSP-0001'"),
      look = (clientDeductions) => previewCertification(deps, ask("pavan.r", { billId: bill.id, clientDeductions }));
    assert.deepEqual(look(undefined).clientDeductions.map((d) => [d.sourceNo, d.word]), [["CSP-0001", "EXPECTED_NOT_DEDUCTED"]]);
    const c = certify("LVR-A/RA-18", { clientDeductions: [{ deductionId: csp.id, amountPaise: csp.amount_paise }], submit: true });
    assert.deepEqual(c.clientDeductions.map((d) => [d.sourceNo, d.word, d.amountPaise]), [["CSP-0001", "AS_EXPECTED", 1000000]]);
    assert.equal(c.netPaise, c.workedNetPaise - 1000000);
    assert.equal(c.bigDifference, false);
    // A small difference needs no note.
    act("harish.n", "BILL_CERTIFICATION", c.id);
    acceptCertification(deps, ask("ramesh.p", {}, c.id), key());
    const split = JSON.parse(queued("bill.post.client_bill_certified", bill.id)[0].tax_split);
    // The penalty has a posting of its own in Safety: the certificate keeps it in what is owed.
    assert.deepEqual([split.receivable, split.difference], [c.workedNetPaise, 0]);
    assert.equal(billOf("LVR-A/RA-18").certified_net_paise, c.netPaise);
    assert.deepEqual([s.find("bill_client_deductions", csp.id).certification_id, s.find("bill_client_deductions", csp.id).state], [c.id, "DEDUCTED"]);
  }));
test("what the client takes off beside the contract has its word, its reason and its decision", () =>
  inside(() => {
    const bill = billOf("LVR-A/RA-18"),
      csp = one("SELECT * FROM bill_client_deductions WHERE source_no='CSP-0001'"),
      look = (more) => previewCertification(deps, ask("pavan.r", { billId: bill.id, ...more })),
      tds = look({}).deductions.find((l) => l.kind === "TDS");
    fails(() => look({ deductions: [{ key: "TDS", amountPaise: tds.amountPaise + 100 }] }), 422, "Give the reason of each difference");
    fails(() => look({ netPaise: 1 }), 422, "The net of the client is another one. Enter what it took off");
    fails(() => look({ clientDeductions: [{ kind: "SAFETY_PENALTY", description: "x", amountPaise: 5 }] }), 422);
    fails(() => look({ clientDeductions: [{ deductionId: csp.id, amountPaise: 5 }, { deductionId: csp.id, amountPaise: 5 }] }), 422);
    const c = certify("LVR-A/RA-18", {
      deductions: [{ key: "TDS", amountPaise: tds.amountPaise + 5000, reason: "ARITHMETIC", note: "Rounded up by the client" }],
      clientDeductions: [{ kind: "WATER_POWER", description: "Water of November", amountPaise: 2500000 }],
      submit: true,
    });
    assert.equal(c.netPaise, c.workedNetPaise - 5000 - 2500000);
    assert.deepEqual(c.clientDeductions.map((d) => [d.word, d.amountPaise]), [["NOT_EXPECTED", 2500000], ["EXPECTED_NOT_DEDUCTED", 0]]);
    // The new one stands in the list of the client's deductions with the certificate as its paper.
    const water = s.find("bill_client_deductions", c.clientDeductions[0].deductionId);
    assert.deepEqual([water.kind, water.amount_paise, water.document_file_id], ["WATER_POWER", 2500000, one("SELECT client_doc_file_id f FROM bill_certifications WHERE id=?", c.id).f]);
    act("harish.n", "BILL_CERTIFICATION", c.id);
    acceptCertification(deps, ask("ramesh.p", {}, c.id), key());
    const split = JSON.parse(queued("bill.post.client_bill_certified", bill.id)[0].tax_split);
    assert.deepEqual([split.receivable, split.difference], [c.workedNetPaise, -5000]);
    // Taken, and not decided yet: the Project Manager finds it, and accepts it once.
    assert.ok(billNeeds(deps, actor("ramesh.p"), lake).some((n) => n.title === water.reference + " · Client deduction to decide"));
    const now1 = s.find("bill_client_deductions", water.id);
    decideClientDeduction(deps, ask("ramesh.p", { decision: "ACCEPT", reason: "The meter reading is right", version: now1.version }, water.id), key());
    assert.equal(s.find("bill_client_deductions", water.id).state, "DEDUCTED");
    assert.deepEqual(queued("bill.post.client_deduction", water.id).map((q) => q.amount_paise), [2500000]);
    // The penalty that did not come waits for a later bill.
    assert.deepEqual([s.find("bill_client_deductions", csp.id).state, s.find("bill_client_deductions", csp.id).expected_bill_id], ["EXPECTED", null]);
  }));
test("a smaller quantity and a smaller rate: the rest is carried to the paisa, a slip of arithmetic is not", () =>
  inside(() => {
    const wire = item("LVR-A/RA-18", "E-2.01"),
      steel = item("LVR-A/RA-18", "C-2.05"),
      plaster = item("LVR-A/RA-18", "C-5.02"),
      c = accepted("LVR-A/RA-18", {
        items: [
          { itemId: wire.id, certifiedMilli: 17999999, reason: "QUANTITY", note: "Measured again" },
          { itemId: steel.id, certifiedRatePaise: steel.rate_paise - 100, reason: "RATE", note: "Rate of the extra bars" },
          { itemId: plaster.id, certifiedMilli: plaster.this_milli - 1000, reason: "ARITHMETIC", note: "Sum of page 12" },
        ],
      });
    const rows = all("SELECT * FROM bill_carried_lines WHERE certification_id=? ORDER BY item_code", c.id);
    assert.deepEqual(rows.map((r) => [r.item_code, r.left_milli, r.reason]), [["C-2.05", 0, "RATE"], ["E-2.01", 1, "QUANTITY"]]);
    for (const [r, i] of [[rows[0], steel], [rows[1], wire]]) assert.equal(r.amount_paise + s.find("bill_client_bill_items", i.id).certified_paise, i.amount_paise);
    const held = previewBill(deps, ask("pavan.r", { projectId: lake, periodFrom: "2026-12-01", periodTo: "2026-12-31" })).held;
    assert.deepEqual(held.filter((l) => l.held.no === c.reference).map((l) => [l.code, l.amountPaise]).sort(), rows.map((r) => [r.item_code, r.amount_paise]));
    fails(() => certify("LVR-A/RA-18", { items: [{ itemId: steel.id, certifiedRatePaise: steel.rate_paise + 1, reason: "RATE", note: "More" }] }), 409);
  }));
test("the Project Manager disputes a cut: the certified money is booked once and the cut stays open until it is decided", () => {
  const dispute = (won) =>
    inside(() => {
      const bill = billOf("NH44-B/SPS-15"),
        p6 = withoutP6(),
        { ncrNo: _, ...cut } = p6.items[0],
        c = certify("NH44-B/SPS-15", { items: [{ ...cut, reason: "QUANTITY" }], submit: true });
      checked(c);
      const view = getCertification(deps, ask("venkat.s", {}, c.id));
      assert.deepEqual([view.can.accept, view.cuts.map((x) => x.amountPaise)], [true, [1290000000]]);
      const body = { keys: [view.cuts[0].key], clause: "Clause 25", authority: "Dispute Redressal Committee", reason: "The cores of pier P6 are above the limit" },
        go = (who, more = {}) => disputeCertification(deps, ask(who, { ...body, ...more }, c.id), key());
      fails(() => go("mounika.s"), 403);
      fails(() => go("venkat.s", { keys: [] }), 422, "Choose what we dispute");
      fails(() => go("venkat.s", { clause: "" }), 422);
      const done = go("venkat.s");
      assert.deepEqual([done.state, done.disputedPaise, done.dispute.reference, done.dispute.state], ["ACCEPTED", 1290000000, "BDP-0001", "OPEN"]);
      fails(() => go("venkat.s"), 409);
      assert.deepEqual(queued("bill.post.client_bill_certified", bill.id).map((p) => p.amount_paise), [2064000000]);
      const carried = () => getCertification(deps, ask("venkat.s", {}, c.id)).carried[0];
      assert.deepEqual([carried().state, carried().dispute.reference], ["WAITING", "BDP-0001"]);
      fails(() => clearCarried(deps, ask("mounika.s", {}, carried().id), key()), 409, "The dispute is not decided yet");
      assert.ok(getTracker(deps, ask("venkat.s", { projectId: bridge })).rows.some((r) => r.reference === "BDP-0001" && r.withWhom === "Dispute Redressal Committee"));
      const decide = (more = {}) =>
        decideDispute(deps, ask("venkat.s", { wonKeys: won ? body.keys : [], on: "2026-12-18", fileId: paper(bridge, "venkat.s"), version: done.dispute.version, ...more }, done.dispute.id), key());
      fails(() => decide({ fileId: undefined }), 422, "Attach the decision");
      const end = decide();
      fails(() => decide(), 409);
      assert.deepEqual([end.state, end.wonPaise, carried().state], won ? ["WON", 1290000000, "CLEARED"] : ["LOST", 0, "CLOSED"]);
      // What we lost never stands in the next bill again, until a paper of the client allows it.
      // Also when Quality closes the NCR of pier P6: only a new paper of the client brings a lost cut back.
      db.prepare("UPDATE qa_ncrs SET status='CLOSED' WHERE reference='NCR-0020' AND project_id=?").run(bridge);
      const next = () => {
        const p = previewBill(deps, ask("mounika.s", { projectId: bridge, periodFrom: "2026-12-19", periodTo: "2026-12-31" }));
        return ["lines", "held"].map((k) => p[k].filter((l) => l.code === "02-P-P6").map((l) => [l.amountPaise, l.held?.reason ?? null]));
      };
      if (!won) {
        assert.deepEqual(next(), [[], [[1290000000, "The dispute was decided against us"]]]);
        clearCarried(deps, ask("mounika.s", { on: "2026-12-18", note: "The client took its letter back", fileId: paper(bridge, "mounika.s") }, carried().id), key());
      }
      assert.deepEqual(next(), [[[1290000000, null]], []]);
    });
  dispute(true);
  dispute(false);
});
test("a penalty that is disputed with the certificate is decided with it and posts nothing", () =>
  inside(() => {
    const bill = billOf("NH44-B/SPS-15"),
      d = recordClientDeduction(deps, ask("mounika.s", { projectId: bridge, kind: "QUALITY", description: "Honeycomb of pier P4", noticeOn: "2026-12-17", amountPaise: 30000000, expectedBillId: bill.id, fileId: paper(bridge, "mounika.s") }), key()),
      c = certify("NH44-B/SPS-15", { clientDeductions: [{ deductionId: d.id, amountPaise: 30000000 }], submit: true });
    checked(c);
    disputeCertification(deps, ask("venkat.s", { keys: ["client:" + d.id], clause: "Clause 25", authority: "Dispute Redressal Committee", reason: "The repair was accepted on site" }, c.id), key());
    const row = s.find("bill_client_deductions", d.id);
    assert.deepEqual([row.state, row.decision, row.certification_id], ["DISPUTED", "DISPUTE", c.id]);
    assert.equal(queued("bill.post.client_deduction", d.id).length, 0);
  }));
test("SPS-13 came short by 12,40,000 and is 21 days late; the reason comes from a paper", () =>
  inside(() => {
    const view = () => listReceipts(deps, ask("naveen.k", { projectId: bridge })),
      bill = () => view().projects[0].open.find((b) => b.reference === "NH44-B/SPS-13"),
      receipt = view().rows.find((r) => r.allocations.some((a) => a.bill === "NH44-B/SPS-13"));
    assert.deepEqual([receipt.amountPaise, receipt.bankRef, receipt.allocations[0].shortPaise], [2114000000, "DEMO-UTR-1302", 124000000]);
    assert.deepEqual([bill().netPaise, bill().receivedPaise, bill().openPaise, bill().short, bill().word, bill().days, bill().reason], [2238000000, 2114000000, 124000000, true, "OVERDUE", 21, null]);
    assert.equal(bill().netPaise - bill().receivedPaise - bill().advicePaise, bill().openPaise);
    const give = (who, more = {}) =>
      giveReason(deps, ask(who, { projectId: bridge, billId: bill().id, kind: "RECOVERY", words: "Testing of the piles", on: "2026-12-17", fileId: paper(bridge, "naveen.k"), ...more }), key());
    fails(() => give("naveen.k", { fileId: undefined }), 422, "Attach the client's document");
    fails(() => give("naveen.k", { kind: "X" }), 422);
    fails(() => give("mounika.s"), 403);
    fails(() => give("naveen.k", { billId: billOf("NH44-B/SPS-14").id }), 409, "This bill is not short");
    assert.deepEqual([give("naveen.k").reason.kind, bill().reason.words, bill().openPaise], ["RECOVERY", "Testing of the piles", 124000000]);
    assert.deepEqual(shortPayments(scope(bridge)).map((x) => [x.reference, x.shortPaise]), [["NH44-B/SPS-13", 124000000]]);
    // The draft that said "no written reason" falls away, and the next letter names the reason.
    assert.equal(one("SELECT count(*) n FROM bill_reminders WHERE bill_id=? AND state='DRAFT'", bill().id).n, 0);
    const letter = askClient(deps, ask("harish.n", { projectId: bridge, billId: bill().id }), key()).paragraphs.at(-1);
    assert.match(letter, /^You gave this reason on 17 Dec 2026: Testing of the piles\. /);
  }));
test("a payment goes to the bill that was certified first, with what the advice took off, and is told once", () =>
  inside(() => {
    const receive = (body) => recordReceipt(deps, ask("naveen.k", { projectId: bridge, receivedOn: "2026-12-18", ...body }), key()),
      sps14 = billOf("NH44-B/SPS-14"),
      a = receive({ amountPaise: 200000000, bankRef: "UTR-A" });
    assert.deepEqual(a.allocations.map((x) => [x.billId === sps14.id, x.amountPaise]), [[false, 124000000], [true, 76000000]]);
    const fileId = paper(bridge, "naveen.k"),
      // The advice took 4,00,000 off the first bill: 8,40,000 close it, and the rest is for the next one.
      cut = { adviceFileId: fileId, adviceDeductions: [{ kind: "TDS", amountPaise: 40000000 }] };
    db.exec("SAVEPOINT advice");
    db.prepare("UPDATE bill_receipts SET state='WITHDRAWN' WHERE id=?").run(a.id);
    const c = receive({ amountPaise: 100000000, bankRef: "UTR-C", ...cut });
    assert.deepEqual(c.allocations.map((x) => [x.amountPaise, x.advicePaise, x.billId === sps14.id]), [[84000000, 40000000, false], [16000000, 0, true]]);
    fails(() => receive({ amountPaise: 1, bankRef: "UTR-D", ...cut, adviceDeductions: [{ kind: "TDS", amountPaise: 2000000000 }] }), 422);
    db.exec("ROLLBACK TO advice;RELEASE advice");
    const
      named = { amountPaise: 1400000000, bankRef: "UTR-B", adviceFileId: fileId, adviceDeductions: [{ kind: "TDS", amountPaise: 30000000 }, { kind: "OTHER", words: "Water", amountPaise: 1000000 }] };
    fails(() => receive({ ...named, allocations: [{ billId: sps14.id, amountPaise: 1400000000, advicePaise: 5 }] }), 422, "Check the advice");
    fails(() => receive({ ...named, adviceDeductions: [{ kind: "OTHER", amountPaise: 5 }] }), 422, "Say what the advice names");
    const b = receive({ ...named, allocations: [{ billId: sps14.id, amountPaise: 1400000000, advicePaise: 31000000 }] }),
      left = sps14.certified_net_paise - 76000000 - 1400000000 - 31000000;
    assert.equal(b.allocations[0].shortPaise, left);
    act("lakshmi.v", "BILL_RECEIPT", b.id);
    assert.deepEqual(queued("bill.post.receipt_memo", b.id).map((p) => p.amount_paise), [1400000000]);
    assert.throws(() => act("lakshmi.v", "BILL_RECEIPT", b.id));
    assert.deepEqual(
      all("SELECT payload FROM wf_outbox WHERE event='bill.payment.short' ORDER BY rowid").map((e) => JSON.parse(e.payload)).filter((p) => p.receiptId === b.id).map((p) => [p.docNo, p.shortPaise]),
      [["NH44-B/SPS-14", left]],
    );
    assert.deepEqual(taxesTaken(scope(bridge), { from: "2026-12-18", to: "2026-12-18" }).map((t) => [t.kind, t.amountPaise, t.where]), [["TDS", 30000000, "PAYMENT"]]);
  }));
test("the tracker: every open matter with its day, its word and the person who follows it", () => {
  const view = getTracker(deps, ask("harish.n", { projectId: "all" })),
    row = (reference) => view.rows.find((r) => r.reference === reference),
    words = (reference) => [row(reference).dueOn, dueText(row(reference), (k) => k), row(reference).title];
  assert.deepEqual(words("LVR-A/RA-18"), ["2026-12-23", "Due in 5 days", "Certification"]);
  assert.deepEqual(words("NH44-B/SPS-15"), ["2026-12-20", "Due in 2 days", "Certification"]);
  assert.deepEqual(words("NH44-B/SPS-14"), ["2026-12-25", "Due in 7 days", "Payment"]);
  assert.deepEqual(words("NH44-B/SPS-13"), ["2026-11-27", "Overdue 21 days", "Short payment"]);
  assert.deepEqual([row("NH44-B/SPS-14").amountPaise, row("NH44-B/SPS-15").withWhom, row("NH44-B/SPS-15").followUp], [1539400000, "PIU", "Mounika S"]);
  assert.ok(["EI-04", "DS-03", "COS-02", "WHD-0001"].every((n) => row(n) && row(n).dueOn === null));
  assert.equal(row("EI-04").waitedDays, 13);
  assert.deepEqual([view.count.ALL, view.count.OVERDUE, view.overduePaise], [view.rows.length, 1, 124000000]);
  assert.deepEqual(view.rows.filter((r) => r.chips.includes("WEEK")).map((r) => r.reference), ["NH44-B/SPS-15", "LVR-A/RA-18", "NH44-B/SPS-14"]);
  // One project only for who has one; the detail and the page of the bill say the same step.
  assert.ok(getTracker(deps, ask("pavan.r", { projectId: "all" })).rows.every((r) => r.projectId === lake));
  fails(() => getTracker(deps, ask("pavan.r", { projectId: bridge })), 403);
  const steps = (reference) => getBill(deps, ask("harish.n", {}, billOf(reference).id)).timeline.map((x) => [x.step, x.done, x.word, x.days]);
  assert.deepEqual(steps("NH44-B/SPS-15"), [["SUBMITTED", true, "DONE", 0], ["CHECKED", true, "DONE", 0], ["RECOMMENDED", true, "ON_TIME", 0], ["CERTIFIED", false, "DUE_IN", 2], ["PAID", false, "NOT_DUE", 0]]);
  assert.deepEqual(steps("LVR-A/RA-17"), [["SUBMITTED", true, "DONE", 0], ["CHECKED", true, "DONE", 0], ["CERTIFIED", true, "LATE", 7], ["PAID", false, "DUE_IN", 11]]);
  assert.deepEqual([dueOf({ dueOn: "2026-12-18" }, "2026-12-18").word, dueOf({ dueOn: "2026-12-17" }, "2026-12-18")], ["DUE_TODAY", { word: "OVERDUE", days: 1 }]);
});
test("the alert comes on the day and after 7, 15 and 30 days, to the surveyor, the Billing Manager and the Project Manager", () => {
  const due = (day, who) =>
    on(day, () => {
      const n = billNeeds(deps, actor(who), bridge).find((x) => /^NH44-B\/SPS-14 · Payment/.test(x.title));
      return n && [n.title.split(" · ")[1], n.detail, n.updatedAt?.slice(0, 10)];
    });
  assert.equal(due("2026-12-24", "venkat.s"), undefined);
  for (const who of ["mounika.s", "harish.n", "venkat.s"]) {
    assert.deepEqual(due("2026-12-25", who), ["Payment due", "Due today", "2026-12-25"]);
    assert.deepEqual(due("2026-12-28", who), ["Payment overdue", "", "2026-12-25"]);
    assert.deepEqual(due("2027-01-01", who), ["Payment overdue", "7 days late", "2027-01-01"]);
    assert.deepEqual(due("2027-01-09", who), ["Payment overdue", "15 days late", "2027-01-09"]);
    assert.deepEqual(due("2027-01-30", who), ["Payment overdue", "30 days late", "2027-01-24"]);
  }
  on("2026-12-20", () => assert.ok(billNeeds(deps, actor("venkat.s"), bridge).some((n) => n.title === "NH44-B/SPS-15 · Certification expected")));
});
test("the ERP writes the reminder at 15 days and never sends it", () =>
  inside(() => {
    const letters = () => all("SELECT * FROM bill_reminders WHERE deleted_at IS NULL ORDER BY kind DESC,level"),
      [first] = letters();
    assert.deepEqual([letters().length, first.kind, first.level, first.state, first.amount_paise, first.sent_on], [1, "SHORT", 15, "DRAFT", 124000000, null]);
    assert.match(first.paragraphs_json, /₹12,40,000\.00 is still open and 21 days late/);
    // The same day and the days up to the next step write nothing more.
    const run = (day) => on(day, () => scheduledReminders(withBill({ ...base, db, clock: () => now })));
    assert.equal(run("2026-12-26"), 0);
    assert.equal(run("2026-12-27"), 2);
    assert.deepEqual(letters().map((r) => [r.kind, r.level, r.state]), [["SHORT", 15, "DROPPED"], ["SHORT", 30, "DRAFT"], ["CERTIFICATION", 7, "DRAFT"]]);
    assert.equal(run("2026-12-27"), 0);
    const id = letters()[1].id,
      read = () => getReminder(deps, ask("venkat.s", {}, id)),
      approve = (who, more = {}) => approveReminder(deps, ask(who, { version: read().version, ...more }, id)),
      sent = (who, more = {}) => on("2026-12-28", () => reminderSent(deps, ask(who, { on: "2026-12-28", how: "POST", ref: "CLS/NH/051", ...more }, id)));
    fails(() => sent("venkat.s"), 409, "The Project Manager approves the letter first");
    fails(() => approve("mounika.s"), 403);
    assert.deepEqual([approve("venkat.s", { paragraphs: ["Please pay."] }).state, read().paragraphs, read().approvedBy], ["APPROVED", ["Please pay."], "Venkat S"]);
    fails(() => sent("venkat.s", { how: "FAX" }), 422);
    assert.deepEqual([sent("venkat.s").state, read().sentRef], ["SENT", "CLS/NH/051"]);
    fails(() => dropReminder(deps, ask("venkat.s", { reason: "Not needed" }, id)), 409);
    // "Ask the client": one draft at a time for a bill.
    const asked = (who, reference = "NH44-B/SPS-14") => askClient(deps, ask(who, { projectId: bridge, billId: billOf(reference).id }), key());
    fails(() => asked("pavan.r"), 403);
    assert.equal(asked("naveen.k").id, asked("harish.n").id);
    fails(() => asked("naveen.k", "NH44-B/SPS-16"), 409, "Nothing is open with the client on this bill");
    // Switched off: nothing is written.
    putSettings(deps, ask("venkat.s", { key: "bill.opt.followup_letters", projectId: bridge, value: false, reason: "We write our own letters" }));
    assert.equal(run("2027-01-20") - letters().filter((r) => r.project_id === lake && r.written_on === "2027-01-20").length, 0);
  }));
test("interest is only shown, at the rates of the terms, and never without one", () =>
  inside(() => {
    const interest = () => getTracker(deps, ask("venkat.s", { projectId: bridge })).interest;
    assert.deepEqual(interest(), []);
    for (const key1 of ["late_payment_interest", "msme_interest"]) putSettings(deps, ask("venkat.s", { key: "bill.opt." + key1, projectId: bridge, value: true, reason: "For the claim" }));
    const row = () => interest()[0].rows.find((r) => r.reference === "NH44-B/SPS-13");
    assert.deepEqual([row().contractPaise, row().msmePaise, row().msmeFrom, row().msmeDays], [null, null, "2026-12-12", 6]);
    db.prepare("UPDATE bill_contract_terms SET more_json=json_set(more_json,'$.lateInterestBp',1200,'$.bankRateBp',600) WHERE project_id=?").run(bridge);
    // 12,40,000 at 12 % for 21 days, and at three times 6 % for 6 days.
    assert.deepEqual([row().contractPaise, row().msmePaise], [Math.round((124000000 * 1200 * 21) / 3650000), Math.round((124000000 * 1800 * 6) / 3650000)]);
    assert.equal(monthlyRests(10000000, 600, 60), 302250);
    assert.equal(queued("bill.post.client_deduction").length, 0);
  }));
test("every route answers from the server, a stranger gets 403 and a press that comes twice counts once", async () => {
  const mounika = await login("mounika.s"),
    naveen = await login("naveen.k"),
    stranger = await login("raju.b");
  for (const path of ["bill/certifications?projectId=" + bridge, "bill/receipts?projectId=" + bridge, "bill/tracker?projectId=" + bridge]) {
    await mounika(path);
    await stranger(path, "GET", undefined, 403);
  }
  await stranger("bill/certification-form", "GET", undefined, 403);
  const { rows } = (await mounika("bill/certifications?projectId=" + bridge)).data ?? (await mounika("bill/certifications?projectId=" + bridge));
  assert.ok(rows.some((c) => c.bill === "NH44-B/SPS-15" && c.stage === "RECOMMENDED"));
  await mounika("bill/certifications/" + rows[0].id);
  for (const [path, body] of [["bill/certifications", { billId: billOf("NH44-B/SPS-15").id, stage: "CERTIFIED", on: "2026-12-18", byName: "PIU" }]]) await mounika(path, "POST", body, 422);
  await naveen("bill/certifications/preview", "POST", { billId: billOf("NH44-B/SPS-15").id }, 403);
  await mounika("bill/receipts", "POST", { projectId: bridge }, 403);
  for (const path of ["accept", "dispute"]) await mounika(`bill/certifications/${rows[0].id}/${path}`, "POST", {}, 403);
  const once = key(),
    body = { projectId: bridge, receivedOn: "2026-12-18", amountPaise: 500, bankRef: "UTR-TWICE" },
    count = () => one("SELECT count(*) n FROM bill_receipts WHERE bank_ref='UTR-TWICE'").n;
  await naveen("bill/receipts", "POST", body, 201, once);
  await naveen("bill/receipts", "POST", body, 201, once);
  assert.equal(count(), 1);
  const letter = one("SELECT id FROM bill_reminders").id;
  await mounika("bill/reminders/" + letter);
  await mounika(`bill/reminders/${letter}/print`);
  await stranger(`bill/reminders/${letter}/print`, "GET", undefined, 403);
  assert.ok(listCertifications(deps, ask("mounika.s", { projectId: "all" })).waiting.some((b) => b.reference === "NH44-B/SPS-15"));
});
test("seeding again adds nothing", () => {
  assert.equal(seedBillCertification(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedBillCertification(db, { mode: "production", demo: true }), /disabled/);
});
