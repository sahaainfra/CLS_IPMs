// ERP-136: price variation by the formula of the contract with one shared index table, and
// the check of the material before each bill. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedBillPrice } from "../seeds/demo/billPrice.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { reviseBill, sendToClient, submitBill } from "../src/server/modules/bill/bills.js";
import { getBill, getChecklist } from "../src/server/modules/bill/billView.js";
import { recordCertification, submitCertification } from "../src/server/modules/bill/certifications.js";
import { explainCheck, getConsumption, makeCheck, offerRecon } from "../src/server/modules/bill/consumption.js";
import { changed } from "../src/server/modules/bill/contractTerms.js";
import { nitTerms } from "../src/server/modules/bill/nitTemplate.js";
import { contractRules } from "../src/server/modules/bill/options.js";
import { listStatements, passIndex, putIndex, saveStatement } from "../src/server/modules/bill/priceVariation.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { componentPaise } from "../src/server/modules/ctr/priceFormula.js";
import { working } from "../src/server/modules/ctr/variation.js";
import { indicesOf } from "../src/server/modules/ctr/priceIndices.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { on } from "../src/server/platform/events/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  deps = withCtr(withBill({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  scope = (project, who = "harish.n") => billScope(deps, actor(who), project, "bill.home.view", "ff.bill.p2216"),
  act = (who, docType, docId) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", { action: "approve" }, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who) =>
    files(deps).generatedPdf(actor(who), { projectId: project, name: "client.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  linesOf = (id) => all("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND deleted_at IS NULL", id),
  statements = (who, projectId) => listStatements(deps, ask(who, { projectId })).projects[0],
  // Another value of an index, entered by the QS and checked by the Billing Manager.
  put = (projectId, name, month, valueMilli, checked = true) => {
    const { id } = putIndex(deps, ask(projectId === lake ? "pavan.r" : "mounika.s", { projectId, name, month, valueMilli, source: "Test bulletin" }), key());
    if (checked) passIndex(deps, ask("harish.n", { projectId }, id));
    return id;
  },
  // Other terms of a contract, for one test.
  terms = (project, more) => {
    const row = one("SELECT * FROM bill_contract_terms WHERE project_id=? AND state='APPROVED' AND deleted_at IS NULL", project);
    db.prepare("UPDATE bill_contract_terms SET more_json=? WHERE id=?").run(JSON.stringify({ ...JSON.parse(row.more_json), ...more }), row.id);
  },
  norms = (...more) => JSON.parse(one("SELECT more_json n FROM bill_contract_terms WHERE project_id=? AND state='APPROVED'", lake).n).consumptionNorms.concat(more),
  none = { code: "E&M", material: "Steel", milli: 0 };
const inside = (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
const people = new Map();
async function as(name) {
  if (!people.has(name)) people.set(name, await login(name));
  return people.get(name);
}
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));

test("the formula of clause 10CC: the components are 100 % and every one is worked out", () =>
  inside(() => {
    const priceComponents = nitTerms.priceComponents.map((c) => ({ ...c, index: "Test " + c.name }));
    assert.deepEqual(
      priceComponents.map((c) => [c.name, c.bp]),
      [["Cement", 1000], ["Labour", 2500], ["Other materials", 3000], ["Diesel", 0], ["Steel", 3500]],
    );
    assert.equal(priceComponents.reduce((n, c) => n + c.bp, 0), 10000);
    terms(bridge, { priceComponents });
    // Base 100; cement 110, labour 104, others 102, diesel 150, steel 96.
    for (const [name, now] of [["Cement", 110], ["Labour", 104], ["Other materials", 102], ["Diesel", 150], ["Steel", 96]]) {
      put(bridge, "Test " + name, "2025-05", 100000);
      put(bridge, "Test " + name, "2026-11", now * 1000);
    }
    const view = saveStatement(deps, ask("mounika.s", { projectId: bridge, billId: billOf("NH44-B/PA-15").id }));
    // SPS-15 is ₹3,35,40,000.00: +1 %, +1 %, +0.6 %, 0 and −1.4 % of it.
    assert.deepEqual(
      view.working.components.map((c) => c.amountPaise),
      [33540000, 33540000, 20124000, 0, -46956000],
    );
    assert.equal(view.amountPaise, 40248000);
    // The detail adds up to the line of the bill, and that to its gross.
    assert.equal(view.working.components.reduce((n, c) => n + c.amountPaise, 0), view.amountPaise);
    assert.deepEqual(linesOf(view.billId).map((l) => [l.item_kind, l.item_code, l.amount_paise]), [["ESCALATION", "PA-15", 40248000]]);
    assert.equal(billOf("NH44-B/PA-15").gross_paise, 40248000);
  }));
test("one arithmetic: half a paisa goes away from zero, and the months of a quarter are averaged", () => {
  assert.equal(componentPaise(1000000, 5000, 100000, [110000]), 50000);
  assert.equal(componentPaise(1, 10000, 200000, [300000]), 1);
  assert.equal(componentPaise(1, 10000, 200000, [100000]), -1);
  assert.equal(componentPaise(300000000, 2000, 100000, [101000, 102000, 106000]), 1800000);
});
test("ESC-04 waits for the index of December: it is named, and no line is in the bill", () => {
  const p = statements("pavan.r", lake),
    esc = p.statements[0];
  assert.deepEqual([esc.reference, esc.word, esc.amountPaise, esc.periodFrom, esc.periodTo], ["LVR-A/ESC-04", "WAITING", 0, "2026-10-01", "2026-12-31"]);
  assert.deepEqual(esc.waiting.map((w) => [w.kind, w.of]), [["INDEX", "2026-12"], ["BILL", "LVR-A/RA-18"], ["BILL", "LVR-A/RA-19"]]);
  assert.deepEqual(esc.waiting[0].names, ["Steel, demo index", "Cement, demo index"]);
  assert.deepEqual(linesOf(esc.billId), []);
  // October and November are there, and nothing is worked out with two months of three.
  assert.deepEqual(esc.working.components.map((c) => [c.months.map((m) => m.valueMilli), c.amountPaise]), [[[146300, 147100, null], null], [[128500, 128900, null], null]]);
  const sheet = getChecklist(deps, ask("pavan.r", {}, esc.billId)).lines.find((l) => l.key === "PRICE_VARIATION");
  assert.equal(sheet.word, "MISSING");
  fails(() => submitBill(deps, ask("pavan.r", {}, esc.billId), key()), 422);
  // The one before, as it stands on paper.
  const before = p.statements[1];
  assert.deepEqual([before.reference, before.word, before.certifiedPaise, before.receivedOn], ["LVR-A/ESC-03", "PAID", 179630000, "2026-12-16"]);
  assert.equal(p.formula.baseMonth, "2025-03");
});
test("the month that was missing completes the statement; an index that changes asks for it again", () =>
  inside(() => {
    const { id } = billOf("LVR-A/ESC-04"),
      again = () => saveStatement(deps, ask("pavan.r", { projectId: lake, billId: id, amountPaise: 99 }));
    put(lake, "Steel, demo index", "2026-12", 148600);
    const unchecked = put(lake, "Cement, demo index", "2026-12", 129600, false);
    assert.deepEqual(again().waiting.slice(0, 1).map((w) => [w.kind, w.names]), [["UNCHECKED", ["Cement, demo index"]]]);
    passIndex(deps, ask("harish.n", { projectId: lake }, unchecked));
    assert.deepEqual(again().waiting.map((w) => w.kind), ["BILL", "BILL"]);
    // The certified bills of the quarter are the value, without the secured advance.
    db.prepare("UPDATE bill_bills SET state='CERTIFIED',certified_paise=gross_paise WHERE reference IN ('LVR-A/RA-18','LVR-A/RA-19')").run();
    const done = again(),
      value = 4053000000 + 2923620000 + 745015000;
    assert.deepEqual([done.word, done.valuePaise], ["DRAFT", value]);
    // Steel (146.3 + 147.1 + 148.6) / 3 over 140, 20 %. Cement (128.5 + 128.9 + 129.6) / 3 over 125, 10 %.
    const steel = Math.round((value * 0.2 * (442 - 420)) / 420),
      cement = Math.round((value * 0.1 * (387 - 375)) / 375);
    assert.deepEqual(done.working.components.map((c) => c.amountPaise), [steel, cement]);
    assert.equal(done.amountPaise, steel + cement);
    // What the request says about money is not read, and the bill says so in its log.
    assert.notEqual(done.amountPaise, 99);
  }));
test("only another person checks an index, and a checked one does not change", () =>
  inside(() => {
    const body = { projectId: lake, name: "Steel, demo index", month: "2026-12", valueMilli: 148600, source: "Bulletin" },
      { id } = putIndex(deps, ask("pavan.r", body), key());
    fails(() => passIndex(deps, ask("pavan.r", { projectId: lake }, id)), 403);
    // Corrected before the check.
    putIndex(deps, ask("pavan.r", { ...body, valueMilli: 148700 }), key());
    passIndex(deps, ask("harish.n", { projectId: lake }, id));
    fails(() => putIndex(deps, ask("pavan.r", body), key()), 409, "Index already checked");
    for (const wrong of [{ month: "2026-13" }, { valueMilli: 0 }, { valueMilli: 1.5 }, { source: "" }, { name: " " }])
      fails(() => putIndex(deps, ask("pavan.r", { ...body, month: "2027-01", ...wrong }), key()), 422);
    fails(() => putIndex(deps, ask("pavan.r", { ...body, month: "2027-01", fileId: paper(bridge, "mounika.s") }), key()), 422);
    // Its paper stands beside it.
    const fileId = paper(lake, "pavan.r");
    putIndex(deps, ask("pavan.r", { ...body, month: "2027-01", fileId }), key());
    assert.equal(statements("harish.n", lake).indices.find((i) => i.month === "2027-01").file.id, fileId);
  }));
test("one index entered once serves the statement of the client and the subcontractor's bill", () =>
  inside(() => {
    const list = indicesOf(scope(bridge)),
      sub = { components: [{ name: "Steel", index: "Steel for bridges, demo index", baseMonth: "2025-05", shareBp: 4000 }] },
      client = statements("mounika.s", bridge).statements.find((x) => x.reference === "NH44-B/PA-15");
    assert.equal(working(sub, 3354000000, "2026-11", list).total, client.working.components[0].amountPaise);
    assert.equal(all("SELECT 1 FROM ctr_pv_indices WHERE project_id=? AND month='2026-11' AND name LIKE 'Steel%'", bridge).length, 1);
    // What a subcontractor got in the month stands beside it, and the rest stays with us.
    const o = one("SELECT * FROM ctr_work_orders WHERE project_id=? LIMIT 1", bridge),
      bill = s.save("ctr_bills", { project_id: bridge, work_order_id: o.id, reference: "TEST-RA", running_no: 77, period_to: "2026-11-30", gross_paise: 1, net_paise: 1, state: "APPROVED" });
    s.save("ctr_pv_periods", { project_id: bridge, work_order_id: o.id, bill_id: bill, month: "2026-11", working: JSON.stringify({ rows: [], amountPaise: 21000000 }) });
    const now = (who) => statements(who, bridge).statements.find((x) => x.reference === "NH44-B/PA-15");
    assert.deepEqual([now("venkat.s").down?.map((x) => x.bill), now("venkat.s").downPaise], [["TEST-RA"], 21000000]);
  }));
test("PA-15 goes through the checklist, the chain, the client and the certification like any bill", () =>
  inside(() => {
    const { id, gross_paise } = billOf("NH44-B/PA-15"),
      sheet = () => getChecklist(deps, ask("mounika.s", {}, id)),
      view = () => getBill(deps, ask("mounika.s", {}, id));
    assert.equal(gross_paise, 68420000);
    assert.equal(sheet().lines.find((l) => l.key === "PRICE_VARIATION").word, "DONE");
    assert.equal(sheet().lines.find((l) => l.key === "CONSUMPTION").word, "NOT_NEEDED");
    assert.deepEqual([view().can.change, view().can.submit, view().statementLink], [false, true, "/bill/price-variation?project=NH44-B&id=" + id]);
    // An index moved after the statement was made: it does not leave with the old amount.
    inside(() => {
      db.prepare("UPDATE ctr_pv_indices SET value_milli=value_milli+1000 WHERE project_id=? AND month='2026-11'").run(bridge);
      assert.match(sheet().lines.find((l) => l.key === "PRICE_VARIATION").reason, /Work out the statement again/);
      fails(() => submitBill(deps, ask("mounika.s", {}, id), key()), 422);
    });
    for (const l of sheet().lines.filter((l) => l.word === "MISSING")) assert.fail("missing: " + l.key + " " + l.reason);
    submitBill(deps, ask("mounika.s", {}, id), key());
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge, billId: id })), 409, "A bill that was sent does not change");
    act("harish.n", "CLIENT_BILL", id);
    act("venkat.s", "CLIENT_BILL", id);
    assert.equal(billOf("NH44-B/PA-15").state, "APPROVED");
    sendToClient(deps, ask("venkat.s", { on: "2026-12-18" }, id), key());
    assert.equal(statements("mounika.s", bridge).statements.find((x) => x.billId === id).word, "SUBMITTED");
    // The client certifies less. What it certified goes to Accounts as escalation, once.
    inside(() => {
      const cert = recordCertification(
        deps,
        ask("mounika.s", {
          billId: id,
          stage: "CERTIFIED",
          on: "2026-12-18",
          byName: "PIU",
          fileId: paper(bridge, "mounika.s"),
          items: [{ itemId: linesOf(id)[0].id, certifiedPaise: 68000000, reason: "RATE", note: "Another bulletin" }],
        }),
        key(),
      );
      submitCertification(deps, ask("mounika.s", {}, cert.id), key());
      act("harish.n", "BILL_CERTIFICATION", cert.id);
      act("venkat.s", "BILL_CERTIFICATION", cert.id);
      const now = statements("mounika.s", bridge).statements.find((x) => x.billId === id);
      assert.deepEqual([now.word, now.amountPaise, now.certifiedPaise], ["CERTIFIED", 68420000, 68000000]);
      assert.equal(all("SELECT 1 FROM core_posting_queue WHERE event_name='bill.post.escalation_certified' AND doc_no LIKE '%PA-15%'").length, 1);
    });
    // Corrected: the revision works its own statement out.
    const next = reviseBill(deps, ask("venkat.s", { reason: "The client returned it: wrong bulletin" }, id));
    assert.deepEqual([next.revision, next.state, next.grossPaise], [1, "DRAFT", 68420000]);
    assert.equal(one("SELECT amount_paise n FROM bill_escalation_statements WHERE bill_id=?", next.id).n, 68420000);
    const kept = statements("mounika.s", bridge).statements.filter((x) => x.reference === "NH44-B/PA-15");
    assert.deepEqual(kept.map((x) => x.revision), [1]);
  }));
