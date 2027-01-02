// ERP-137: what the client asks for, extra items from their rate analysis to the client's
// decision, and the quantities past the deviation limit. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { saveBill } from "../src/server/modules/bill/bills.js";
import { priced, shareOf } from "../src/server/modules/bill/calc.js";
import { answerStatement, itemsAgainstLimit, listStatements, saveForecast, saveStatement, sendStatement, submitStatement } from "../src/server/modules/bill/deviations.js";
import { answerExtra, linkWork, listExtras, saveExtraItem, sendExtra, submitExtra } from "../src/server/modules/bill/extraItems.js";
import { decideInstruction, listInstructions, recordInstruction } from "../src/server/modules/bill/instructions.js";
import { saveEntry, submitEntry } from "../src/server/modules/bill/measurements.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { billNeeds } from "../src/server/modules/bill/home.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withProjects } from "../src/server/modules/proj/provision.js";
import { on } from "../src/server/platform/events/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { seedBillLimits, seedExtraWork } from "../seeds/demo/billDeviations.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  december = { periodFrom: "2026-12-01", periodTo: "2026-12-31" },
  deps = withBill(withProjects({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: id ? { id } : {}, query: body }),
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who) =>
    files(deps).generatedPdf(
      actor(who),
      { projectId: project, name: "client.pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      key(),
    ).id,
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  extra = (reference) => one("SELECT * FROM bill_extra_items WHERE reference=? AND deleted_at IS NULL", reference),
  shown = (who, project, id) => listExtras(deps, ask(who, { projectId: project, id })).rows[0],
  items = (who, project) => listStatements(deps, ask(who, { projectId: project })).projects[0],
  preview = (body = {}) => previewBill(deps, ask("pavan.r", { projectId: lake, ...december, ...body })),
  mine = (list, code) => list.filter((l) => l.code === code),
  told = (body = {}) => ({
    projectId: lake,
    channel: "LETTER",
    givenOn: "2026-12-15",
    givenBy: "Arvind S",
    description: "Provide a second coat on the terrace",
    ...body,
  }),
  // An item of the BOQ in force by its code.
  boqLine = (code) =>
    one(
      "SELECT b.* FROM proj_boq_lines b JOIN proj_wbs w ON w.id=b.wbs_id JOIN proj_records r ON r.id=b.record_id WHERE b.project_id=? AND w.code=? AND r.kind='VERSION' AND r.state='APPROVED' ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1",
      lake,
      code,
    ),
  // An approved entry of the book. Its own way is tested with the book (ERP-133).
  entry = (fields) =>
    s.save("bill_mb_entries", {
      project_id: lake,
      contract_id: one("SELECT id FROM proj_contracts WHERE project_id=?", lake).id,
      reference: "T-" + key().slice(0, 8),
      description: "Test",
      measured_on: "2026-12-10",
      template: "QTY",
      state: "APPROVED",
      ...fields,
    }),
  drop = (ids) => {
    for (const id of ids) s.save("bill_mb_entries", { deleted_at: "2026-12-18", item_id: null, beyond_item_id: null, beyond_milli: null }, s.find("bill_mb_entries", id));
  };
const decided = [];
on("bill.extra_item.decided", (payload) => decided.push(payload));
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));
test("the demo: CLI-0009, EI-04, COS-02, DS-03, and it is made once", () => {
  const [note] = listInstructions(deps, ask("pavan.r", { projectId: lake })).rows;
  assert.deepEqual([note.reference, note.channel, note.documentRef, note.leadsTo, note.item.reference], ["CLI-0009", "SITE_ORDER_BOOK", "Page 46", "EXTRA", "EI-04"]);
  const ei = shown("harish.n", lake, extra("EI-04").id);
  assert.deepEqual([ei.state, ei.withName, ei.quantityMilli, ei.ratePaise, ei.amountPaise, ei.sentOn], ["WITH_CLIENT", "Spectrum Consultants", 1600000, 24000, 38400000, "2026-12-05"]);
  assert.equal(ei.analysis.reference, "RA-EI-04");
  const cos = shown("mahesh.r", bridge, extra("COS-02").id);
  assert.deepEqual([cos.kind, cos.amountPaise, cos.sentOn, cos.state], ["CHANGE_OF_SCOPE", 624000000, "2026-11-28", "WITH_CLIENT"]);
  const p = items("pavan.r", lake),
    row = (code) => p.items.find((i) => i.code === code);
  assert.deepEqual([row("E-2.01").deviationBp, row("E-2.01").limitBp, row("E-2.01").word, row("E-2.01").executedMilli], [3000, 2500, "BEYOND", 24400000]);
  assert.deepEqual([row("E-1.03").usedBp, row("E-1.03").word, row("E-1.03").alerts.map((a) => a.levelBp)], [8400, "NEAR", [8000]]);
  assert.deepEqual([row("C-3.03").executedMilli, row("C-3.03").totalMilli, row("C-3.03").word], [5612400, 9780000, "WITHIN"]);
  assert.deepEqual(p.items.slice(0, 2).map((i) => i.code), ["E-2.01", "E-1.03"]);
  assert.deepEqual(p.statements.map((d) => [d.reference, d.code, d.state, d.sentOn]), [["DS-03", "E-2.01", "WITH_CLIENT", "2026-12-10"]]);
  const config = { demo: true, mode: "test" };
  assert.deepEqual([seedBillLimits(db, config), seedExtraWork(db, config)], [0, extra("EI-04").work_order_item_id ? 0 : seedExtraWork(db, config)]);
  // It is named as held in the next bill, and its record says by whom.
  const left = preview().left.find((l) => l.code === "EI-04");
  assert.deepEqual([left.reason, left.amountPaise], ["Held: extra item not approved", 38400000]);
});
test("an instruction needs its document, also from the phone of the site", async () => {
  const words = "Ask the client for it in writing; the site order book entry counts",
    record = (who, body) => recordInstruction(deps, ask(who, told(body)), key());
  fails(() => record("pavan.r", { channel: "PHONE", fileId: paper(lake, "pavan.r") }), 422, words);
  fails(() => record("pavan.r", {}), 422, words);
  fails(() => record("pavan.r", { fileId: paper(bridge, "mounika.s") }), 422, words);
  fails(() => record("pavan.r", { fileId: paper(lake, "pavan.r"), givenOn: "2026-12-19" }), 422);
  fails(() => record("pavan.r", { fileId: paper(lake, "pavan.r"), leadsTo: "ANYTHING" }), 422, "Choose what it leads to");
  fails(() => record("pavan.r", { channel: "DRAWING", fileId: paper(lake, "pavan.r") }), 422, "Name the drawing and its revision");
  fails(() => record("mounika.s", { fileId: paper(lake, "pavan.r") }), 403);
  // The site engineer sends the photo of the page; without signal it came later.
  const { id, reference } = record("kiran.j", { channel: "SITE_ORDER_BOOK", photoIds: [paper(lake, "kiran.j")], offline: true });
  assert.match(reference, /^CLI-\d{4}$/);
  const seen = listInstructions(deps, ask("kiran.j", { projectId: lake, id })).rows[0];
  assert.deepEqual([seen.word, seen.leadsTo, seen.recordedBy, !!seen.file], ["TO_DECIDE", null, actor("kiran.j").name, true]);
  // The surveyor says what it leads to; the site does not.
  fails(() => decideInstruction(deps, ask("kiran.j", { leadsTo: "NO_COST", version: 1 }, id)), 403);
  fails(() => decideInstruction(deps, ask("pavan.r", { leadsTo: "NO_COST", version: 9 }, id)), 409);
  assert.equal(decideInstruction(deps, ask("pavan.r", { leadsTo: "NO_COST", version: 1 }, id)).word, "DONE");
  assert.equal(one("SELECT count(*) n FROM core_audit WHERE entity='bill_client_instructions' AND record_id=?", id).n >= 2, true);
});
// An analysis of this project that was released, as Step 9 leaves it.
const analysis = (fields = {}) => {
  const like = one("SELECT * FROM est_documents WHERE source_code='RA-EI-04'"),
    { id: _i, version: _v, created_at: _a, created_by: _b, updated_at: _c, updated_by: _d, company_id: _e, ...same } = like;
  return s.save("est_documents", { ...same, doc_no: "T-" + key().slice(0, 8), source_code: "RA-T-" + key().slice(0, 4), unit_paise: 50000, settings: JSON.stringify({ basis: "1 m²" }), ...fields });
};
const newItem = (body = {}) => {
  const { id } = recordInstruction(deps, ask("pavan.r", told({ fileId: paper(lake, "pavan.r"), leadsTo: "EXTRA" })), key());
  return {
    projectId: lake,
    kind: "EXTRA",
    instructionId: id,
    description: "Second coat on the terrace",
    unit: "m²",
    quantityMilli: 100000,
    partId: one("SELECT id FROM proj_payment_parts WHERE project_id=? AND name='Civil and structure' AND deleted_at IS NULL", lake).id,
    ...body,
  };
};
test("the rate of an extra item comes from its released analysis, and nothing else", () => {
  const save = (body, who = "pavan.r") => saveExtraItem(deps, ask(who, body));
  fails(() => save({ ...newItem(), instructionId: undefined, analysisId: analysis() }), 422, "Record the client's instruction first");
  fails(() => save({ ...newItem(), ratePaise: 1 }), 422, "Choose the rate analysis of this item");
  fails(() => save({ ...newItem(), analysisId: analysis({ state: "DRAFT" }) }), 422, "The rate analysis is not released yet");
  fails(() => save({ ...newItem(), analysisId: analysis({ project_id: bridge }) }), 422, "Choose the rate analysis of this item");
  fails(() => save({ ...newItem(), unit: "m", analysisId: analysis() }), 422, "The rate analysis is for another unit");
  fails(() => save({ ...newItem(), analysisId: analysis() }, "harish.n"), 403);
  const made = save({ ...newItem(), analysisId: analysis(), ratePaise: 999999, amountPaise: 1 }),
    row = s.find("bill_extra_items", made.id);
  assert.deepEqual([made.reference, row.rate_paise, row.amount_paise, row.state], ["EI-05", 50000, 5000000, "DRAFT"]);
  // A substituted item names the item whose place it takes.
  const note = recordInstruction(deps, ask("pavan.r", told({ fileId: paper(lake, "pavan.r"), leadsTo: "SUBSTITUTED" })), key()).id,
    item = boqLine("LVR-A.04.002").id;
  fails(() => save({ ...newItem(), instructionId: note, analysisId: analysis() }), 422, "The instruction leads to something else");
  const other = save({ ...newItem(), instructionId: note, kind: "SUBSTITUTED", analysisId: analysis(), replacesLineId: item });
  const { replaces } = shown("pavan.r", lake, other.id);
  assert.deepEqual([replaces.code, replaces.unit, replaces.ratePaise], ["LVR-A.04.002", "MT", 7248000]);
});
// From the draft to the client: our own approval, then the day.
function toClient(id, who = { maker: "pavan.r", pm: "ramesh.p" }) {
  submitExtra(deps, ask(who.maker, {}, id), key());
  act("harish.n", "BILL_EXTRA_ITEM", id);
  act(who.pm, "BILL_EXTRA_ITEM", id);
  sendExtra(deps, ask(who.pm, { on: "2026-12-18", sentRef: "IN-77" }, id));
}
const measured = (id, quantityMilli) => {
  const made = saveEntry(deps, ask("pavan.r", { projectId: lake, extraItemId: id, quantityMilli, place: "Terrace", measuredOn: "2026-12-17", ratePaise: 1 }), key());
  s.save("bill_mb_entries", { state: "APPROVED" }, s.find("bill_mb_entries", made.id));
  return made.id;
};
const answer = (id, body, project = lake) =>
  answerExtra(deps, ask(project === lake ? "pavan.r" : "mounika.s", { on: "2026-12-18", fileId: paper(project, project === lake ? "pavan.r" : "mounika.s"), ...body }, id), key());
