import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedBillRows } from "../seeds/demo/bill.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { clearCarried } from "../src/server/modules/bill/carried.js";
import { billNeeds } from "../src/server/modules/bill/home.js";
import { contractRules, optionsOf } from "../src/server/modules/bill/options.js";
import { askOverride, saveBill, sendToClient, submitBill } from "../src/server/modules/bill/bills.js";
import { recordCertification, submitCertification } from "../src/server/modules/bill/certifications.js";
import { saveEntry, submitEntry } from "../src/server/modules/bill/measurements.js";
import { openBills, recordReceipt } from "../src/server/modules/bill/receipts.js";
import { billNumber, billScope, contractNumber, nextNumber } from "../src/server/modules/bill/service.js";
import { registerGate } from "../src/server/modules/bill/gates.js";
import { takenSoFar } from "../src/server/modules/bill/deductions.js";
import { priced, shareOf, upToLimit } from "../src/server/modules/bill/calc.js";
import { recoveryRule } from "../src/server/modules/bill/terms.js";
import { files } from "../src/server/modules/core/files/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { billOptions } from "../src/shared/billOptions.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
const today = "2026-12-18T05:10:00Z",
  lake = "LVR-A",
  bridge = "NH44-B";
const deps = withBill({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  scope = (project, who = "harish.n", right = "bill.home.view") =>
    billScope(deps, actor(who), project, right, "ff.bill.p2210"),
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL", reference),
  key = () => crypto.randomUUID(),
  ask = (who, body, id) => ({ actor: actor(who), body, params: { id } }),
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
  month = { periodFrom: "2026-12-01", periodTo: "2026-12-31" };
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => advance(Date.parse(today) - clock()));

test("the figures of both projects on 18 December 2026", () => {
  const rupees = (g) => {
    const f = billingFigures(g);
    return {
      sale: f.salePaise / 100,
      billed: f.billedPaise / 100,
      certified: f.certifiedPaise / 100,
      received: f.receivedPaise / 100,
      balance: f.balancePaise / 100,
      waiting: [f.waiting.count, f.waiting.amountPaise / 100],
      receivable: f.receivable.amountPaise / 100,
      overdue: [f.overdue.amountPaise / 100, f.overdue.days],
      thisMonth: f.receivedThisMonthPaise / 100,
      held: [f.held.count, f.held.amountPaise / 100],
      retention: f.retentionPaise / 100,
      security: f.securityPaise / 100,
      withheld: f.withheldPaise / 100,
      advance: f.advanceOutstandingPaise / 100,
      secured: f.securedOutstandingPaise / 100,
      guarantees: f.guarantees.map((x) => [x.number, x.word]),
    };
  };
  assert.deepEqual(rupees(scope(lake)), {
    sale: 1480000000,
    billed: 887636200,
    certified: 858400000,
    received: 701200000,
    balance: 592363800,
    waiting: [1, 29236200],
    receivable: 40860000,
    overdue: [0, 0],
    thisMonth: 2065745,
    held: [0, 0],
    retention: 42920000,
    security: 0,
    withheld: 0,
    advance: 22500000,
    secured: 3840000,
    guarantees: [],
  });
  assert.deepEqual(rupees(scope(bridge)), {
    sale: 860000000,
    billed: 325940000,
    certified: 292400000,
    received: 214000000,
    balance: 534060000,
    waiting: [1, 33540000],
    receivable: 16634000,
    overdue: [1240000, 21],
    thisMonth: 21140000,
    held: [2, 28380000],
    retention: 14620000,
    security: 7310000,
    withheld: 8600000,
    advance: 56800000,
    secured: 0,
    guarantees: [["Performance guarantee", "EXTENSION_NEEDED"]],
  });
});
test("the lines of a bill add up to the bill, and the ledger to what is certified", () => {
  // Every bill with lines: gross is the sum of its open lines, held the rest.
  assert.deepEqual(
    all(
      `SELECT b.reference FROM bill_bills b JOIN bill_client_bill_items i ON i.bill_id=b.id AND i.deleted_at IS NULL
       GROUP BY b.id HAVING b.gross_paise<>sum(CASE WHEN i.held=0 THEN i.amount_paise ELSE 0 END) OR (b.state='DRAFT' AND b.held_paise<>sum(CASE WHEN i.held=1 THEN i.amount_paise ELSE 0 END))`,
    ),
    [],
  );
  assert.deepEqual(
    all("SELECT b.project_id,b.amount_paise=sum(l.amount_paise) FROM bill_client_bills b JOIN bill_client_lines l ON l.bill_id=b.id AND l.deleted_at IS NULL WHERE b.deleted_at IS NULL GROUP BY b.id ORDER BY 1"),
    [[bridge, 1]],
  );
  // The bills before the ERP are in the opening already: they add nothing.
  assert.deepEqual(all("SELECT reference FROM bill_client_bills WHERE deleted_at IS NULL"), [["Opening billing"], ["Opening billing"]]);
  const net = (reference) => {
    const b = billOf(reference),
      lines = JSON.parse(b.deductions_json);
    return [b.net_paise, b.gross_paise + lines.reduce((n, l) => n + l.sign * l.amountPaise, 0)];
  };
  for (const [reference, paise] of [["LVR-A/RA-18", 2962290000], ["LVR-A/RA-17", 4086000000], ["NH44-B/SPS-15", 3119220000]]) {
    const [stored, worked] = net(reference);
    // RA-17 was certified at less than it was sent for; its net is of that.
    assert.deepEqual([stored, reference === "LVR-A/RA-17" ? worked - 4125000000 + 4053000000 : worked], [paise, paise], reference);
  }
  const recommended = one("SELECT * FROM bill_certifications WHERE stage='RECOMMENDED'");
  assert.deepEqual([recommended.certified_paise, recommended.net_paise], [2064000000, 1919520000]);
});
test("money is worked out without fractions and to the limit", () => {
  assert.deepEqual([priced(199250, 960000), priced(1, 3250), priced(333, 100)], [191280000, 3, 33]);
  assert.deepEqual([shareOf(858400000001, 500), shareOf(-3, 5000)], [42920000000, -1]);
  assert.deepEqual([upToLimit(10000, 500, 10000, 9800), upToLimit(10000, 500, 10000, 10000), upToLimit(10000, 500, null, 1)], [200, 0, 500]);
  assert.deepEqual(recoveryRule("10 % of each bill from 10 % to 80 % progress"), { perBillBp: 1000, fromBp: 1000, toBp: 8000 });
  assert.equal(recoveryRule("As agreed"), null);
});
test("every record has a number of its own series, and a bill the number of its contract", () => {
  const g = scope(lake),
    k = key(),
    number = (asked) => atomic(db, () => nextNumber(g, "BILL_CLI", asked));
  assert.deepEqual([number(k), number(k), number(key())], ["CLI-0010", "CLI-0010", "CLI-0011"]);
  assert.deepEqual(
    [billNumber(g, "RA"), billNumber(g, "ESC"), billNumber(scope(bridge), "SPS")],
    ["LVR-A/RA-20", "LVR-A/ESC-05", "NH44-B/SPS-17"],
  );
  // The letters of the prefix inside the code of a project count for nothing.
  s.save("bill_bills", { project_id: lake, contract_id: billOf("LVR-A/RA-18").contract_id, reference: "INFRA-1/RA-07", bill_kind_detail: "RA", period_from: "2026-12-01", period_to: "2026-12-31" });
  assert.equal(contractNumber(g, "bill_bills", "INFRA-1/RA"), "INFRA-1/RA-08");
  db.prepare("DELETE FROM bill_bills WHERE reference='INFRA-1/RA-07'").run();
});
// 35 of ERP-130, the seven blocks of the QS dashboard (ERP-131) and the GST on the secured
// advance (ERP-139).
test("43 options: the standard, the contract, a project and a client contract", async () => {
  const pm = await as("ramesh.p"),
    pd = await as("mahesh.r"),
    read = async (get, option) => (await get("bill/settings")).options.find((o) => o.key === "bill.opt." + option),
    values = (o) => [o.company.value, ...o.projects.map((p) => [p.projectId, p.value, p.from])];
  const first = await pd("bill/settings");
  assert.equal(billOptions.length, 43);
  assert.deepEqual([first.options.length, first.alwaysOn.length, first.changes.length, first.canChangeCompany], [43, 7, 0, true]);
  assert.deepEqual(values(await read(pd, "ncr_gate")), [true, [lake, true, "STANDARD"], [bridge, true, "STANDARD"]]);
  // What the contract says counts where nobody set a value.
  assert.deepEqual(values(await read(pd, "stage_part_claim")), [null, [lake, false, "TERMS"], [bridge, false, "TERMS"]]);
  assert.deepEqual(values(await read(pd, "secured_advance")), [null, [lake, true, "TERMS"], [bridge, false, "TERMS"]]);
  const contractId = first.projects.find((p) => p.code === lake).contractId,
    put = (get, body, status) => get("bill/settings", "PUT", { reason: "Agreed with the client", ...body }, status);
  // The Project Manager sees and changes only the own project.
  assert.deepEqual((await pm("bill/settings")).projects.map((p) => p.code), [lake]);
  await put(pm, { key: "bill.opt.certification_days", projectId: lake, value: 21 });
  await put(pm, { key: "bill.opt.certification_days", projectId: lake, contractId, value: 10 });
  await put(pm, { key: "bill.opt.certification_days", projectId: bridge, value: 10 }, 403);
  await put(pm, { key: "bill.opt.certification_days", value: 10 }, 403);
  await put(pd, { key: "bill.opt.certification_days", value: 30 });
  assert.deepEqual(values(await read(pd, "certification_days")), [30, [lake, 10, "CONTRACT"], [bridge, 30, "COMPANY"]]);
  const opt = (project) => optionsOf(scope(project), contractRules(scope(project)).terms)("certification_days");
  assert.deepEqual([opt(lake), opt(bridge)], [10, 30]);
  // Giving an own value up: the next one counts again.
  await put(pm, { key: "bill.opt.certification_days", projectId: lake, contractId, value: null });
  assert.equal(opt(lake), 21);
  await put(pm, { key: "bill.opt.certification_days", projectId: lake, contractId, value: null }, 422);
  await put(pm, { key: "bill.opt.certification_days", projectId: lake, value: null });
  await put(pd, { key: "bill.opt.certification_days", value: null });
  assert.equal(opt(lake), 15);
  for (const body of [
    { key: "bill.opt.certification_days", value: 0 },
    { key: "bill.opt.ncr_gate", value: "off" },
    { key: "bill.opt.none", value: true },
    { key: "bill.opt.ncr_gate", value: false, reason: "No" },
    { key: "bill.opt.ncr_gate", projectId: lake, contractId: "x", value: false },
    { key: "bill.opt.client_check_pct", projectId: lake, value: { JE: 10 } },
    { key: "bill.opt.invoice_on", projectId: lake, value: "constructor" },
  ])
    await put(pd, body, 422);
  const changes = (await pd("bill/settings")).changes;
  assert.equal(changes.length, 6);
  assert.deepEqual([changes[0].value, changes[0].before, changes[0].person], [null, 30, "Mahesh R"]);
  assert.equal((await pm("bill/settings")).changes.length, 6);
  assert.equal(one("SELECT count(*) n FROM core_audit WHERE entity='bill_options' AND created_by IN ('CLS:ramesh.p','CLS:mahesh.r') AND after_json NOT LIKE '%refused%'").n, 9);
});
test("a change without the right is refused and leaves a trace", async () => {
  const refused = () => all("SELECT record_id,created_by,json_extract(after_json,'$.projectId') FROM core_audit WHERE entity='bill_options' AND after_json LIKE '%refused%' AND created_by='CLS:pavan.r'"),
    qs = await as("pavan.r");
  await qs("bill/settings", "PUT", { key: "bill.opt.ncr_gate", projectId: lake, value: false, reason: "Faster bills" }, 403);
  await qs("bill/settings", "GET", undefined, 403);
  assert.deepEqual(refused(), [["bill.opt.ncr_gate", "CLS:pavan.r", lake]]);
  assert.equal(one("SELECT count(*) n FROM bill_options WHERE key='bill.opt.ncr_gate'").n, 0);
});
test("a measurement kept offline is saved once, and an older copy never overwrites", async () => {
  const line = one("SELECT l.id FROM proj_boq_lines l JOIN proj_records r ON r.id=l.record_id WHERE r.project_id=? AND r.state='APPROVED' AND r.kind='VERSION' AND l.unit='m³' ORDER BY l.rate_paise LIMIT 1", lake),
    qs = await as("pavan.r"),
    k = key(),
    body = {
      projectId: lake,
      boqLineId: line.id,
      place: "Tower B slab 13",
      measuredOn: "2026-12-17",
      template: "DIM",
      numberMilli: 2000,
      lengthMilli: 12350,
      breadthMilli: 4200,
      depthMilli: 150,
      quantityMilli: 1,
      ratePaise: 1,
      capturedAt: "2026-12-17T11:05:00Z",
      queuedAt: "2026-12-17T11:06:00Z",
    };
  const saved = await qs("bill/mb-entries", "POST", body, 201, k),
    again = await qs("bill/mb-entries", "POST", body, 201, k);
  assert.equal(again.id, saved.id);
  assert.equal(one("SELECT count(*) n FROM bill_mb_entries WHERE place='Tower B slab 13' AND template='DIM'").n, 1);
  // 2 × 12.350 × 4.200 × 0.150 = 15.561, never the quantity or the rate sent.
  assert.equal(saved.quantityMilli, 15561);
  assert.equal(one("SELECT rate_paise r FROM bill_mb_entries WHERE id=?", saved.id).r, one("SELECT rate_paise r FROM proj_boq_lines WHERE id=?", line.id).r);
  const update = (more, status) => qs("bill/mb-entries/" + saved.id, "PUT", { ...body, version: saved.version, ...more }, status);
  await update({ lengthMilli: 12400 });
  let both;
  try {
    saveEntry(deps, ask("pavan.r", { ...body, version: saved.version, lengthMilli: 12000 }, saved.id), key());
  } catch (e) {
    both = [e.status, e.message, e.iamDetails.server.lengthMilli, e.iamDetails.yours.lengthMilli, e.iamDetails.yours.quantityMilli];
  }
  assert.deepEqual(both, [409, "The entry changed on the server meanwhile", 12400, 12000, 15120]);
  const other = await as("mounika.s");
  await other("bill/mb-entries", "POST", body, 403);
  await other("bill/mb-entries/" + saved.id, "PUT", { ...body, version: 2 }, 403);
  // Whoever sends an entry on is its maker for the approval, so nobody sends the
  // draft of another person and then approves the own figures.
  fails(() => submitEntry(deps, { actor: { ...actor("pavan.r"), userId: "CLS:kiran.j" }, body: {}, params: { id: saved.id } }, key()), 403, "Only the maker can submit");
  // Sending it on is a decision: not from the queue of a phone.
  await qs("bill/mb-entries/" + saved.id + "/submit", "POST", { queuedAt: "2026-12-17T11:06:00Z" }, 409);
  await qs("bill/mb-entries/" + saved.id + "/submit", "POST", {});
  fails(() => act("harish.n", "BILL_MB", saved.id), 403);
  fails(() => act("kiran.j", "BILL_MB", saved.id, { action: "approve", queuedAt: "2026-12-17T11:06:00Z" }), 409, "Decisions are made online, as per the protocol");
  act("kiran.j", "BILL_MB", saved.id);
  act("harish.n", "BILL_MB", saved.id);
  const row = s.find("bill_mb_entries", saved.id);
  assert.equal(row.state, "APPROVED");
  fails(() => saveEntry(deps, ask("pavan.r", { ...body, version: row.version }, row.id), key()), 409, "Only a draft can change");
});
test("a bill takes approved measurements once, and never an amount from the request", () => {
  const draft = billOf("LVR-A/RA-19"),
    own = all("SELECT id FROM bill_mb_entries WHERE item_id IN (SELECT id FROM bill_client_bill_items WHERE bill_id=? AND deleted_at IS NULL)", draft.id).flat(),
    slab = one("SELECT * FROM bill_mb_entries WHERE template='DIM' AND state='APPROVED'"),
    save = (body, version = billOf("LVR-A/RA-19").version) => saveBill(deps, ask("pavan.r", { ...month, version, ...body }, draft.id));
  fails(() => saveBill(deps, ask("pavan.r", { projectId: lake, ...month, mbEntryIds: [slab.id] })), 409, "Finish the draft of this contract first");
  fails(() => save({ mbEntryIds: own }, 1), 409, "Record changed");
  const bill = save({
    mbEntryIds: [...own, slab.id],
    deductions: [{ kind: "RETENTION", amountPaise: 0 }],
    grossPaise: 1,
    netPaise: 1,
  });
  const gross = 745015000 + priced(slab.quantity_milli, slab.rate_paise);
  assert.equal(bill.grossPaise, gross);
  const line = (kind) => bill.deductions.find((l) => l.kind === kind);
  assert.deepEqual(
    [line("RETENTION").amountPaise, line("TDS").amountPaise, line("ADVANCE").amountPaise],
    [shareOf(gross, 500), shareOf(gross, 200), shareOf(gross, 1000)],
  );
  assert.equal(bill.netPaise, gross + bill.deductions.reduce((n, l) => n + l.sign * l.amountPaise, 0));
  // Not twice, not before its approval, not of another project.
  fails(() => save({ mbEntryIds: [...own, slab.id, slab.id] }), 409, "This measurement is in a bill already");
  assert.equal(billOf("LVR-A/RA-19").gross_paise, gross);
  fails(() => save({ mbEntryIds: [] }), 422, "Choose measurements or stages");
  fails(() => saveBill(deps, ask("mounika.s", { ...month, version: 1 }, draft.id)), 403);
  fails(() => saveBill(deps, ask("harish.n", { ...month, version: 1 }, draft.id)), 403);
});
test("a draft leaves only with its checklist, and a register that is not there is not called done", () => {
  const draft = billOf("LVR-A/RA-19"),
    submit = (body = {}) => submitBill(deps, ask("pavan.r", body, draft.id), key());
  fails(() => submit({ queuedAt: "2026-12-17T11:06:00Z" }), 409, "Decisions are made online, as per the protocol");
  assert.throws(submit, (e) => {
    assert.deepEqual([e.status, e.iamDetails.missing.map((l) => [l.key, l.reason])], [422, [["REGISTERS", "Attach the registers of the period"]]]);
    return true;
  });
  assert.equal(billOf("LVR-A/RA-19").state, "DRAFT");
});
test("a held stage is released by the Project Director, and the bill then runs to the payment", async () => {
  const draft = () => billOf("NH44-B/SPS-16"),
    item = (code) => one("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND item_code=? AND deleted_at IS NULL", draft().id, code),
    reason = "Closure report of pile P8-3 accepted by the Engineer",
    release = (who, code, body = { reason }) => askOverride(deps, ask(who, body, item(code).id), key());
  // The record of the stage in the measurement book has photos, and they are its proof
  // (ERP-133). This test wants a stage without one.
  s.save("bill_mb_entries", { photo_ids_json: "[]" }, one("SELECT * FROM bill_mb_entries WHERE item_code='01-P-P8'"));
  fails(() => submitBill(deps, ask("mounika.s", {}, draft().id), key()), 422, "The bill checklist is not complete");
  fails(() => release("mounika.s", "01-P-P8"), 403);
  fails(() => release("harish.n", "01-P-P8", { reason: "Please" }), 422, "Give a reason of at least 20 characters");
  let asked = release("harish.n", "01-P-P8");
  fails(() => release("harish.n", "01-P-P8"), 409, "The release waits for approval already");
  assert.throws(() => act("venkat.s", "BILL_OVERRIDE", asked.id), { status: 403 });
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  // The release was for the NCR. The stage has no proof yet, so it stays out.
  assert.deepEqual([item("01-P-P8").held, item("01-P-P8").held_source_type], [1, "PROOF_MISSING"]);
  asked = release("harish.n", "01-P-P8");
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  assert.deepEqual([item("01-P-P8").held, draft().gross_paise, draft().held_paise], [0, 1548000000, 1290000000]);
  // The pier of SPS-15 is with the client: it cannot stand in two bills.
  const pier = release("harish.n", "02-P-P6");
  fails(() => act("mahesh.r", "BILL_OVERRIDE", pier.id), 409, "This stage is in another bill");
  act("mahesh.r", "BILL_OVERRIDE", pier.id, { action: "return", comment: "The cores are awaited" });
  assert.equal(item("02-P-P6").held, 1);

  submitBill(deps, ask("mounika.s", {}, draft().id), key());
  const { id } = draft();
  // Its maker takes it back before anyone decided, and sends it again.
  const { instanceId } = workflow(deps).protocol(actor("mounika.s"), { docType: "CLIENT_BILL", docId: id });
  workflow(deps).transition(actor("mounika.s"), instanceId, "withdraw", {}, key());
  assert.equal(draft().state, "DRAFT");
  submitBill(deps, ask("mounika.s", {}, id), key());
  assert.equal(draft().state, "IN_APPROVAL");
  assert.throws(() => act("mounika.s", "CLIENT_BILL", id), { status: 403 });
  act("harish.n", "CLIENT_BILL", id);
  act("venkat.s", "CLIENT_BILL", id);
  // A bill with a release goes to the Project Director too.
  assert.equal(draft().state, "IN_APPROVAL");
  const send = (who, body = { on: "2026-12-18" }) => sendToClient(deps, ask(who, body, id));
  fails(() => send("venkat.s"), 409, "Only an approved bill goes to the client");
  act("mahesh.r", "CLIENT_BILL", id);
  fails(() => send("mounika.s"), 403);
  send("venkat.s");
  assert.deepEqual([draft().state, draft().certification_due_on], ["SUBMITTED", "2027-01-02"]);
  assert.throws(() => saveBill(deps, ask("mounika.s", { ...month, version: draft().version }, id)), { status: 409 });

  // The client certifies on paper. Without the paper nothing is entered.
  const ledger = () => one("SELECT count(*) n,coalesce(sum(amount_paise),0) paise FROM bill_client_bills WHERE project_id=? AND deleted_at IS NULL", bridge),
    before = ledger(),
    certify = (body) => recordCertification(deps, ask("mounika.s", { billId: id, stage: "CERTIFIED", on: "2026-12-18", byName: "PIU Kurnool", ...body }), key());
  fails(() => certify({}), 422, "Attach the client's document");
  fails(() => certify({ fileId: paper(lake, "pavan.r") }), 422, "Attach the client's document");
  const fileId = paper(bridge, "mounika.s"),
    pile = item("01-P-P8");
  fails(() => certify({ fileId, items: [{ itemId: pile.id, certifiedBp: 10001 }] }), 422, "The client cannot certify more than we claimed");
  fails(() => certify({ fileId, items: [{ itemId: pile.id, certifiedBp: 5000 }] }), 422, "Give the reason of each difference");
  // Entered wrongly, sent on and returned: it is entered again from the paper.
  const part = (certifiedBp) => ({ fileId: paper(bridge, "mounika.s"), items: [{ itemId: pile.id, certifiedBp, reason: "PART_CLAIM", note: "Half of the piles are tested" }] }),
    first = certify(part(4000));
  submitCertification(deps, ask("mounika.s", {}, first.id), key());
  fails(() => certify(part(5000)), 409, "The client is past this step");
  act("harish.n", "BILL_CERTIFICATION", first.id, { action: "return", comment: "The paper says 50 %" });
  const done = certify(part(5000));
  assert.equal(s.find("bill_certifications", first.id).state, "WITHDRAWN");
  fails(() => submitCertification(deps, ask("mounika.s", {}, first.id), key()), 409);
  assert.deepEqual([done.certifiedPaise, done.differences.length], [774000000, 1]);
  assert.equal(ledger().paise, before.paise);
  submitCertification(deps, ask("mounika.s", {}, done.id), key());
  // A big difference needs the note of the Billing Manager (ERP-138).
  fails(() => act("harish.n", "BILL_CERTIFICATION", done.id), 422);
  act("harish.n", "BILL_CERTIFICATION", done.id, { action: "approve", comment: "As the paper says" });
  const advances = () => one("SELECT sum(recovered_paise) n FROM bill_advances WHERE project_id=? AND deleted_at IS NULL", bridge).n,
    recovered = advances(),
    queued = () => all("SELECT event_name,amount_paise FROM core_posting_queue WHERE doc_id=?", id);
  act("venkat.s", "BILL_CERTIFICATION", done.id);
  const bill = draft();
  assert.deepEqual([ledger().n, ledger().paise - before.paise, bill.state, bill.payment_due_on], [before.n + 1, 774000000, "CERTIFIED", "2027-01-17"]);
  assert.equal(advances() - recovered, done.deductions.filter((l) => l.kind === "ADVANCE").reduce((n, l) => n + l.amountPaise, 0));
  // The note of the submission (ERP-134), and the certified money once.
  assert.deepEqual(queued(), [["bill.post.wip_memo", 1548000000], ["bill.post.client_bill_certified", 774000000]]);
  // The half that the client did not certify can be claimed again.
  assert.equal(one("SELECT claimed_bp n FROM bill_client_lines WHERE bill_id=? AND deleted_at IS NULL", bill.ledger_bill_id).n, 5000);
  const figures = billingFigures(scope(bridge));
  assert.equal(figures.certifiedPaise, 29240000000 + 774000000);
  assert.equal(figures.retentionPaise, 1462000000 + shareOf(774000000, 500));
});
test("money received: by Accounts, against the bills, and paid only when all of it is approved", () => {
  const open = () => openBills(scope(bridge)).map((b) => [b.reference, b.openPaise]),
    [, second, third] = open(),
    before = one("SELECT coalesce(sum(amount_paise),0) n FROM fin_receipts WHERE project_id=? AND deleted_at IS NULL", bridge).n,
    receive = (amountPaise, bankRef, body = {}, who = "naveen.k") =>
      recordReceipt(deps, ask(who, { projectId: bridge, receivedOn: "2026-12-18", amountPaise, bankRef, ...body }), key());
  assert.deepEqual(open()[0], ["NH44-B/SPS-13", 124000000]);
  assert.equal(third[0], "NH44-B/SPS-16");
  fails(() => receive(100, "UTR-1", {}, "mounika.s"), 403);
  fails(() => receive(100, ""), 422, "Enter the bank reference (UTR)");
  fails(() => receive(100, "DEMO-UTR-1302"), 409, "This bank reference is recorded already");
  fails(() => receive(1e13, "UTR-1"), 422, "This is more than the open bills");
  fails(() => receive(100, "UTR-1", { adviceDeductions: [{ kind: "Water", amountPaise: 10 }] }), 422, "Attach the payment advice");
  fails(() => receive(100, "UTR-1", { queuedAt: "x" }), 409);
  const [{ id: oldest }] = openBills(scope(bridge)),
    part = { billId: oldest, amountPaise: 100000000 };
  fails(() => receive(200000000, "UTR-1", { allocations: [part, part] }), 422, "Check the amount for each bill");
  // SPS-13 is short by 12,40,000: two receipts, and the second is approved first.
  const a = receive(100000000, "UTR-1"),
    b = receive(24000000 + 1000, "UTR-2");
  assert.deepEqual(b.allocations.map((x) => x.amountPaise), [24000000, 1000]);
  const state = () => billOf("NH44-B/SPS-13").client_state;
  act("lakshmi.v", "BILL_RECEIPT", b.id);
  assert.equal(state(), "CERTIFIED");
  act("lakshmi.v", "BILL_RECEIPT", a.id);
  assert.equal(state(), "PAID");
  assert.deepEqual(open()[0], [second[0], second[1] - 1000]);
  assert.equal(one("SELECT sum(amount_paise) n FROM fin_receipts WHERE project_id=? AND deleted_at IS NULL", bridge).n, before + 124001000);
  // A receipt that comes back frees its bills and its bank reference.
  const c = receive(1000, "UTR-3");
  act("lakshmi.v", "BILL_RECEIPT", c.id, { action: "return", comment: "Wrong project" });
  assert.deepEqual(open()[0], [second[0], second[1] - 1000]);
  receive(1000, "UTR-3");
});
test("a stage certified at less is read again when the next draft leaves", () => {
  const stage = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code='01-P-P8'", bridge);
  s.save("proj_payment_stages", { proof_file_id: paper(bridge, "mounika.s") }, stage);
  const body = { projectId: bridge, ...month, stages: [{ stageId: stage.id }] },
    // Quality holds this stage by itself now (NCR-0022, ERP-133). Here the test answers for it.
    off = registerGate("NCR", (g, line) => (line.code === "01-P-P8" ? { id: "n1", no: "NCR-0099", reason: "Open" } : null)),
    held = saveBill(deps, ask("mounika.s", body));
  assert.deepEqual([held.lines[0].held, held.grossPaise, held.heldPaise], [{ source: "NCR", no: "NCR-0099", reason: "Open" }, 0, 774000000]);
  off();
  const free = registerGate("NCR", () => null);
  fails(() => saveBill(deps, ask("mounika.s", { ...body, stages: [...body.stages, ...body.stages], version: held.version }, held.id)), 409, "This stage is in a bill already");
  // What the client cut waits until a paper says that the reason is gone (ERP-138).
  const waiting = saveBill(deps, ask("mounika.s", { ...body, version: held.version }, held.id));
  assert.deepEqual([waiting.grossPaise, waiting.lines[0].held.source], [0, "CLIENT_DEFERRED"]);
  clearCarried(deps, ask("mounika.s", { on: "2026-12-18", note: "All piles are tested", fileId: paper(bridge, "mounika.s") }, one("SELECT id FROM bill_carried_lines WHERE stage_id=?", stage.id).id), key());
  const draft = saveBill(deps, ask("mounika.s", { ...body, version: waiting.version }, held.id));
  assert.equal(one("SELECT count(*) n FROM bill_gate_log WHERE bill_id=? AND state='OPEN'", held.id).n, 0);
  assert.deepEqual(draft.lines.map((l) => [l.previousBp, l.claimedBp, l.amountPaise]), [[5000, 5000, 774000000]]);
  const ledger = one("SELECT * FROM bill_client_lines WHERE stage_id=? AND deleted_at IS NULL", stage.id);
  s.save("bill_client_lines", { claimed_bp: 4000 }, ledger);
  // 77,40,000 is below the smallest bill of this contract, until the option says no.
  assert.throws(
    () => submitBill(deps, ask("mounika.s", {}, draft.id), key()),
    (e) => e.iamDetails.missing.map((l) => l.key).join() === "MIN_INTERIM_BILL",
  );
  s.save("bill_options", { key: "bill.opt.min_interim_bill", project_id: bridge, value: "false", reason: "Test" });
  const sent = submitBill(deps, ask("mounika.s", {}, draft.id), key());
  assert.deepEqual(sent.lines.map((l) => [l.previousBp, l.previousPaise, l.amountPaise, l.cumulativePaise]), [[4000, 619200000, 774000000, 1393200000]]);
  s.save("bill_client_lines", { claimed_bp: 5000 }, s.find("bill_client_lines", ledger.id));
  free();
});
test("My work names what waits for the surveyor, the manager and Accounts", () => {
  const titles = (who, project) => billNeeds(deps, actor(who), project).map((n) => n.title);
  assert.ok(titles("pavan.r", lake).includes("LVR-A/RA-18 · Certification to record"));
  assert.ok(titles("pavan.r", lake).includes("LVR-A/RA-19 · Bill to prepare"));
  // Accounts sees a payment a week ahead, everyone who follows it when it is late.
  assert.deepEqual(titles("naveen.k", bridge), ["NH44-B/SPS-14 · Payment due", "NH44-B/SPS-16 · Tax invoice to send for approval"]);
  assert.deepEqual(titles("swathi.k", lake), []);
  for (const n of billNeeds(deps, actor("harish.n"), lake)) assert.match(n.link, /^\/(bill|proj)\//);
});
test("the menu has the pages in order, and opens only those that are there", async () => {
  const { groups } = await (await as("ramesh.p"))("ui/navigation"),
    paths = (title) => groups.find((x) => x.title === title)?.pages.map((p) => p.path);
  // ERP-131 opens the dashboard and the desk of the QS, ERP-132 the billing terms and
  // ERP-133 the measurement book, ERP-134 the bills, ERP-135 the deductions, ERP-136 price
  // variation, ERP-137 the deviations and instructions, ERP-138 the tracker and the money
  // received, ERP-139 the tax invoices, ERP-140 the guarantees, ERP-146 the billing types, ERP-147 the client's BOQ, ERP-148 the stages.
  assert.deepEqual(paths("Client billing"), ["/bill/home", "/bill/qs", "/bill/terms", "/bill/types", "/bill/mb-entries", "/bill/boq", "/bill/stages/master", "/bill/client-bills", "/bill/deductions", "/bill/price-variation", "/bill/deviations", "/bill/instructions", "/bill/tracker", "/bill/receipts", "/bill/tax-invoices", "/bill/guarantees", "/bill/settings"]);
  assert.deepEqual(paths("More billing pages")?.sort(), ["/bill/advances", "/bill/retention"]);
  assert.deepEqual(
    all("SELECT label FROM ui_navigation_entries WHERE group_name='Client billing' AND menu=1 ORDER BY position").flat(),
    [
      "Client billing dashboard",
      "QS dashboard",
      "Billing portal",
      "Contract billing terms",
      "Billing type",
      "Client measurement book",
      "BOQ billing",
      "Stage master",
      "Bills (RA and stage)",
      "Deductions and advances",
      "Price variation",
      "Deviations and extra items",
      "Client instructions",
      "Certification and payments",
      "Money received",
      "Tax invoices",
      "Guarantees and retention",
      "Back-to-back",
      "Final bill",
      "Billing approvals",
      "Billing reports",
      "Billing settings",
    ],
  );
  assert.deepEqual(SIGN_OFF_CHAINS.client_billing, ["QS", "BILLMGR", "PM"]);
});
test("seeding again adds nothing", () => {
  assert.equal(seedBillRows(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedBillRows(db, { mode: "production", demo: true }), /disabled/);
});
test("what a bill leaves out can be claimed again, and an older bill never reads a later one", () => {
  const offs = [
      registerGate("REGISTERS", () => null),
      // Opened after the draft was made.
      registerGate("NCR", (g, line) => (line.code === held.item_code ? { id: "n2", no: "NCR-0100", reason: "Open" } : null)),
    ],
    [held, deferred] = db.prepare("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND deleted_at IS NULL ORDER BY amount_paise").all(billOf("LVR-A/RA-19").id),
    { id } = billOf("LVR-A/RA-19"),
    older = billOf("LVR-A/RA-18"),
    entries = (item) => all("SELECT id FROM bill_mb_entries WHERE item_id=? AND deleted_at IS NULL", item.id).flat(),
    [out, unpaid] = [entries(held), entries(deferred)],
    before = takenSoFar(scope(lake), older.id);
  assert.ok(out.length && unpaid.length);
  const sent = submitBill(deps, ask("pavan.r", {}, id), key());
  assert.deepEqual(sent.lines.filter((l) => l.held).map((l) => [l.code, l.held.no]), [[held.item_code, "NCR-0100"]]);
  assert.equal(sent.heldPaise, held.amount_paise);
  // The later bill is on its way: the older one, still with the client, does not
  // take back the secured advance of it.
  assert.deepEqual(takenSoFar(scope(lake), older.id), before);
  act("harish.n", "CLIENT_BILL", id);
  act("ramesh.p", "CLIENT_BILL", id);
  assert.deepEqual(entries(held), out);
  sendToClient(deps, ask("ramesh.p", { on: "2026-12-18" }, id));
  assert.deepEqual(entries(held), []);
  offs.forEach((off) => off());
  const next = saveBill(deps, ask("pavan.r", { projectId: lake, ...month, mbEntryIds: out }));
  assert.deepEqual([next.reference, next.lines[0].code, next.lines[0].amountPaise], ["LVR-A/RA-20", held.item_code, held.amount_paise]);
  fails(() => saveBill(deps, ask("pavan.r", { ...month, version: next.version, mbEntryIds: [...out, ...unpaid] }, next.id)), 409, "This measurement is in a bill already");
  // The client takes nothing of one line now: it can be claimed again later.
  const done = recordCertification(deps, ask("pavan.r", { billId: id, stage: "CERTIFIED", on: "2026-12-18", byName: "Arvind S", fileId: paper(lake, "pavan.r"), items: [{ itemId: deferred.id, certifiedMilli: 0, reason: "DEFERRED", note: "Paid in January" }] }), key());
  submitCertification(deps, ask("pavan.r", {}, done.id), key());
  act("harish.n", "BILL_CERTIFICATION", done.id, { action: "approve", comment: "As the paper says" });
  act("ramesh.p", "BILL_CERTIFICATION", done.id);
  assert.deepEqual(entries(deferred), []);
  const again = saveBill(deps, ask("pavan.r", { ...month, version: next.version, mbEntryIds: [...out, ...unpaid] }, next.id));
  assert.deepEqual(again.lines.map((l) => [l.code, l.previousPaise - (l.code === deferred.item_code ? deferred.previous_paise : held.previous_paise)]), [[held.item_code, 0], [deferred.item_code, 0]]);
});