test("the next statement follows the cycle and the numbers of the contract, for whole months once", () =>
  inside(() => {
    const p = statements("mounika.s", bridge);
    assert.deepEqual(p.next, { from: "2026-12-01", to: "2026-12-31" });
    const made = saveStatement(deps, ask("mounika.s", { projectId: bridge }));
    assert.deepEqual([made.reference, made.word], ["NH44-B/PA-16", "WAITING"]);
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge, periodFrom: "2026-12-01", periodTo: "2026-12-31" })), 409, "This period has its statement already");
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge, periodFrom: "2026-10-05", periodTo: "2026-10-31" })), 422, "A statement is for whole months");
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge, billId: billOf("NH44-B/SPS-16").id })), 422, "Choose a price variation bill");
    // January has not begun.
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge })), 422, "This period has not begun yet");
    // A bill of work is never value of two quarters, and escalation is no value of itself.
    assert.deepEqual(statements("pavan.r", lake).next, { from: "2027-01-01", to: "2027-03-31" });
  }));
test("terms without a cycle have no next statement", () =>
  inside(() => {
    terms(bridge, { priceCycle: null });
    const p = statements("mounika.s", bridge);
    assert.deepEqual([p.next, p.can.make], [null, false]);
    fails(() => saveStatement(deps, ask("mounika.s", { projectId: bridge })), 422, "The terms have no formula with its indices");
  }));