test("an extra item is not billed before the client approves it, then at the approved rate", () => {
  const { id, reference } = saveExtraItem(deps, ask("pavan.r", { ...newItem(), analysisId: analysis() }));
  fails(() => measured(id, 1000), 422, "Choose an extra item that is with the client or approved");
  fails(() => sendExtra(deps, ask("ramesh.p", { on: "2026-12-18" }, id)), 409, "Only an approved paper goes to the client");
  toClient(id);
  fails(() => submitExtra(deps, ask("pavan.r", {}, id), key()), 409);
  const made = measured(id, 40000);
  assert.equal(s.find("bill_mb_entries", made).rate_paise, 50000);
  let p = preview();
  assert.equal(mine(p.lines, reference).length, 0);
  const [held] = mine(p.held, reference);
  assert.deepEqual([held.held.source, held.held.no, held.amountPaise], ["EXTRA_NOT_APPROVED", reference, 2000000]);
  // The answer needs the document, is not before the paper, and counts after our approval.
  fails(() => answer(id, { answer: "APPROVED", fileId: null }), 422, "Attach the client's document");
  fails(() => answer(id, { answer: "APPROVED", on: "2026-12-17" }), 422, "The client cannot answer before the paper was sent");
  fails(() => answer(id, { answer: "MAYBE" }), 422, "Choose the decision of the client");
  answer(id, { answer: "APPROVED", approvedRatePaise: 45000, approvedMilli: 90000 });
  fails(() => answer(id, { answer: "REJECTED" }), 409, "The answer waits for approval already");
  assert.equal(shown("pavan.r", lake, id).state, "ANSWER");
  assert.equal(mine(preview().held, reference).length, 1);
  act("harish.n", "BILL_EXTRA_ANSWER", id);
  act("ramesh.p", "BILL_EXTRA_ANSWER", id);
  const x = shown("pavan.r", lake, id);
  assert.deepEqual([x.state, x.approvedRatePaise, x.approvedMilli, x.approvedPaise], ["APPROVED", 45000, 90000, 4050000]);
  p = preview();
  const [line] = mine(p.lines, reference);
  assert.deepEqual([line.kind, line.ratePaise, line.amountPaise], ["EXTRA", 45000, priced(40000, 45000)]);
  // The sale value is told once, with what was approved.
  assert.deepEqual(decided.map((e) => [e.docNo, e.amountPaise]), [[reference, 4050000]]);
  drop([made]);
});
test("on account before the approval, where the contract gives a share, and the balance once", () => {
  const { id, reference } = saveExtraItem(deps, ask("pavan.r", { ...newItem(), analysisId: analysis() })),
    set = (value) => putSettings(deps, ask("ramesh.p", { key: "bill.opt.extra_on_account", value, projectId: lake, reason: "Test of the share on account" })),
    terms = one("SELECT * FROM bill_contract_terms WHERE project_id=? AND deleted_at IS NULL LIMIT 1", lake);
  toClient(id);
  const made = measured(id, 40000);
  set(true);
  // Without a share in the contract it stays held, and says why.
  if (terms) s.save("bill_contract_terms", { extra_on_account_bp: null }, terms);
  assert.equal(mine(preview().held, reference)[0].held.reason, "The contract gives no share for an extra item before its approval");
  s.save("bill_contract_terms", { extra_on_account_bp: 7500 }, s.find("bill_contract_terms", terms.id));
  let [line] = mine(preview().lines, reference);
  assert.deepEqual([line.rateRule, line.ratePaise, line.amountPaise], ["ON_ACCOUNT", shareOf(50000, 7500), priced(40000, 37500)]);
  const draft = one("SELECT * FROM bill_bills WHERE reference='LVR-A/RA-19' AND deleted_at IS NULL"),
    // RA-19 takes it and is with the client; the next bill carries the balance.
    saved = saveBill(deps, ask("pavan.r", { ...december, version: draft.version }, draft.id));
  assert.ok(mine(saved.lines, reference).some((l) => l.rateRule === "ON_ACCOUNT"));
  answer(id, { answer: "APPROVED", approvedRatePaise: 48000 });
  act("harish.n", "BILL_EXTRA_ANSWER", id);
  act("ramesh.p", "BILL_EXTRA_ANSWER", id);
  db.exec("SAVEPOINT next_bill");
  try {
    s.save("bill_bills", { state: "SUBMITTED", client_state: "SUBMITTED", submitted_on: "2026-12-31", certification_due_on: "2027-01-15" }, s.find("bill_bills", draft.id));
    const p = preview({ periodFrom: "2027-01-01", periodTo: "2027-01-31" });
    [line] = mine(p.lines, reference);
    assert.deepEqual([line.rateRule, line.ratePaise, line.thisMilli, line.amountPaise], ["BALANCE", 48000 - 37500, 40000, priced(40000, 10500)]);
  } finally {
    db.exec("ROLLBACK TO next_bill; RELEASE next_bill");
  }
  set(null);
  drop([made]);
  s.save("bill_contract_terms", { extra_on_account_bp: terms.extra_on_account_bp }, s.find("bill_contract_terms", terms.id));
  saveBill(deps, ask("pavan.r", { ...december, version: s.find("bill_bills", draft.id).version }, draft.id));
  assert.equal(s.find("bill_bills", draft.id).gross_paise, 745015000);
});
test("the alert at 80 % and at 100 % of the limit, each once, to the surveyor and the Billing Manager", () => {
  const line = boqLine("LVR-A.03.004"),
    g = billScope(deps, actor("pavan.r"), lake, "bill.home.view", "ff.bill.p2217"),
    at = () => itemsAgainstLimit(g).find((i) => i.key === line.id),
    levels = () => at().alerts.map((a) => a.levelBp),
    set = (forecastMilli, who = "pavan.r") => saveForecast(deps, ask(who, { projectId: lake, itemKey: line.id, forecastMilli, version: at().forecastVersion ?? undefined })),
    needs = (who) => billNeeds(deps, actor(who), lake).filter((n) => /deviation limit/.test(n.title ?? n.what ?? JSON.stringify(n))).length;
  // 18,640.000 m³ and a limit of 25 %: 80 % of it is 22,368.000 m³, all of it 23,300.000 m³.
  assert.equal(at().limitBp, 2500);
  const before = [needs("pavan.r"), needs("harish.n"), needs("ramesh.p")];
  set(22367000);
  assert.deepEqual([at().word, levels()], ["WITHIN", []]);
  set(22368000);
  assert.deepEqual([at().word, at().usedBp, levels()], ["NEAR", 8000, [8000]]);
  set(23299000);
  assert.deepEqual(levels(), [8000]);
  set(23300000);
  assert.deepEqual([at().word, at().usedBp, levels()], ["BEYOND", 10000, [8000, 10000]]);
  set(30000000);
  assert.equal(one("SELECT count(*) n FROM bill_deviation_alerts WHERE item_key=?", line.id).n, 2);
  assert.deepEqual([needs("pavan.r"), needs("harish.n"), needs("ramesh.p")], [before[0] + 1, before[1] + 1, before[2]]);
  fails(() => set(-1), 422, "Enter the quantity that is still to come");
  fails(() => set(1000, "harish.n"), 403);
  fails(() => saveForecast(deps, ask("pavan.r", { projectId: lake, itemKey: line.id, forecastMilli: 1, version: 1 })), 409);
  s.save("bill_qty_forecasts", { deleted_at: "2026-12-18" }, one("SELECT * FROM bill_qty_forecasts WHERE boq_line_id=?", line.id));
});
test("a measurement brings the alert when it is approved, and nothing waits for a page that is switched off", () => {
  const approve = (line, quantityMilli) => {
      const e = saveEntry(deps, ask("pavan.r", { projectId: lake, boqLineId: line.id, quantityMilli, place: "Tower B", measuredOn: "2026-12-17" }), key());
      submitEntry(deps, ask("pavan.r", {}, e.id), key());
      for (const who of ["kiran.j", "harish.n"]) act(who, "BILL_MB", e.id);
      assert.equal(s.find("bill_mb_entries", e.id).state, "APPROVED");
      return e.id;
    },
    line = boqLine("LVR-A.03.004"),
    count = () => one("SELECT count(*) n FROM bill_deviation_alerts WHERE item_key=?", line.id).n;
  for (const on of [0, 1]) {
    db.exec("SAVEPOINT trial");
    try {
      db.prepare("DELETE FROM bill_deviation_alerts WHERE item_key=?").run(line.id);
      db.prepare("UPDATE core_feature_flags SET enabled=? WHERE flag='ff.bill.p2217'").run(on);
      approve(line, 23000000);
      assert.equal(count(), on);
      assert.equal(billNeeds(deps, actor("pavan.r"), lake).some((n) => n.link.includes("/bill/deviations")), !!on);
    } finally {
      db.exec("ROLLBACK TO trial; RELEASE trial");
    }
  }
});
test("a bill is split at the limit: the rest waits for the statement, then has the rate of the clause", () => {
  const line = boqLine("LVR-A.03.001"),
    part = one("SELECT id FROM proj_payment_parts WHERE project_id=? AND name='Civil and structure' AND deleted_at IS NULL", lake).id,
    code = "T-PLINTH",
    of = { boq_line_id: line.id, item_code: code, unit: "m³", rate_paise: line.rate_paise, part_id: part },
    made = [entry({ ...of, quantity_milli: 5000000, measured_on: "2026-12-08" }), entry({ ...of, quantity_milli: 4000000, measured_on: "2026-12-09" })],
    // 6,280.000 m³ and 25 %: 7,850.000 m³ at the rate, 1,150.000 m³ beyond.
    within = 7850000,
    over = 1150000;
  let p = preview();
  assert.deepEqual(mine(p.lines, code).map((l) => [l.thisMilli, l.ratePaise, l.rateRule]), [[within, line.rate_paise, null]]);
  assert.deepEqual(mine(p.held, code).map((l) => [l.thisMilli, l.rateRule, l.held.source]), [[over, "BEYOND", "EXTRA_NOT_APPROVED"]]);
  assert.match(mine(p.held, code)[0].held.reason, /Send the deviation statement to the client$/);
  // The checklist says it too, and the draft keeps the two sides of one measurement.
  assert.equal(p.checklist.find((l) => l.key === "DEVIATION").word, "MISSING");
  const draft = one("SELECT * FROM bill_bills WHERE reference='LVR-A/RA-19' AND deleted_at IS NULL"),
    save = () => saveBill(deps, ask("pavan.r", { ...december, version: s.find("bill_bills", draft.id).version }, draft.id));
  save();
  const split = s.find("bill_mb_entries", made[1]);
  assert.equal(split.beyond_milli, over);
  assert.ok(split.item_id && split.beyond_item_id && split.item_id !== split.beyond_item_id);
  save();
  assert.equal(s.find("bill_mb_entries", made[1]).beyond_milli, over);
  // The statement: its figures are not typed.
  fails(() => saveStatement(deps, ask("pavan.r", { projectId: lake, itemKey: line.id, reason: "More depth" })), 422, "Enter the quantity that is still to come");
  saveForecast(deps, ask("pavan.r", { projectId: lake, itemKey: line.id, forecastMilli: 0, version: items("pavan.r", lake).items.find((i) => i.key === line.id).forecastVersion ?? undefined }));
  const d = saveStatement(deps, ask("pavan.r", { projectId: lake, itemKey: line.id, reason: "The soil was soft, the beams are deeper", contractMilli: 1, limitBp: 9999 }));
  fails(() => saveStatement(deps, ask("pavan.r", { projectId: lake, itemKey: line.id, reason: "Again" })), 409, "A statement of this item is open already");
  const row = s.find("bill_deviation_statements", d.id);
  assert.deepEqual([d.reference, row.contract_milli, row.executed_milli, row.limit_bp, row.deviation_bp], ["DS-04", 6280000, 9000000, 2500, 4331]);
  submitStatement(deps, ask("pavan.r", {}, d.id), key());
  act("harish.n", "BILL_DEVIATION", d.id);
  act("ramesh.p", "BILL_DEVIATION", d.id);
  assert.equal(preview().checklist.find((l) => l.key === "DEVIATION").word, "MISSING");
  sendStatement(deps, ask("ramesh.p", { on: "2026-12-18" }, d.id));
  p = preview();
  assert.equal(p.checklist.find((l) => l.key === "DEVIATION").word, "DONE");
  assert.match(mine(p.held, code)[0].held.reason, /The client has not answered the deviation statement$/);
  answerStatement(deps, ask("pavan.r", { answer: "ACCEPTED", beyondRatePaise: 700000, on: "2026-12-18", fileId: paper(lake, "pavan.r") }, d.id), key());
  act("harish.n", "BILL_DEVIATION_ANSWER", d.id);
  act("ramesh.p", "BILL_DEVIATION_ANSWER", d.id);
  p = preview();
  assert.equal(mine(p.held, code).length, 0);
  assert.deepEqual(
    mine(p.lines, code).map((l) => [l.rateRule, l.thisMilli, l.ratePaise, l.amountPaise]),
    [[null, within, line.rate_paise, priced(within, line.rate_paise)], ["BEYOND", over, 700000, priced(over, 700000)]],
  );
  const saved = save();
  assert.equal(saved.grossPaise, 745015000 + priced(within, line.rate_paise) + priced(over, 700000));
  // More than the client accepted waits again.
  const more = entry({ ...of, quantity_milli: 1000, measured_on: "2026-12-11" });
  p = preview();
  assert.deepEqual(mine(p.held, code).map((l) => l.held.reason.endsWith("The client did not accept this quantity")), [true]);
  assert.equal([...mine(p.lines, code), ...mine(p.held, code)].reduce((n, l) => n + l.thisMilli, 0), 9001000);
  drop([...made, more]);
  save();
  assert.equal(s.find("bill_bills", draft.id).gross_paise, 745015000);
});
test("an ordered change of scope becomes a part of the contract with its stages", () => {
  const cos = extra("COS-02"),
    value = () => one("SELECT value_paise FROM proj_projects WHERE code=?", bridge).value_paise,
    before = value(),
    parts = () => db.prepare("SELECT name,basis,amount_paise FROM proj_payment_parts WHERE project_id=? AND deleted_at IS NULL ORDER BY rowid").all(bridge).map(Object.values),
    part = { name: "Box culverts", type: "STAGE", stages: [{ code: "COS-02-1", name: "First culvert", weight: 50 }, { code: "COS-02-2", name: "Second culvert", weight: 50 }] },
    put = (more) => answer(cos.id, { answer: "APPROVED", part, ...more }, bridge);
  fails(() => put({ part: { ...part, type: "ANY" } }), 422, "Say how the new work is paid");
  fails(() => put({ part: { ...part, name: parts()[0][0] } }), 422, "This contract has a part of that name");
  fails(() => put({ part: { ...part, stages: [{ ...part.stages[0], weight: 40 }] } }), 422);
  assert.equal(parts().length, 1);
  put({ approvedPaise: 600000000 });
  act("harish.n", "BILL_EXTRA_ANSWER", cos.id);
  act("venkat.s", "BILL_EXTRA_ANSWER", cos.id);
  assert.equal(parts().length, 1);
  act("mahesh.r", "BILL_EXTRA_ANSWER", cos.id);
  assert.deepEqual(parts().at(-1), ["Box culverts", "Stage-wise % of work", 600000000]);
  assert.equal(value(), before + 600000000);
  assert.deepEqual(
    db.prepare("SELECT code,amount_paise FROM proj_payment_stages WHERE project_id=? AND part='Box culverts' AND deleted_at IS NULL ORDER BY code").all(bridge).map(Object.values),
    [["COS-02-1", 300000000], ["COS-02-2", 300000000]],
  );
  assert.deepEqual([shown("mounika.s", bridge, cos.id).state, shown("mounika.s", bridge, cos.id).part], ["APPROVED", "Box culverts"]);
});
test("extra work of a subcontractor without an instruction is not recoverable from the client", () => {
  const list = () => listExtras(deps, ask("pavan.r", { projectId: lake })),
    order = one("SELECT i.* FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.project_id=? AND i.deleted_at IS NULL LIMIT 1", lake),
    ei = extra("EI-04");
  // A line beside the BOQ, in the unit of the extra item.
  const work = s.save("ctr_work_order_items", Object.fromEntries(Object.entries({ ...order, position: 90, unit: "m", rate_paise: 15000, quantity_milli: 1600000, amount_paise: 24000000, boq_line_id: null, work_detail: '{"notInBoq":true}' }).filter(([k]) => !["id", "version", "created_at", "created_by", "updated_at", "updated_by", "company_id"].includes(k))));
  assert.equal(list().notRecoverable.find((w) => w.id === work).word, "Not recoverable from the client");
  if (!ei.work_order_item_id) {
    linkWork(deps, ask("pavan.r", { workOrderItemId: work, version: ei.version }, ei.id));
    assert.ok(!list().notRecoverable.some((w) => w.id === work));
    assert.deepEqual([shown("pavan.r", lake, ei.id).work.ratePaise, shown("pavan.r", lake, ei.id).ratePaise], [15000, 24000]);
  }
  // Who may not see the orders does not see their rates here either.
  assert.deepEqual(listExtras(deps, ask("naveen.k", { projectId: lake })).notRecoverable, []);
});
test("over HTTP: the routes, their rights and a replay", async () => {
  const qs = await login("pavan.r"),
    site = await login("kiran.j"),
    store_ = await login("naresh.p"),
    body = told({ fileId: paper(lake, "pavan.r") }),
    k = key(),
    first = await qs("bill/instructions", "POST", body, 201, k),
    again = await qs("bill/instructions", "POST", body, 201, k);
  assert.deepEqual(again, first);
  assert.ok((await site("bill/instructions")).rows.length > 0);
  for (const path of ["bill/extra-items", "bill/deviation-statements"]) {
    await site(path, "GET", undefined, 403);
    assert.ok(await qs(path));
  }
  await store_("bill/instructions", "GET", undefined, 403);
  await site("bill/extra-items", "POST", { projectId: lake }, 403);
  await site("bill/qty-forecasts", "PUT", { projectId: lake }, 403);
  await qs("bill/extra-items", "POST", { projectId: bridge }, 403);
});
test("the migration goes back and comes again", () => {
  const sql = (way) => readFileSync(new URL(`../migrations/20270105113700_bill_deviations.${way}.sql`, import.meta.url), "utf8");
  db.exec("PRAGMA foreign_keys=OFF; BEGIN");
  try {
    db.exec(sql("down"));
    assert.equal(one("SELECT count(*) n FROM sqlite_master WHERE name IN ('bill_qty_forecasts','bill_deviation_alerts')").n, 0);
    db.exec(sql("up"));
    assert.equal(one("SELECT active FROM wf_definitions WHERE id='BILL_VARIATION_ANSWER:1'").active, 1);
  } finally {
    db.exec("ROLLBACK; PRAGMA foreign_keys=ON");
  }
});
