// ERP-135: the deductions and recoveries of a client bill, filled in by the server. The
// demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getAdvancesSummary, recordAdvance, recoverySchedule } from "../src/server/modules/bill/advances.js";
import { saveBill, submitBill } from "../src/server/modules/bill/bills.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { getBill } from "../src/server/modules/bill/billView.js";
import { priced, shareOf } from "../src/server/modules/bill/calc.js";
import { recordCertification, submitCertification } from "../src/server/modules/bill/certifications.js";
import { decideClientDeduction, listClientDeductions, recordClientDeduction } from "../src/server/modules/bill/clientDeductions.js";
import { fillDeductions, takenSoFar } from "../src/server/modules/bill/deductions.js";
import { getDeductions } from "../src/server/modules/bill/deductionPages.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { materialsAtSite } from "../src/server/modules/bill/materialsAtSite.js";
import { contractRules, putSettings } from "../src/server/modules/bill/options.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { askRefund, listWithheld, recordWithheld } from "../src/server/modules/bill/withheld.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { workingOf } from "../src/shared/billDeductions.js";
const lake = "LVR-A",
  bridge = "NH44-B";
const deps = withBill({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  scope = (project, who = "harish.n") => billScope(deps, actor(who), project, "bill.home.view", "ff.bill.p2215"),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who) =>
    files(deps).generatedPdf(
      actor(who),
      { projectId: project, name: "client.pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      key(),
    ).id,
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  working = (who, reference) => getDeductions(deps, ask(who, { billId: billOf(reference).id })),
  money = (view) => Object.fromEntries(view.lines.map((l) => [l.kind, l.sign * l.amountPaise])),
  queued = (event) => all("SELECT doc_no,amount_paise,tax_split FROM core_posting_queue WHERE event_name=? ORDER BY rowid", event),
  december = { periodFrom: "2026-12-01", periodTo: "2026-12-31" };
// What a test changes is undone: the demo stays as it is for the next one.
const inside = (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
// The lines of a bill of this size, without writing one.
const fill = (project, grossPaise, { terms = {}, off = [], ...more } = {}) => {
  const g = scope(project),
    rules = contractRules(g);
  return fillDeductions(
    g,
    { ...rules, terms: { ...rules.terms, ...terms }, opt: (name) => (off.includes(name) ? false : rules.opt(name)) },
    { grossPaise, kind: "RA", on: "2026-12-18", materials: [], ...more },
  );
};
const people = new Map();
async function as(name) {
  if (!people.has(name)) people.set(name, await login(name));
  return people.get(name);
}
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));

test("RA-18: every line with its basis, its source and its working, to the net", () => {
  const d = working("harish.n", "LVR-A/RA-18");
  assert.deepEqual(money(d), {
    GST: 526251600,
    SECURED_PAID: 422670000,
    SECURED_RECOVERED: -384000000,
    RETENTION: -146181000,
    ADVANCE: -292362000,
    TDS: -58472400,
    CESS: -29236200,
  });
  assert.equal(d.netPaise, 2962290000);
  // The lines reconcile to the gross and the net of the bill, to the paisa.
  assert.equal(d.grossPaise + d.lines.reduce((n, l) => n + l.sign * l.amountPaise, 0), d.netPaise);
  for (const l of d.lines.filter((l) => l.bp)) assert.equal(l.amountPaise, shareOf(l.basePaise, l.bp), l.kind);
  const words = Object.fromEntries(d.lines.map((l) => [l.kind, l.working]));
  assert.equal(words.ADVANCE, "10 % of ₹2,92,36,200.00; outstanding ₹2,25,00,000.00");
  assert.equal(words.RETENTION, "5 % of ₹2,92,36,200.00; limit ₹7,40,00,000.00 not reached, ₹4,29,20,000.00 was held before");
  assert.equal(words.SECURED_PAID, "75 % of ₹56,35,600.00; TMT Fe550D 96.500 MT at ₹58,400.00");
  assert.equal(words.TDS, "2 % of ₹2,92,36,200.00");
  assert.deepEqual(d.lines.filter((l) => l.adviser).map((l) => l.kind), ["GST", "TDS", "CESS"]);
  // The safety penalty of the client is expected on this bill, and is no line of ours.
  assert.deepEqual(d.expected.map((x) => [x.reference, x.sourceNo, x.kindLabel, x.amountPaise, x.state]), [["CLD-0001", "CSP-0001", "Safety penalty", 1000000, "EXPECTED"]]);
  assert.equal(d.expectedNetPaise, 2961290000);
  assert.deepEqual(getBill(deps, ask("harish.n", {}, d.billId)).expected.map((x) => x.sourceNo), ["CSP-0001"]);
});
test("SPS-15: the advance is spread over the band of the contract", () => {
  const d = working("venkat.s", "NH44-B/SPS-15");
  assert.deepEqual(money(d), {
    GST: 603720000,
    RETENTION: -167700000,
    SECURITY: -83850000,
    ADVANCE: -419250000,
    TDS: -67080000,
    GST_TDS: -67080000,
    CESS: -33540000,
  });
  assert.equal(d.netPaise, 3119220000);
  assert.equal(
    d.lines.find((l) => l.kind === "ADVANCE").working,
    "₹8,60,00,000.00 spread over 10 % to 90 % of the contract; ₹3,35,40,000.00 of this bill counts; outstanding ₹5,68,00,000.00",
  );
});
test("retention and security deposit stop at the limit, and say so", () =>
  inside(() => {
    const held = takenSoFar(scope(lake)).retentionPaise;
    const near = fill(lake, 100000000, { terms: { retentionLimitPaise: held + 1234 } }),
      line = near.lines.find((l) => l.kind === "RETENTION");
    assert.equal(line.amountPaise, 1234);
    assert.match(workingOf(line), /stops at the limit/);
    const full = fill(lake, 100000000, { terms: { retentionLimitPaise: held } });
    assert.ok(!full.lines.some((l) => l.kind === "RETENTION"));
    assert.ok(full.notes.some((n) => n.kind === "RETENTION" && /limit/.test(n.reason)));
    const deposit = takenSoFar(scope(bridge)).securityPaise;
    assert.equal(fill(bridge, 100000000, { terms: { securityLimitPaise: deposit + 1 } }).lines.find((l) => l.kind === "SECURITY").amountPaise, 1);
  }));
test("the advance is never taken back beyond what is outstanding, nor outside its band", () =>
  inside(() => {
    const left = takenSoFar(scope(lake)).advanceOutstandingPaise,
      big = fill(lake, left * 11);
    assert.equal(big.lines.find((l) => l.kind === "ADVANCE").amountPaise, left);
    // At the edge of the band only the part inside counts.
    const g = scope(lake),
      { terms } = contractRules(g),
      billed = takenSoFar(g).billedPaise,
      end = Math.round(((billed + 5000) * 10000) / terms.valuePaise);
    const edge = fill(lake, 100000000, { terms: { valuePaise: 1000000, recovery: { perBillBp: 1000, fromBp: 0, toBp: 10000 } } });
    assert.ok(end > 0 && !edge.lines.some((l) => l.kind === "ADVANCE"));
    assert.ok(edge.notes.some((n) => n.kind === "ADVANCE"));
  }));
test("interest on the advance: only where the contract charges it, for the days since the last bill", () =>
  inside(() => {
    // The contract of NH-44 says "Bank rate" and no figure: nothing is worked out, and it says why.
    const without = fill(bridge, 100000000);
    assert.ok(!without.lines.some((l) => l.kind === "ADVANCE_INTEREST"));
    assert.ok(without.notes.some((n) => n.kind === "ADVANCE_INTEREST" && /rate/.test(n.reason)));
    assert.ok(!fill(lake, 100000000, { terms: { advanceInterestBp: 900 } }).lines.some((l) => l.kind === "ADVANCE_INTEREST"));
    const open = takenSoFar(scope(bridge)).advanceOutstandingPaise,
      line = fill(bridge, 100000000, { terms: { advanceInterestBp: 900 } }).lines.find((l) => l.kind === "ADVANCE_INTEREST");
    // SPS-15 ends on 30 November: 18 days.
    assert.deepEqual([line.basePaise, line.days, line.amountPaise], [open, 18, Math.round((open * 900 * 18) / 3650000)]);
    // An instalment that came in between carries its own days.
    const like = one("SELECT * FROM bill_advances WHERE project_id=? ORDER BY received_on DESC LIMIT 1", bridge);
    s.save("bill_advances", { project_id: bridge, contract_id: like.contract_id, direction: "received", reference: "T-LATE", received_on: "2026-12-08", amount_paise: 36500000, balance_on: "2026-12-08", activation_id: like.activation_id });
    assert.deepEqual(
      fill(bridge, 100000000, { terms: { advanceInterestBp: 1000 } }).lines.filter((l) => l.kind === "ADVANCE_INTEREST").map((l) => [l.days, l.basePaise]),
      [[10, 36500000], [18, open]],
    );
  }));
test("the secured advance is on the listed materials that are at site on the day, and nothing else", () =>
  inside(() => {
    const g = scope(lake),
      steel = one("SELECT id FROM mdm_items WHERE code='ITM-00125' AND project_id=?", lake).id,
      cement = one("SELECT id FROM mdm_items WHERE code='CEM-00019' AND project_id=?", lake).id,
      [there] = materialsAtSite(g, [steel], "2026-12-18");
    assert.equal(there.quantityMilli, one("SELECT sum(quantity_milli-damaged_milli) n FROM inv_stock WHERE item_id=? AND project_id=?", steel, lake).n);
    const line = fill(lake, 745015000, { materials: undefined }).lines.find((l) => l.kind === "SECURED_PAID");
    assert.deepEqual(line.materials.map((m) => m.code), ["ITM-00125"]);
    assert.equal(line.amountPaise, shareOf(priced(there.quantityMilli, there.ratePaise), 7500));
    // Cement lies in the same store. The contract does not name it until the terms do.
    assert.ok(materialsAtSite(g, [cement], "2026-12-18")[0].quantityMilli > 0);
    assert.equal(fill(lake, 745015000, { materials: undefined, terms: { securedItems: [steel, cement] } }).lines.find((l) => l.kind === "SECURED_PAID").materials.length, 2);
    // Before the first receipt nothing was at site. A contract without a list gets nothing.
    assert.deepEqual(materialsAtSite(g, [steel], "2024-01-01"), []);
    const none = fill(lake, 745015000, { materials: undefined, terms: { securedItems: [] } });
    assert.ok(!none.lines.some((l) => l.kind === "SECURED_PAID"));
    assert.ok(none.notes.some((n) => n.kind === "SECURED_PAID"));
    assert.ok(!fill(lake, 745015000, { materials: undefined, off: ["secured_advance"] }).lines.some((l) => l.kind === "SECURED_PAID"));
    // NH-44 has no secured advance at all.
    assert.ok(!fill(bridge, 745015000, { materials: undefined }).lines.some((l) => l.kind.startsWith("SECURED")));
  }));
test("each tax line is off when its switch is off for the contract", () => {
  const kinds = (off) => fill(bridge, 100000000, { off }).lines.map((l) => l.kind).filter((k) => ["TDS", "GST_TDS", "CESS"].includes(k));
  assert.deepEqual(kinds([]), ["TDS", "GST_TDS", "CESS"]);
  assert.deepEqual(kinds(["tds"]), ["GST_TDS", "CESS"]);
  assert.deepEqual(kinds(["gst_tds"]), ["TDS", "CESS"]);
  assert.deepEqual(kinds(["labour_cess"]), ["TDS", "GST_TDS"]);
  inside(() => {
    const contractId = one("SELECT id FROM proj_contracts WHERE project_id=?", lake).id;
    putSettings(deps, ask("ramesh.p", { key: "bill.opt.tds", projectId: lake, contractId, value: false, reason: "Certificate of no deduction" }));
    const p = previewBill(deps, ask("pavan.r", { projectId: lake }));
    assert.ok(!p.deductions.some((l) => l.kind === "TDS"));
    assert.ok(p.notes.some((n) => n.kind === "TDS" && n.reason === "Switched off for this contract"));
  });
});
test("GST is split by the two registrations, and an odd paisa goes to CGST", () =>
  inside(() => {
    const gst = (d) => d.lines.find((l) => l.kind === "GST");
    const client = one("SELECT * FROM mdm_catalog WHERE page='partners' AND code='CL-LDL'"),
      register = (gstin) => db.prepare("UPDATE mdm_catalog SET details=json_set(details,'$.gstin',?) WHERE id=?").run(gstin, client.id);
    // Without the GSTIN of the client: one amount, and the reason.
    register("");
    const bare = fill(lake, 105);
    assert.equal(gst(bare).split, undefined);
    assert.ok(bare.notes.some((n) => n.kind === "GST"));
    register("36AAACL1234M1Z5");
    assert.deepEqual(gst(fill(lake, 105)), { ...gst(bare), split: { cgstPaise: 10, sgstPaise: 9 } });
    register("29AAACL1234M1Z5");
    assert.deepEqual(gst(fill(lake, 105)).split, { igstPaise: 19 });
  }));
test("an amount that a request carries is not read, and stays in the audit trail", () =>
  inside(() => {
    const draft = billOf("LVR-A/RA-19"),
      saved = saveBill(deps, ask("pavan.r", { ...december, version: draft.version, deductions: [{ kind: "RETENTION", amountPaise: 0 }], netPaise: 1, materials: [{ quantityMilli: 1, ratePaise: 1 }] }, draft.id));
    assert.equal(saved.grossPaise, 745015000);
    assert.equal(saved.deductions.find((l) => l.kind === "RETENTION").amountPaise, 37250750);
    assert.notEqual(saved.netPaise, 1);
    const note = JSON.parse(one("SELECT after_json a FROM core_audit WHERE entity='bill_bills' AND record_id=? AND after_json LIKE '%typed_amount_ignored%'", draft.id).a);
    assert.deepEqual(Object.keys(JSON.parse(note.sent)).sort(), ["deductions", "materials", "netPaise"]);
  }));
test("M-04 is withheld once, in SPS-14, and not again", () => {
  const [p] = listWithheld(deps, ask("venkat.s", { projectId: bridge })).projects,
    [row] = p.rows;
  assert.deepEqual(
    [row.reference, row.milestone, row.dueOn, row.achievedOn, row.daysLate, row.bp, row.amountPaise, row.bill, row.rule, row.state],
    ["WHD-0001", "M-04", "2026-09-30", "2026-10-20", 20, 100, 860000000, "NH44-B/SPS-14", "Refund if completed in time", "WITHHELD"],
  );
  assert.deepEqual([p.rows.length, p.heldPaise, p.late.length, p.completion.code, p.completion.inTime], [1, 860000000, 0, "M-20", false]);
  assert.ok(!fill(bridge, 100000000).lines.some((l) => l.kind === "WITHHELD"));
  const sps14 = billOf("NH44-B/SPS-14"),
    m04 = one("SELECT milestone_id id FROM bill_withheld").id,
    again = (body = {}, who = "harish.n") => recordWithheld(deps, ask(who, { projectId: bridge, billId: sps14.id, milestoneId: m04, ...body }), key());
  fails(() => again(), 409, "This milestone money is withheld already");
  fails(() => again({ billId: billOf("NH44-B/SPS-15").id }), 409, "The certification of this bill enters the withheld money by itself");
  fails(() => again({}, "mounika.s"), 403);
  // The rule of the contract gives it back. Nobody asks for it before the work is complete.
  fails(() => askRefund(deps, ask("venkat.s", { on: "2026-12-18", letterNo: "L-1" }, row.id)), 409, "The contract gives it back when the work is completed in time");
});
test("a late milestone is withheld in the next bill, and only from the day that it is late", () =>
  inside(() => {
    db.prepare("UPDATE proj_records SET due_on='2026-12-20' WHERE reference='M-13' AND project_id=?").run(bridge);
    // The period of the bill ends on 31 December, but nobody knows yet that it will be missed.
    assert.ok(!fill(bridge, 100000000, { on: "2026-12-31" }).lines.some((l) => l.kind === "WITHHELD"));
    db.prepare("UPDATE proj_records SET due_on='2026-12-10' WHERE reference='M-13' AND project_id=?").run(bridge);
    const line = fill(bridge, 100000000, { on: "2026-12-31" }).lines.find((l) => l.kind === "WITHHELD");
    assert.deepEqual([line.sourceNo, line.amountPaise, line.daysLate], ["M-13", 1075000000, 8]);
    assert.ok(!fill(bridge, 100000000, { off: ["milestone_withheld"] }).lines.some((l) => l.kind === "WITHHELD"));
    assert.deepEqual(listWithheld(deps, ask("venkat.s", { projectId: bridge })).projects[0].late.map((m) => m.code), ["M-13"]);
  }));
// From the draft to the accepted certification, as the people of the demo do it.
function certify(project, billId, more = {}) {
  const surveyor = project === lake ? "pavan.r" : "mounika.s",
    manager = project === lake ? "ramesh.p" : "venkat.s";
  const c = recordCertification(deps, ask(surveyor, { billId, stage: "CERTIFIED", on: "2026-12-18", byName: "The client", fileId: paper(project, surveyor), ...more }), key());
  submitCertification(deps, ask(surveyor, {}, c.id), key());
  act("harish.n", "BILL_CERTIFICATION", c.id);
  act(manager, "BILL_CERTIFICATION", c.id);
  return s.find("bill_certifications", c.id);
}
test("the work is complete in time: the next bill brings the money back, once, and posts it", () =>
  inside(() => {
    const sps15 = billOf("NH44-B/SPS-15");
    db.prepare("UPDATE proj_records SET due_on='2026-12-15' WHERE reference='M-20' AND project_id=?").run(bridge);
    db.prepare("UPDATE proj_records SET due_on='2026-12-14' WHERE reference IN ('M-13','M-16') AND project_id=?").run(bridge);
    db.prepare("UPDATE proj_milestones SET actual='2026-12-14' WHERE project_id=? AND contractual=1 AND actual IS NULL").run(bridge);
    const line = fill(bridge, 100000000).lines.find((l) => l.kind === "WITHHELD_REFUND");
    assert.deepEqual([line.sign, line.amountPaise, line.sourceNo], [1, 860000000, "WHD-0001 · M-04"]);
    // A bill of a period before the completion does not claim it.
    assert.ok(!fill(bridge, 100000000, { on: "2026-12-13" }).lines.some((l) => l.kind === "WITHHELD_REFUND"));
    // It stands in the bill that the client has, so the next one leaves it out.
    const g = scope(bridge),
      filled = fill(bridge, sps15.gross_paise, { id: sps15.id, on: "2026-12-18", kind: "STAGE" });
    s.save("bill_bills", { deductions_json: JSON.stringify(filled.lines), net_paise: filled.netPaise, period_to: "2026-12-18", submitted_on: "2026-12-18", client_state: "SUBMITTED" }, sps15);
    assert.ok(!fill(bridge, 100000000).lines.some((l) => l.kind === "WITHHELD_REFUND"));
    const before = billingFigures(g).withheldPaise,
      done = certify(bridge, sps15.id);
    assert.ok(JSON.parse(done.deductions_json).some((l) => l.kind === "WITHHELD_REFUND"));
    const row = one("SELECT * FROM bill_withheld WHERE reference='WHD-0001'");
    assert.deepEqual([row.state, row.refund_bill_id, row.refunded_on], ["REFUNDED", sps15.id, "2026-12-18"]);
    assert.equal(before - billingFigures(g).withheldPaise, 860000000);
    assert.equal(one("SELECT sum(withheld_paise-released_paise) n FROM proj_milestone_money WHERE record_id=? AND deleted_at IS NULL", row.milestone_id).n, 0);
    assert.deepEqual(queued("bill.post.withheld_refund").map((q) => [q.doc_no, q.amount_paise]), [["WHD-0001", 860000000]]);
    // The certified bill posts the rest: both together are what the client pays.
    const split = JSON.parse(one("SELECT tax_split t FROM core_posting_queue WHERE event_name='bill.post.client_bill_certified' AND doc_id=?", sps15.id).t);
    assert.equal(split.receivable + 860000000, done.net_paise);
    const taken = ["retention", "security", "advance", "tds", "gst_tds", "cess"].reduce((n, k) => n + split[k], 0);
    assert.equal(split.receivable + taken, done.certified_paise + split.gst);
    assert.ok(!("withheld_refund" in split));
  }));
test("where the contract has another rule, the Project Manager asks and the next bill claims it", () =>
  inside(() => {
    db.prepare("UPDATE bill_withheld SET refund_rule='On the decision of the engineer'").run();
    const { id } = one("SELECT id FROM bill_withheld"),
      refund = (who, body = {}) => askRefund(deps, ask(who, { on: "2026-12-18", letterNo: "CLS/NH/044", ...body }, id));
    assert.ok(!fill(bridge, 100000000).lines.some((l) => l.kind === "WITHHELD_REFUND"));
    fails(() => refund("mounika.s"), 403);
    fails(() => refund("venkat.s", { letterNo: "" }), 422);
    fails(() => refund("venkat.s", { offline: true }), 409);
    assert.deepEqual([refund("venkat.s").state, one("SELECT asked_ref r FROM bill_withheld").r], ["REFUND_ASKED", "CLS/NH/044"]);
    fails(() => refund("venkat.s"), 409);
    assert.equal(fill(bridge, 100000000).lines.find((l) => l.kind === "WITHHELD_REFUND").amountPaise, 860000000);
  }));
test("the registers add up: each bill, what was before, and the total of the ledger", () => {
  const { projects } = getAdvancesSummary(deps, ask("harish.n"));
  assert.deepEqual(projects.map((p) => p.projectId), [lake, bridge]);
  for (const p of projects) {
    const g = scope(p.projectId),
      before = takenSoFar(g),
      total = (rows) => rows.reduce((n, r) => n + r.amountPaise, 0);
    assert.equal(total(p.advance.rows), p.advance.recoveredPaise);
    assert.equal(p.advance.receivedPaise - p.advance.recoveredPaise, p.advance.outstandingPaise);
    assert.equal(total(p.advance.received), p.advance.receivedPaise);
    assert.equal(total(p.retention.rows), before.retentionPaise);
    assert.equal(total(p.security.rows), before.securityPaise);
    assert.ok([p.advance, p.retention, p.security].every((x) => x.rows.every((r) => r.amountPaise > 0)));
    // The plan clears the advance month by month, never below nothing.
    const { months, leftPaise, clearedIn } = p.advance.schedule;
    assert.equal(total(months) + leftPaise, p.advance.outstandingPaise);
    assert.ok(months.every((m, i) => m.outstandingPaise === p.advance.outstandingPaise - total(months.slice(0, i + 1)) && m.outstandingPaise >= 0));
    assert.equal(!!clearedIn, leftPaise === 0);
    assert.ok(months.every((m) => m.month > "2026-11"));
  }
  const [a, b] = projects;
  assert.deepEqual([a.advance.receivedPaise, a.advance.outstandingPaise, a.advance.interest], [7400000000, 2250000000 - 292362000, null]);
  assert.deepEqual([b.advance.receivedPaise, b.advance.outstandingPaise, b.advance.interest, b.advance.interestBp], [8600000000, 5680000000 - 419250000, "Bank rate", null]);
  assert.deepEqual(b.advance.received.map((r) => r.amountPaise), [4300000000, 4300000000]);
  assert.deepEqual([a.retention.limitPaise, b.security.limitPaise], [7400000000, 2150000000]);
  // A contract without a recovery rule has no schedule.
  assert.deepEqual(recoverySchedule(scope(lake), { recovery: null }).months, []);
});
test("an instalment of the advance: Accounts enters it, the Accounts Manager approves, and it posts once", () =>
  inside(() => {
    const guaranteeId = one("SELECT id FROM proj_guarantees WHERE project_id=? AND kind='ADVANCE' ORDER BY valid_to LIMIT 1", bridge).id,
      enter = (body = {}, who = "mounika.s") => recordAdvance(deps, ask(who, { projectId: bridge, receivedOn: "2026-12-17", amountPaise: 100000000, bankRef: "UTR-ADV-1", guaranteeId, ...body }), key());
    // The whole advance of the contract was received already.
    fails(() => enter({}, "naveen.k"), 422, "This is more than the advance of the contract");
    db.prepare("UPDATE proj_contracts SET advance_bp=1200 WHERE project_id=?").run(bridge);
    const clerk = "naveen.k",
      manager = "lakshmi.v";
    fails(() => enter({}, "mounika.s"), 403);
    fails(() => enter({ guaranteeId: undefined }, clerk), 422, "Choose the bank guarantee of this advance");
    fails(() => enter({ bankRef: "" }, clerk), 422);
    fails(() => enter({ bankRef: "DEMO-UTR-1302" }, clerk), 409, "This bank reference is recorded already");
    const before = takenSoFar(scope(bridge)).advancePaise,
      entered = enter({}, clerk);
    assert.equal(entered.reference, "NH44-B/ADV-01");
    fails(() => enter({}, clerk), 409);
    // It counts nowhere before the approval.
    assert.equal(takenSoFar(scope(bridge)).advancePaise, before);
    assert.equal(getAdvancesSummary(deps, ask("venkat.s", { projectId: bridge })).projects[0].advance.waiting.length, 1);
    act(manager, "BILL_ADVANCE", entered.id);
    assert.equal(takenSoFar(scope(bridge)).advancePaise, before + 100000000);
    assert.deepEqual(queued("bill.post.advance_received").map((q) => [q.doc_no, q.amount_paise]), [["NH44-B/ADV-01", 100000000]]);
    assert.equal(queued("proj.advance.received").filter((q) => q.doc_no === "NH44-B/ADV-01").length, 0);
    // One that came back can be entered again with the same bank reference.
    const second = enter({ bankRef: "UTR-ADV-2" }, clerk);
    act(manager, "BILL_ADVANCE", second.id, { action: "return", comment: "Another project" });
    assert.equal(enter({ bankRef: "UTR-ADV-2" }, clerk).state, "SUBMITTED");
    assert.equal(takenSoFar(scope(bridge)).advancePaise, before + 100000000);
  }));
test("compensation for delay is entered from the client's order, beside our own days, and decided by the Project Manager", () =>
  inside(() => {
    const extensionId = one("SELECT id FROM plan_documents WHERE project_id=? AND json_extract(payload,'$.revisionType')='EOT'", bridge).id,
      enter = (body = {}, who = "mounika.s") =>
        recordClientDeduction(
          deps,
          ask(who, {
            projectId: bridge,
            kind: "COMPENSATION_FOR_DELAY",
            description: "Delay of the substructure",
            noticeOn: "2026-12-17",
            clause: "Clause 2",
            orderNo: "PIU/KNL/221",
            leviedBy: "PIU Kurnool",
            amountPaise: 5000000,
            expectedBillId: billOf("NH44-B/SPS-15").id,
            extensionId,
            fileId: paper(bridge, "mounika.s"),
            ...body,
          }),
          key(),
        );
    fails(() => enter({ clause: "" }), 422, "Enter the clause of the contract");
    fails(() => enter({ orderNo: "" }), 422, "Enter the number of the authority's order");
    fails(() => enter({ leviedBy: "" }), 422);
    fails(() => enter({ fileId: undefined }), 422, "Attach the client's document");
    fails(() => enter({ amountPaise: 0 }), 422, "Enter the amount");
    fails(() => enter({ extensionId: key() }), 422);
    fails(() => enter({ expectedBillId: billOf("LVR-A/RA-18").id }), 422);
    fails(() => enter({}, "pavan.r"), 403);
    const d = enter();
    assert.deepEqual([d.state, d.waits, d.extension.reference, d.extension.days], ["EXPECTED", true, "BL/00004", 45]);
    // HND-0006: 52 days of flood. The stop of the subcontractor is no reason for more time.
    assert.deepEqual(d.hindrance.causes, [{ cause: "WEATHER", daysMilli: 52000, nos: ["HND-0006"] }]);
    assert.deepEqual(working("venkat.s", "NH44-B/SPS-15").expected.map((x) => x.reference), [d.reference]);
    // It is no deduction of ours: the lines and the net of the bill are the same.
    assert.equal(working("venkat.s", "NH44-B/SPS-15").netPaise, 3119220000);
    const decide = (decision, who = "venkat.s", more = {}) => decideClientDeduction(deps, ask(who, { decision, reason: "The flood is on record", version: s.find("bill_client_deductions", d.id).version, ...more }, d.id), key());
    fails(() => act("venkat.s", "BILL_DEDUCTION", d.id), 422, "Choose Accept, Dispute or Ask for extension of time");
    fails(() => decide("ACCEPT", "mounika.s"), 403);
    fails(() => decide("LATER"), 422);
    fails(() => decide("ACCEPT", "venkat.s", { reason: "ok" }), 422, "Give a reason");
    fails(() => decide("ACCEPT", "venkat.s", { version: 99 }), 409, "Record changed");
    const disputed = decide("DISPUTE");
    assert.deepEqual([disputed.state, disputed.decision, disputed.decidedBy, queued("bill.post.client_deduction").length], ["DISPUTED", "DISPUTE", "Venkat S", 0]);
    fails(() => decide("ACCEPT"), 409, "This deduction is decided already");
    const more = enter({ orderNo: "PIU/KNL/222" }),
      time = decideClientDeduction(deps, ask("venkat.s", { decision: "ASK_EXTENSION", reason: "45 days are asked", version: more.version }, more.id), key());
    assert.deepEqual([time.state, time.decision], ["EXPECTED", "ASK_EXTENSION"]);
    // Switched off: the client still can, but nobody enters it here.
    putSettings(deps, ask("venkat.s", { key: "bill.opt.compensation_for_delay", projectId: bridge, value: false, reason: "Not used in this contract" }));
    fails(() => enter(), 409, "Compensation for delay is switched off for this contract");
  }));
test("an accepted deduction posts its cost once; a safety penalty is posted by Safety alone", () =>
  inside(() => {
    const body = (more) => ({ projectId: lake, kind: "TESTING", description: "Third party cube tests", noticeOn: "2026-12-16", amountPaise: 250000, fileId: paper(lake, "pavan.r"), ...more }),
      enter = (more) => recordClientDeduction(deps, ask("pavan.r", body(more)), key()),
      d = enter();
    fails(() => decideClientDeduction(deps, ask("ramesh.p", { decision: "ASK_EXTENSION", reason: "Not a delay", version: d.version }, d.id), key()), 422);
    decideClientDeduction(deps, ask("ramesh.p", { decision: "ACCEPT", reason: "The tests were ours", version: d.version }, d.id), key());
    assert.deepEqual(queued("bill.post.client_deduction").map((q) => [q.doc_no, q.amount_paise, JSON.parse(q.tax_split)]), [[d.reference, 250000, { testing: 250000 }]]);
    // CSP-0001 is accepted and posted in Safety. Here it is read, never decided or posted again.
    const penalty = one("SELECT * FROM hse_client_penalties WHERE reference='CSP-0001'"),
      first = one("SELECT * FROM bill_client_deductions WHERE penalty_id=?", penalty.id);
    assert.equal(all("SELECT 1 FROM wf_instances WHERE doc_id=?", first.id).length, 0);
    fails(() => enter({ penaltyId: penalty.id }), 409, "This safety penalty is entered already");
    fails(() => decideClientDeduction(deps, ask("ramesh.p", { decision: "ACCEPT", reason: "Our mistake", version: first.version }, first.id), key()), 409, "A safety penalty is decided in Safety");
    assert.equal(queued("hse.post.client_penalty").length, 1);
    const [view] = listClientDeductions(deps, ask("ramesh.p", { projectId: lake })).projects,
      row = view.rows.find((r) => r.id === first.id);
    assert.deepEqual([row.penalty.no, row.penalty.word, row.waits], ["CSP-0001", "Pass on to the subcontractor, in approval", false]);
    // The client takes the penalty back: nothing is expected on the bill any more.
    s.save("hse_client_penalties", { state: "WAIVED" }, penalty);
    assert.deepEqual(working("ramesh.p", "LVR-A/RA-18").expected, []);
    s.save("hse_client_penalties", { state: "ACCEPTED" }, s.find("hse_client_penalties", penalty.id));
    // Entered wrongly: the Project Manager sends it back, and nothing is expected any more.
    const wrong = enter({ amountPaise: 99 });
    act("ramesh.p", "BILL_DEDUCTION", wrong.id, { action: "return", comment: "Another contract" });
    assert.equal(s.find("bill_client_deductions", wrong.id).state, "CLOSED");
    assert.equal(queued("bill.post.client_deduction").length, 1);
  }));
test("the same request twice writes once", async () => {
  const pavan = await as("pavan.r"),
    fileId = paper(lake, "pavan.r"),
    id = key(),
    send = () =>
      pavan(
        "bill/client-deductions",
        "POST",
        { projectId: lake, kind: "WATER_POWER", description: "Water of November", noticeOn: "2026-12-15", amountPaise: 120000, fileId },
        201,
        id,
      );
  assert.deepEqual(await send(), await send());
  assert.equal(all("SELECT 1 FROM bill_client_deductions WHERE kind='WATER_POWER'").length, 1);
});
test("every route answers from the server, and 403 to a person without the right", async () => {
  const reader = await as("harish.n"),
    ra18 = billOf("LVR-A/RA-18").id,
    get = ["bill/deductions", "bill/advances-summary", "bill/withheld", "bill/client-deductions"];
  for (const path of get) assert.ok(await reader(path + (path === "bill/deductions" ? "?billId=" + ra18 : "")), path);
  await reader("bill/deductions", "GET", undefined, 422);
  // Raju B is an engineer of the site.
  const stranger = await as("raju.b");
  for (const path of get) await stranger(path, "GET", undefined, 403);
  for (const path of ["bill/withheld", "bill/client-deductions", "bill/advance-receipts"]) await stranger(path, "POST", { projectId: lake }, 403);
  // A person of the other project sees neither the bill nor the registers.
  const other = await as("mounika.s");
  await other("bill/deductions?billId=" + ra18, "GET", undefined, 403);
  await other("bill/advances-summary?projectId=" + lake, "GET", undefined, 403);
  assert.deepEqual((await other("bill/client-deductions")).projects.map((p) => p.projectId), [bridge]);
});
test("an empty draft has no lines and does not leave; only a draft says what is missing", () =>
  inside(() => {
    const sps = billOf("NH44-B/SPS-16");
    db.prepare("UPDATE mdm_catalog SET details=json_set(details,'$.gstin','') WHERE page='partners' AND code='CL-LDL'").run();
    assert.deepEqual(working("mounika.s", "NH44-B/SPS-16").lines, []);
    fails(() => submitBill(deps, ask("mounika.s", {}, sps.id), key()), 422);
    const draft = working("pavan.r", "LVR-A/RA-19");
    assert.ok(draft.notes.some((n) => n.kind === "GST"));
    assert.deepEqual(working("pavan.r", "LVR-A/RA-18").notes, []);
  }));