// ---------- the material ----------
const checks = (who = "pavan.r") => getConsumption(deps, ask(who, { projectId: lake })).projects[0];
test("MCC-03: steel is 37.440 t above its limit, cement is within", () => {
  const rows = checks().checks.filter((c) => c.reference === "MCC-03"),
    of = (m) => rows.find((c) => c.material === m),
    steel = of("Steel"),
    cement = of("Cement");
  assert.deepEqual([steel.theoreticalMilli, steel.actualMilli, steel.bp, steel.word, steel.beyondMilli, steel.unit], [6240000, 6402240, 260, "ABOVE", 37440, "t"]);
  assert.deepEqual([steel.ratePaise, steel.beyondPaise], [5840000, 218649600]);
  assert.deepEqual([cement.theoreticalMilli, cement.actualMilli, cement.bp, cement.word, cement.beyondMilli], [18420000, 18198960, -120, "WITHIN", 0]);
  assert.equal(steel.bill, "LVR-A/RA-18");
  // The sheet of RA-18 names it.
  const line = getChecklist(deps, ask("pavan.r", {}, billOf("LVR-A/RA-18").id)).lines.find((l) => l.key === "CONSUMPTION");
  assert.equal(line.word, "DONE");
});
test("an item without a norm is named, and nothing is guessed", () => {
  const d = checks();
  assert.deepEqual(d.now.map((m) => [m.material, m.word, m.missing.map((x) => x.code)]), [["Steel", "NOT_KNOWN", ["E&M"]], ["Cement", "NOT_KNOWN", ["E&M"]]]);
  fails(() => makeCheck(deps, ask("pavan.r", { projectId: lake, billId: billOf("LVR-A/RA-19").id })), 422, "An item has no norm for this material");
  assert.equal(getChecklist(deps, ask("pavan.r", {}, billOf("LVR-A/RA-19").id)).lines.find((l) => l.key === "CONSUMPTION").word, "NOT_CHECKED");
});
test("the check of RA-19 goes on from MCC-03 with the lines of the bill and the slips of Stores", () =>
  inside(() => {
    terms(lake, { consumptionNorms: norms(none) });
    const bill = billOf("LVR-A/RA-19"),
      line = () => getChecklist(deps, ask("pavan.r", {}, bill.id)).lines.find((l) => l.key === "CONSUMPTION"),
      [steel, cement] = checks().now,
      issued = (code) =>
        one(
          "SELECT coalesce(sum(out_milli-in_milli),0) n FROM inv_stock_moves m JOIN mdm_items i ON i.id=m.item_id WHERE i.project_id=? AND i.code=? AND m.doc_type IN ('INV_ISSUE','INV_RETURN') AND m.moved_on BETWEEN '2026-12-09' AND '2026-12-18' AND m.deleted_at IS NULL",
          lake,
          code,
        ).n;
    assert.ok(issued("CEM-00019") > 0);
    // 26.300 MT of reinforcement; 199.250 m³ with 0.380 t of cement in one.
    assert.deepEqual([steel.theoreticalMilli, steel.actualMilli], [6240000 + 26300, 6402240 + issued("ITM-00125")]);
    assert.deepEqual([cement.theoreticalMilli, cement.actualMilli], [18420000 + 75715, 18198960 + issued("CEM-00019")]);
    for (const m of [steel, cement]) {
      assert.equal(m.after.theoreticalMilli + m.items.reduce((n, i) => n + i.theoreticalMilli, 0), m.theoreticalMilli);
      assert.equal(m.after.actualMilli + m.months.reduce((n, x) => n + x.actualMilli, 0), m.actualMilli);
      assert.equal(m.items.reduce((n, i) => n + i.theoreticalMilli, 0), m.months.reduce((n, x) => n + x.theoreticalMilli, 0));
    }
    // Now it can be made, so the bill waits for it.
    assert.deepEqual([line().word, line().reason], ["MISSING", "Make the check of the material for this bill"]);
    const body = { projectId: lake, billId: bill.id, materials: [{ material: "Steel", actualMilli: 1 }] },
      told = [],
      off = on("bill.consumption.above", (p) => told.push([p.docNo, p.material]));
    assert.equal(makeCheck(deps, ask("pavan.r", body)).reference, "MCC-04");
    const saved = () => all("SELECT * FROM bill_consumption_checks WHERE bill_id=? AND deleted_at IS NULL ORDER BY material", bill.id);
    // A typed figure is not read.
    assert.deepEqual(saved().map((c) => [c.material, c.actual_milli, c.word]), [["Cement", cement.actualMilli, cement.word], ["Steel", steel.actualMilli, "ABOVE"]]);
    assert.deepEqual(told, [["MCC-04", "Steel"]]);
    assert.equal(line().word, "DONE");
    // Made again with the same figures: the same number, no new row and no second word to Stores.
    assert.equal(makeCheck(deps, ask("pavan.r", body)).reference, "MCC-04");
    assert.deepEqual([saved().length, told.length], [2, 1]);
    off();
    // The lines change after it: the check is asked for again.
    db.prepare("UPDATE bill_client_bill_items SET this_milli=this_milli+1000,cumulative_milli=cumulative_milli+1000 WHERE bill_id=? AND item_code='C-2.05'").run(bill.id);
    assert.match(line().reason, /Make the check of the material again/);
  }));
test("below the limit the bill waits for our explanation; above it nothing is deducted", () =>
  inside(() => {
    terms(lake, { consumptionNorms: norms(none) });
    const bill = billOf("LVR-A/RA-19"),
      net = bill.net_paise,
      line = () => getChecklist(deps, ask("pavan.r", {}, bill.id)).lines.find((l) => l.key === "CONSUMPTION");
    makeCheck(deps, ask("pavan.r", { projectId: lake, billId: bill.id }));
    const cement = one("SELECT * FROM bill_consumption_checks WHERE bill_id=? AND material='Cement'", bill.id);
    db.prepare("UPDATE bill_consumption_checks SET word='BELOW',beyond_milli=1000 WHERE id=?").run(cement.id);
    assert.equal(line().reason, "Explain the use below the limit for the client");
    fails(() => explainCheck(deps, ask("pavan.r", { explanation: "short" }, cement.id)), 422);
    fails(() => explainCheck(deps, ask("mounika.s", { explanation: "The mix was changed" }, cement.id)), 403);
    explainCheck(deps, ask("pavan.r", { explanation: "The mix design was changed to PPC" }, cement.id));
    assert.equal(line().word, "DONE");
    assert.equal(billOf("LVR-A/RA-19").net_paise, net);
    const within = one("SELECT id FROM bill_consumption_checks WHERE reference='MCC-03' AND material='Cement'").id;
    fails(() => explainCheck(deps, ask("pavan.r", { explanation: "Nothing to explain here" }, within)), 409, "This use is within the limit");
  }));
test("the excess of free material is offered to Subcontracts once", () =>
  inside(() => {
    const steel = () => checks().checks.find((c) => c.reference === "MCC-03" && c.material === "Steel"),
      [o] = steel().subcontractors;
    assert.deepEqual([o.workOrder, o.recon], ["WOP-0001", null]);
    const send = () => offerRecon(deps, ask("pavan.r", { workOrderId: o.workOrderId }, steel().id), key());
    fails(() => offerRecon(deps, ask("pavan.r", { workOrderId: "other" }, steel().id), key()), 422);
    send();
    const made = one("SELECT * FROM ctr_material_accounts WHERE work_order_id=? AND deleted_at IS NULL", o.workOrderId);
    assert.deepEqual([made.state, made.period_from, made.period_to, made.recovery_paise], ["DRAFT", "2026-12-01", "2026-12-08", 0]);
    assert.equal(steel().subcontractors[0].recon, made.reference);
    fails(send, 409, "This is in a reconciliation already");
    const cement = one("SELECT id FROM bill_consumption_checks WHERE reference='MCC-03' AND material='Cement'").id;
    fails(() => offerRecon(deps, ask("pavan.r", { workOrderId: o.workOrderId }, cement), key()), 409, "This use is not above the limit");
  }));
test("a contract without limits has no check, and its bill needs none", () => {
  const d = getConsumption(deps, ask("mounika.s", { projectId: bridge })).projects[0];
  assert.deepEqual([d.on, d.now, d.checks], [false, [], []]);
  fails(() => makeCheck(deps, ask("mounika.s", { projectId: bridge, billId: billOf("NH44-B/SPS-16").id })), 409, "This check is off for the contract");
});
test("the terms of the formula and of the material are checked", () => {
  const g = scope(lake, "harish.n"),
    rules = { ...g, ...contractRules(g) },
    take = (wanted) => changed(rules, {}, wanted),
    part = one("SELECT id,name FROM proj_payment_parts WHERE project_id=? ORDER BY ordinal", lake),
    steel = one("SELECT id FROM mdm_items WHERE project_id=? AND code='ITM-00125'", lake).id;
  assert.deepEqual(take({ priceParts: [{ partId: part.id }] }).priceParts, [{ partId: part.id, part: part.name }]);
  assert.deepEqual(take({ priceCycle: "MONTHLY", priceValue: "CLAIMED" }), { priceCycle: "MONTHLY", priceValue: "CLAIMED" });
  assert.equal(take({ consumptionItems: [{ material: "Steel", itemId: steel }] }).consumptionItems[0].code, "ITM-00125");
  for (const wrong of [
    { priceCycle: "WEEKLY" },
    { priceValue: "PLANNED" },
    { priceParts: [{ partId: "other" }] },
    { consumptionNorms: [{ code: "C-1", material: "Sand", milli: 1 }] },
    { consumptionNorms: [{ code: "C-1", material: "Steel", milli: -1 }] },
    { consumptionNorms: [{ code: "C-1", material: "Steel", milli: 1 }, { code: "C-1", material: "Steel", milli: 2 }] },
    { consumptionItems: [{ material: "Steel", itemId: "other" }] },
  ])
    fails(() => take(wrong), 422);
});
test("a value of some parts of the contract takes only their lines", () =>
  inside(() => {
    const part = one("SELECT id,name FROM proj_payment_parts WHERE project_id=? ORDER BY ordinal", lake);
    terms(lake, { priceParts: [{ partId: part.id, part: part.name }], priceValue: "CLAIMED" });
    const view = saveStatement(deps, ask("pavan.r", { projectId: lake, billId: billOf("LVR-A/ESC-04").id })),
      civil = one("SELECT sum(i.amount_paise) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE b.reference='LVR-A/RA-18' AND i.part_id=? AND i.deleted_at IS NULL", part.id).n;
    assert.equal(view.working.bills.find((b) => b.reference === "LVR-A/RA-18").valuePaise, civil);
  }));
test("every route answers from the server, and 403 to a person without the right", async () => {
  const qs = await as("pavan.r"),
    reader = await as("harish.n"),
    stranger = await as("raju.b"),
    other = await as("mounika.s"),
    get = ["bill/escalation-statements", "bill/consumption"],
    contractId = one("SELECT contract_id n FROM bill_bills WHERE reference='LVR-A/RA-18'").n,
    mcc = one("SELECT id FROM bill_consumption_checks WHERE reference='MCC-03' AND material='Steel'").id;
  for (const path of get) {
    assert.ok((await reader(path)).projects.length, path);
    await stranger(path, "GET", undefined, 403);
    await other(path + "?projectId=" + lake, "GET", undefined, 403);
  }
  assert.equal((await reader("bill/consumption?contractId=" + contractId + "&upto=2026-12-08")).projects[0].now[0].on, "2026-12-08");
  await reader("bill/consumption?contractId=" + contractId + "&upto=8-12-2026", "GET", undefined, 422);
  await other("bill/consumption?contractId=" + contractId, "GET", undefined, 403);
  for (const [path, body] of [
    ["bill/escalation-statements", { projectId: lake }],
    ["bill/price-indices", { projectId: lake }],
    ["bill/price-indices/x/check", { projectId: lake }],
    ["bill/consumption", { projectId: lake }],
    ["bill/consumption-checks/" + mcc + "/explain", {}],
    ["bill/consumption-checks/" + mcc + "/reconcile", {}],
  ])
    for (const who of [stranger, other]) await who(path, "POST", body, 403);
  // The same press again makes nothing twice.
  const again = key(),
    send = () => qs("bill/price-indices", "POST", { projectId: lake, name: "Steel, demo index", month: "2026-12", valueMilli: 148600, source: "Bulletin" }, 201, again);
  assert.deepEqual(await send(), await send());
  assert.equal(all("SELECT 1 FROM ctr_pv_indices WHERE project_id=? AND month='2026-12'", lake).length, 1);
});
test("seeding again adds nothing", () => assert.equal(seedBillPrice(db, { mode: "test", demo: true }), 0));
