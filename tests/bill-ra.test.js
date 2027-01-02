// ERP-134: the bill to the client from the eligible work, its checklist and its hard
// gates. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import {
  askLineOverride,
  askOverride,
  holdLine,
  reviseBill,
  saveBill,
  sendToClient,
  submitBill,
} from "../src/server/modules/bill/bills.js";
import { attachPaper, getLines, proposeChange, removePaper } from "../src/server/modules/bill/billPapers.js";
import { listBills, previewBill } from "../src/server/modules/bill/billPreview.js";
import { getBill, getChecklist } from "../src/server/modules/bill/billView.js";
import { priced, shareOf } from "../src/server/modules/bill/calc.js";
import { registerGate } from "../src/server/modules/bill/gates.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { files } from "../src/server/modules/core/files/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { checkLines } from "../src/shared/billRa.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  december = { periodFrom: "2026-12-01", periodTo: "2026-12-31" },
  reason = "Agreed with the client in the meeting of 17 December";
const deps = withBill({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who) =>
    files(deps).generatedPdf(
      actor(who),
      { projectId: project, name: "paper.pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      key(),
    ).id,
  billOf = (reference) => one("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC", reference),
  preview = (who, project, body = {}) => previewBill(deps, ask(who, { projectId: project, ...body })),
  word = (view, line) => (view.checklist ?? view.lines).find((l) => l.key === line)?.word,
  sheet = (who, id) => getChecklist(deps, ask(who, {}, id)),
  add = (list) => list.reduce((n, l) => n + l.amountPaise, 0);
// The parts are the gross, and every line is worked out from its own figures.
function addsUp(view) {
  assert.equal(add(view.parts), view.grossPaise);
  for (const p of view.parts) {
    const own = view.lines.filter((l) => !l.held && l.partId === p.partId);
    assert.equal(add(own), p.amountPaise);
    assert.equal(p.previousPaise + p.amountPaise, p.cumulativePaise);
  }
  for (const l of view.lines) {
    assert.equal(l.previousPaise + l.amountPaise, l.cumulativePaise);
    assert.equal(l.previousMilli + l.thisMilli, l.cumulativeMilli);
    if (l.ratePaise) assert.equal(l.amountPaise, priced(l.thisMilli, l.ratePaise));
  }
  assert.equal(view.netPaise, view.grossPaise + view.deductions.reduce((n, l) => n + l.sign * l.amountPaise, 0));
}
const entry = (project, fields) => {
  const like = one("SELECT * FROM bill_mb_entries WHERE project_id=? LIMIT 1", project),
    number = "T-" + key().slice(0, 8);
  return s.save("bill_mb_entries", {
    project_id: project,
    contract_id: like.contract_id,
    reference: number,
    item_code: "T-1",
    description: "Test item",
    unit: "m",
    rate_paise: 12345,
    measured_on: "2026-12-10",
    template: "QTY",
    quantity_milli: 1000,
    state: "APPROVED",
    ...fields,
  });
};
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));
test("RA-19 from the eligible work: its parts, the figures before it, and what is not in it", () => {
  const draft = billOf("LVR-A/RA-19"),
    p = preview("pavan.r", lake);
  assert.deepEqual([p.reference, p.draft.id, p.periodFrom, p.periodTo, p.kind], ["LVR-A/RA-19", draft.id, ...Object.values(december), "RA"]);
  assert.equal(p.grossPaise, 745015000);
  assert.deepEqual(p.parts.map((x) => [x.name, x.count, x.amountPaise]), [["Civil and structure", 3, 599015000], ["Lifts and E&M", 1, 146000000]]);
  addsUp(p);
  // Previous comes from RA-18, the bill before, and what the paper book billed before it (ERP-147).
  const slab = p.lines.find((l) => l.code === "C-3.03");
  assert.deepEqual([slab.previousMilli, slab.thisMilli, slab.cumulativeMilli], [5413150, 199250, 5612400]);
  assert.deepEqual(p.checklist.filter((l) => l.word === "MISSING").map((l) => l.key), ["REGISTERS"]);
  // The civil part was billed by its items, so its stages are not claimed beside them.
  // EI-04 waits for the client and is named (ERP-137).
  assert.deepEqual(p.left.map((l) => [l.reason, l.name]), [["Held: extra item not approved", "Chasing and making good for conduits in RCC walls"], ["This part is billed by its measured items, not by its stages", "Civil and structure"]]);
  // The site has measured slab 14, but it stands in no entry of the book yet.
  assert.deepEqual(p.site.map((x) => [x.place, x.quantityMilli, x.stop])[0], ["Tower B, slab 14", 7500, "Waiting for RFI"]);
  // A preview writes nothing.
  assert.equal(billOf("LVR-A/RA-19").version, draft.version);
  const stage = one("SELECT id FROM proj_payment_stages WHERE project_id=? AND code='A-FD'", lake).id;
  fails(
    () => saveBill(deps, ask("pavan.r", { ...december, version: draft.version, stages: [{ stageId: stage }] }, draft.id)),
    422,
    "This part is billed by its measured items, not by its stages",
  );
});
test("RA-18 adds up to its parts, and its checklist is the one of its paper", () => {
  const b = getBill(deps, ask("harish.n", {}, billOf("LVR-A/RA-18").id));
  assert.deepEqual(b.parts.map((p) => [p.name, p.amountPaise]), [["Civil and structure", 2664000000], ["Lifts and E&M", 259620000]]);
  assert.equal(b.grossPaise, 2923620000);
  assert.ok(b.checklist.every((l) => ["DONE", "NOT_NEEDED"].includes(l.word)));
  assert.equal(word(b, "REGISTERS"), "NOT_NEEDED");
  assert.deepEqual([b.registersDue, billOf("LVR-A/RA-19").alternate_registers_due], [false, 1]);
  fails(() => reviseBill(deps, ask("ramesh.p", { reason }, b.id)), 409, "A bill from before the ERP is corrected by a credit or debit note");
});
test("SPS-16: two stages held by their NCRs, and nothing to send", () => {
  const p = preview("mounika.s", bridge);
  assert.deepEqual(p.held.map((l) => [l.code, l.held.source, l.held.no]), [["01-P-P8", "NCR", "NCR-0022"], ["02-P-P6", "NCR", "NCR-0020"]]);
  assert.deepEqual([p.grossPaise, p.heldPaise, p.parts.length], [0, 2838000000, 0]);
  const least = p.checklist.find((l) => l.key === "MIN_INTERIM_BILL");
  assert.deepEqual([least.word, least.minimumPaise, least.amountPaise], ["MISSING", 1000000000, 0]);
  fails(() => submitBill(deps, ask("mounika.s", {}, p.draft.id), key()), 422, "The bill checklist is not complete");
  assert.equal(billOf("NH44-B/SPS-16").state, "DRAFT");
});
test("a period ends on its last day, and one held measurement does not hold the rest of its item", () => {
  const part = one("SELECT id FROM proj_payment_parts WHERE project_id=? AND name='Lifts and E&M'", lake).id,
    made = [
      entry(lake, { part_id: part, place: "Bay 1", measured_on: "2026-12-31", quantity_milli: 1501 }),
      entry(lake, { part_id: part, place: "Bay 2", quantity_milli: 2000 }),
      entry(lake, { part_id: part, place: "Bay 3", measured_on: "2027-01-01", quantity_milli: 4000 }),
    ],
    off = registerGate("NCR", (_, line) =>
      line.entries?.some((e) => e.place === "Bay 2") ? { id: "ncr-9", no: "NCR-0999", reason: "Bay 2" } : { word: "NOT_NEEDED" },
    ),
    p = preview("pavan.r", lake),
    mine = (list) => list.filter((l) => l.code === "T-1");
  assert.deepEqual(mine(p.lines).map((l) => [l.thisMilli, l.amountPaise]), [[1501, priced(1501, 12345)]]);
  assert.deepEqual(mine(p.held).map((l) => [l.thisMilli, l.held.no]), [[2000, "NCR-0999"]]);
  assert.equal(p.grossPaise, 745015000 + priced(1501, 12345));
  addsUp(p);
  // The day after belongs to the next month.
  assert.equal(mine(preview("pavan.r", lake, { periodFrom: "2026-12-01", periodTo: "2027-01-01" }).lines)[0].thisMilli, 5501);
  // One line is left out by hand, and the page says so.
  const without = preview("pavan.r", lake, { leaveOut: [made[0]] });
  assert.equal(mine(without.lines).length, 0);
  assert.ok(without.left.some((l) => l.reason === "Left out of this bill"));
  // The draft is the preview, line by line.
  const draft = billOf("LVR-A/RA-19"),
    saved = saveBill(deps, ask("pavan.r", { ...december, version: draft.version }, draft.id));
  assert.deepEqual([saved.grossPaise, saved.heldPaise, saved.netPaise], [p.grossPaise, p.heldPaise, p.netPaise]);
  addsUp(saved);
  // Released, it goes on where the first line of its item ends.
  const held = saved.lines.find((l) => l.held),
    asked = askOverride(deps, ask("harish.n", { reason }, held.id), key());
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  const after = getBill(deps, ask("pavan.r", {}, draft.id));
  assert.equal(after.grossPaise, p.grossPaise + priced(2000, 12345));
  assert.deepEqual(
    after.lines.filter((l) => l.code === "T-1").map((l) => [l.previousMilli, l.cumulativeMilli]),
    [[0, 1501], [1501, 3501]],
  );
  assert.equal(after.parts.find((x) => x.partId === part).previousPaise, 0);
  assert.equal(add(after.parts), after.grossPaise);
  off();
  for (const id of made) s.save("bill_mb_entries", { deleted_at: "2026-12-18", item_id: null }, s.find("bill_mb_entries", id));
  saveBill(deps, ask("pavan.r", { ...december, version: billOf("LVR-A/RA-19").version }, draft.id));
  assert.equal(billOf("LVR-A/RA-19").gross_paise, 745015000);
});
test("a mixed bill: stages, BOQ items and a milestone, each with its part", () => {
  const contract = one("SELECT * FROM proj_payment_parts WHERE project_id=?", bridge),
    part = (name, basis) => s.save("proj_payment_parts", { project_id: bridge, name, basis, amount_paise: 1000000000 }),
    lights = part("Lighting", "BOQ item rate"),
    toll = part("Toll plaza", "Milestone payment"),
    item = entry(bridge, { part_id: lights, place: "Span 1", quantity_milli: 3333 }),
    cap = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code='01-C-P7'", bridge),
    record = s.save("proj_records", {
      project_id: bridge, kind: "MILESTONE", reference: "M-T1", title: "Toll system accepted", description: "", state: "ACTIVE",
      due_on: "2026-12-15", category: "Contract", progress_state: "DONE", stage: 0, featured: 0, owner_id: actor("venkat.s").userId,
    });
  s.save("proj_payment_stages", { achieved_bp: 10000, achieved_on: "2026-12-17" }, cap);
  s.save("proj_milestones", { project_id: bridge, record_id: record, actual: "2026-12-15", contractual: 1, payment_linked: 1, basis: "Deliverable" });
  s.save("proj_milestone_payments", { project_id: bridge, record_id: record, amount_paise: 250000000 });
  let p = preview("mounika.s", bridge);
  // Without a proof neither the stage nor the milestone is billed.
  const reasons = p.held.map((l) => [l.code, l.held.source]);
  assert.ok(reasons.some(([c, x]) => c === "M-T1" && x === "PROOF_MISSING"));
  const offProof = putSettings(deps, ask("venkat.s", { key: "bill.opt.proof_gate", value: false, projectId: bridge, reason: "Test of the mixed bill" }));
  assert.ok(offProof);
  p = preview("mounika.s", bridge);
  assert.equal(p.kind, "MIXED");
  assert.deepEqual(p.parts.map((x) => [x.name, x.kinds.join(), x.amountPaise]), [
    [contract.name, "STAGE", cap.amount_paise],
    ["Lighting", "BOQ", priced(3333, 12345)],
    ["Toll plaza", "MILESTONE", 250000000],
  ]);
  addsUp(p);
  const draft = billOf("NH44-B/SPS-16"),
    saved = saveBill(deps, ask("mounika.s", { ...december, version: draft.version }, draft.id));
  assert.deepEqual([saved.kind, saved.grossPaise, saved.heldPaise], ["MIXED", p.grossPaise, p.heldPaise]);
  // In the draft already, the three are not offered to another bill.
  assert.equal(one("SELECT count(*) n FROM bill_client_bill_items WHERE milestone_id=? AND deleted_at IS NULL", record).n, 1);
  // Back to the demo: the two held stages.
  s.save("proj_payment_stages", { achieved_bp: 0, achieved_on: null }, s.find("proj_payment_stages", cap.id));
  s.save("proj_milestone_payments", { deleted_at: "2026-12-18" }, one("SELECT * FROM proj_milestone_payments WHERE record_id=?", record));
  s.save("bill_mb_entries", { deleted_at: "2026-12-18", item_id: null }, s.find("bill_mb_entries", item));
  for (const id of [lights, toll]) s.save("proj_payment_parts", { deleted_at: "2026-12-18" }, s.find("proj_payment_parts", id));
  putSettings(deps, ask("venkat.s", { key: "bill.opt.proof_gate", value: null, projectId: bridge, reason: "Back to the standard" }));
});
test("a stage at 60 % is claimed in part only where the contract allows it", () => {
  const stage = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code='01-C-P7'", bridge),
    set = (value) => putSettings(deps, ask("venkat.s", { key: "bill.opt.stage_part_claim", value, projectId: bridge, reason: "Test of a part claim" }));
  s.save("proj_payment_stages", { achieved_bp: 6000, achieved_on: "2026-12-17", proof_file_id: paper(bridge, "mounika.s") }, stage);
  let p = preview("mounika.s", bridge);
  assert.ok(p.left.some((l) => l.code === "01-C-P7" && l.reason === "The contract pays a stage only when it is complete"));
  set(true);
  p = preview("mounika.s", bridge);
  const line = () => [...p.lines, ...p.held].find((l) => l.code === "01-C-P7");
  assert.deepEqual([line().claimedBp, line().amountPaise], [6000, shareOf(stage.amount_paise, 6000)]);
  // Less is claimed when the surveyor says so, never more than what is done.
  p = preview("mounika.s", bridge, { claims: [{ stageId: stage.id, claimedBp: 2500 }] });
  assert.equal(line().amountPaise, shareOf(stage.amount_paise, 2500));
  fails(() => preview("mounika.s", bridge, { claims: [{ stageId: stage.id, claimedBp: 7000 }] }), 422, "Only an achieved stage is billed");
  set(null);
  s.save("proj_payment_stages", { achieved_bp: 0, achieved_on: null, proof_file_id: null }, s.find("proj_payment_stages", stage.id));
  const draft = billOf("NH44-B/SPS-16");
  saveBill(deps, ask("mounika.s", { ...december, version: draft.version }, draft.id));
});
test("the registers go with every other bill, and the bill waits until all three are attached", () => {
  const { id } = billOf("LVR-A/RA-19"),
    attach = (kind, more = {}, who = "pavan.r") => attachPaper(deps, ask(who, { kind, fileId: paper(lake, who), ...more }, id), key());
  assert.equal(word(sheet("pavan.r", id), "REGISTERS"), "MISSING");
  fails(() => attach("TEST_REGISTER", {}, "harish.n"), 403);
  fails(() => attach("LETTER"), 422, "Choose the paper");
  fails(() => attach("TEST_REGISTER", { fileId: paper(bridge, "mounika.s") }), 422, "Attach the paper");
  attach("TEST_REGISTER");
  attach("MAS_REGISTER");
  const line = sheet("pavan.r", id).lines.find((l) => l.key === "REGISTERS");
  assert.deepEqual([line.word, line.missing], ["MISSING", ["HINDRANCE_REGISTER"]]);
  attach("HINDRANCE_REGISTER");
  assert.equal(word(sheet("pavan.r", id), "REGISTERS"), "DONE");
  // A newer one takes the place of the one before.
  const { papers } = attach("TEST_REGISTER");
  assert.equal(papers.length, 3);
  const mas = papers.find((p) => p.kind === "MAS_REGISTER");
  removePaper(deps, ask("pavan.r", { version: mas.version }, mas.id));
  assert.equal(sheet("pavan.r", id).missing, 1);
});
test("the release of a line: asked by the Billing Manager, given by the Project Director, written in the log", () => {
  const { id } = billOf("LVR-A/RA-19"),
    ask_ = (who, body) => askLineOverride(deps, ask(who, body, id), key());
  fails(() => ask_("pavan.r", { key: "REGISTERS", reason }), 403);
  fails(() => ask_("harish.n", { key: "REGISTERS", reason: "Please" }), 422, "Give a reason of at least 20 characters");
  fails(() => ask_("harish.n", { key: "MEASURED", reason }), 422, "This line cannot be released");
  fails(() => ask_("harish.n", { key: "DEDUCTIONS", reason }), 409, "This line is not missing");
  fails(() => ask_("harish.n", { key: "REGISTERS", reason, queuedAt: "2026-12-18T05:00:00Z" }), 409, "Decisions are made online, as per the protocol");
  const asked = ask_("harish.n", { key: "REGISTERS", reason });
  fails(() => ask_("harish.n", { key: "REGISTERS", reason }), 409, "The release waits for approval already");
  fails(() => act("ramesh.p", "BILL_OVERRIDE", asked.id), 403);
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  const log = s.find("bill_gate_log", asked.id);
  assert.deepEqual([log.gate, log.line_key, log.action, log.state, log.reason], ["REGISTERS", "REGISTERS", "OVERRIDDEN", "CLOSED", reason]);
  const line = sheet("harish.n", id).lines.find((l) => l.key === "REGISTERS");
  assert.deepEqual([line.word, line.reason, line.by], ["OVERRIDDEN", reason, "Mahesh R"]);
  // The lines are made again: the release was for the bill as it stood.
  saveBill(deps, ask("pavan.r", { ...december, version: billOf("LVR-A/RA-19").version }, id));
  assert.equal(word(sheet("harish.n", id), "REGISTERS"), "MISSING");
  assert.equal(billOf("LVR-A/RA-19").override_id, null);
});
test("clause 7A: no bill before the four labour documents are with the client, and nobody releases it", () => {
  const { id } = billOf("LVR-A/RA-19"),
    terms = one("SELECT * FROM bill_contract_terms WHERE project_id=? AND state='APPROVED'", lake),
    set = (on) => s.save("bill_contract_terms", { labour_documents: on }, s.find("bill_contract_terms", terms.id)),
    kinds = ["LABOUR_LICENCE", "EPFO", "ESIC", "BOCW_REGISTRATION"],
    given = db.prepare("SELECT * FROM hse_labour_documents WHERE project_id=? AND state='ACTIVE' AND deleted_at IS NULL").all(lake);
  set(1);
  for (const d of given) s.save("hse_labour_documents", { submitted_on: null, submitted_by: null }, d);
  const line = () => sheet("harish.n", id).lines.find((l) => l.key === "LABOUR_DOCUMENTS");
  assert.deepEqual([line().word, line().missing.length], ["MISSING", 4]);
  fails(() => askLineOverride(deps, ask("harish.n", { key: "LABOUR_DOCUMENTS", reason }, id), key()), 422, "This line cannot be released");
  for (const [n, kind] of kinds.entries()) {
    assert.equal(line().missing.length, 4 - n);
    const d = one("SELECT * FROM hse_labour_documents WHERE project_id=? AND kind=? AND state='ACTIVE' AND deleted_at IS NULL", lake, kind),
      fields = { submitted_on: "2026-12-17", submitted_by: actor("harish.n").userId };
    if (d) s.save("hse_labour_documents", fields, d);
    else s.save("hse_labour_documents", { project_id: lake, kind, number: "T-" + kind, authority: "Office", ...fields });
  }
  assert.equal(line().word, "DONE");
  set(terms.labour_documents);
});
test("an own checklist line: proposed, approved, and on the next bill only", () => {
  const { id } = billOf("LVR-A/RA-19"),
    propose = (who, body) => proposeChange(deps, ask(who, { projectId: lake, reason: "Asked by the client", ...body }), key()),
    label = "Site photos of the period on a disc";
  fails(() => propose("pavan.r", { action: "ADD", label }), 403);
  fails(() => propose("harish.n", { action: "OFF", lineKey: "LABOUR_DOCUMENTS" }), 422, "A locked line stays");
  fails(() => propose("harish.n", { action: "ON", lineKey: "REGISTERS" }), 409, "The line is that way already");
  const added = propose("harish.n", { action: "ADD", label, owner: "SE" }),
    off = propose("harish.n", { action: "OFF", lineKey: "GUARANTEES" });
  fails(() => propose("harish.n", { action: "OFF", lineKey: "GUARANTEES" }), 409, "A change of this line waits for approval already");
  fails(() => act("harish.n", "BILL_CHECKLIST", added.id), 403);
  const own = () => getLines(deps, ask("ramesh.p", { projectId: lake })).lines.filter((l) => l.own || l.off).map((l) => l.label);
  assert.deepEqual(own(), []);
  act("ramesh.p", "BILL_CHECKLIST", added.id);
  act("ramesh.p", "BILL_CHECKLIST", off.id);
  assert.deepEqual(own(), ["Guarantees valid", label]);
  // RA-19 was made before the change, so it keeps its checklist.
  assert.equal(sheet("pavan.r", id).lines.length, checkLines.length);
  assert.equal(word(sheet("pavan.r", id), "GUARANTEES"), "DONE");
  // A bill that is made from now on has the line, and it waits for its evidence.
  const draft = s.find("bill_bills", id);
  s.save("bill_bills", { created_at: new Date(clock() + 1000).toISOString() }, draft);
  const line = () => sheet("pavan.r", id).lines.find((l) => l.own);
  assert.deepEqual([line().label, line().word, line().owner], [label, "MISSING", "SE"]);
  assert.equal(word(sheet("pavan.r", id), "GUARANTEES"), "NOT_NEEDED");
  const answer = (body) => attachPaper(deps, ask("pavan.r", { kind: "LINE", lineKey: line().key, ...body }, id), key());
  fails(() => answer({}), 422, "Say what proves this line, or attach it");
  fails(() => answer({ lineKey: "OWN-1", note: "Given" }), 422, "Choose a line of the checklist");
  answer({ note: "Disc 12 given to the PMC on 17 December" });
  assert.equal(line().word, "DONE");
});
test("a hold of a person stays when the lines are made again", () => {
  const draft = () => billOf("LVR-A/RA-19"),
    item = one("SELECT id FROM bill_client_bill_items WHERE bill_id=? AND item_code='C-2.08' AND deleted_at IS NULL", draft().id).id;
  holdLine(deps, ask("pavan.r", { source: "CLIENT_DEFERRED", reason: "The client wants it in January" }, item));
  saveBill(deps, ask("pavan.r", { ...december, version: draft().version }, draft().id));
  const bill = getBill(deps, ask("pavan.r", {}, draft().id));
  // E-4.05 is the panel that RA-17 put off: it waits for its testing (ERP-138).
  assert.deepEqual(bill.lines.filter((l) => l.held).map((l) => [l.code, l.held.source]), [["C-2.08", "CLIENT_DEFERRED"], ["E-4.05", "CLIENT_DEFERRED"]]);
  assert.equal(bill.grossPaise, 745015000 - 201280000);
  // One that names an NCR ends when that NCR is closed.
  const line = () => one("SELECT * FROM bill_client_bill_items WHERE bill_id=? AND item_code='C-2.05' AND deleted_at IS NULL", draft().id),
    again = () => saveBill(deps, ask("pavan.r", { ...december, version: draft().version }, draft().id)),
    ncr = one("SELECT * FROM qa_ncrs WHERE project_id=? LIMIT 1", lake);
  holdLine(deps, ask("pavan.r", { source: "NCR", no: ncr.reference, reason: "Under this NCR" }, line().id));
  again();
  assert.equal(line().held, 1);
  s.save("qa_ncrs", { status: "CLOSED" }, ncr);
  again();
  assert.equal(line().held, 0);
  s.save("qa_ncrs", { status: ncr.status }, s.find("qa_ncrs", ncr.id));
  const held = one("SELECT id FROM bill_client_bill_items WHERE bill_id=? AND held=1 AND item_code='C-2.08' AND deleted_at IS NULL", draft().id).id,
    asked = askOverride(deps, ask("harish.n", { reason }, held), key());
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  assert.equal(draft().gross_paise, 745015000);
});
test("the bill goes through its chain to the client, is frozen, and is corrected by a revision", () => {
  const draft = () => billOf("LVR-A/RA-19"),
    { id } = draft(),
    send = (who, body = {}) => sendToClient(deps, ask(who, { on: "2026-12-18", ...body }, id), key());
  fails(() => submitBill(deps, ask("pavan.r", {}, id), key()), 422, "The bill checklist is not complete");
  attachPaper(deps, ask("pavan.r", { kind: "MAS_REGISTER", fileId: paper(lake, "pavan.r") }, id), key());
  submitBill(deps, ask("pavan.r", {}, id), key());
  fails(() => act("pavan.r", "CLIENT_BILL", id), 403);
  act("harish.n", "CLIENT_BILL", id);
  act("ramesh.p", "CLIENT_BILL", id);
  // The line that the Project Director released brings him into the chain.
  assert.equal(draft().state, "IN_APPROVAL");
  act("mahesh.r", "CLIENT_BILL", id);
  // An NCR that was raised after the approval stops the bill at the door.
  const off = registerGate("NCR", (_, line) => (line.code === "C-2.05" ? { id: "n", no: "NCR-0777", reason: "Slab 13" } : null));
  assert.throws(() => send("ramesh.p"), (e) => {
    assert.deepEqual([e.status, e.iamDetails.missing.map((m) => m.no)], [422, ["NCR-0777"]]);
    return true;
  });
  off();
  fails(() => send("harish.n"), 403);
  const sent = send("ramesh.p", { submissionRef: "SC/IN/2026/1188", letterFileId: paper(lake, "ramesh.p"), letterNo: "CLS/LVR/L-88" });
  assert.deepEqual([sent.state, sent.certificationDueOn, sent.submissionRef], ["SUBMITTED", "2027-01-02", "SC/IN/2026/1188"]);
  const memos = () => db.prepare("SELECT amount_paise n FROM core_posting_queue WHERE event_name='bill.post.wip_memo' ORDER BY rowid").all().map((r) => r.n);
  assert.deepEqual(memos(), [745015000]);
  const shown = getBill(deps, ask("harish.n", {}, id));
  assert.ok(shown.papers.some((p) => p.kind === "COVERING_LETTER" && p.number === "CLS/LVR/L-88"));
  assert.equal(shown.checklist.find((l) => l.own).word, "DONE");
  // Frozen.
  for (const change of [
    () => saveBill(deps, ask("pavan.r", { ...december, version: draft().version }, id)),
    () => attachPaper(deps, ask("pavan.r", { kind: "MAS_REGISTER", fileId: paper(lake, "pavan.r") }, id), key()),
    () => holdLine(deps, ask("pavan.r", { source: "NCR", reason: "Late" }, shown.lines[0].id)),
    () => askLineOverride(deps, ask("harish.n", { key: "REGISTERS", reason }, id), key()),
    () => submitBill(deps, ask("pavan.r", {}, id), key()),
  ])
    fails(change, 409);
  // January has measured more of the same item, in a draft of its own.
  const later = entry(lake, { boq_line_id: null, item_code: "C-3.03", unit: "m³", rate_paise: 960000, quantity_milli: 5000, part_id: shown.parts[0].partId, place: "Slab 15", measured_on: "2026-12-18" }),
    january = saveBill(deps, ask("pavan.r", { projectId: lake, periodFrom: "2027-01-01", periodTo: "2027-01-31" }));
  assert.deepEqual([january.reference, january.lines[0].previousMilli, january.registersDue], ["LVR-A/RA-20", 5612400, false]);
  // A revision before the certification. The old one stays with its reason.
  fails(() => reviseBill(deps, ask("harish.n", { reason }, id)), 403);
  const next = reviseBill(deps, ask("ramesh.p", { reason: "The client returned it: wrong page of the book" }, id));
  assert.deepEqual([next.reference, next.revision, next.state, next.grossPaise], ["LVR-A/RA-19", 1, "DRAFT", 745015000]);
  const old = s.find("bill_bills", id);
  assert.deepEqual([old.state, old.gross_paise, old.superseded_reason], ["SUPERSEDED", 745015000, "The client returned it: wrong page of the book"]);
  assert.deepEqual(memos(), [745015000, -745015000]);
  // Its figures before, and its registers, are those of the first one.
  assert.equal(next.lines.find((l) => l.code === "C-3.03").previousMilli, 5413150);
  assert.equal(word(sheet("pavan.r", next.id), "REGISTERS"), "DONE");
  // The lines of the revision are its own, not those of the January draft.
  const again = preview("pavan.r", lake, { billId: next.id });
  assert.deepEqual([again.draft.id, again.draft.revision, again.periodTo, again.grossPaise], [next.id, 1, "2026-12-31", 745015000]);
  assert.equal(preview("pavan.r", lake).draft.id, january.id);
  fails(() => preview("pavan.r", lake, { billId: id }), 409, "A bill that was sent does not change");
  s.save("bill_bills", { deleted_at: "2026-12-18" }, s.find("bill_bills", january.id));
  s.save("bill_mb_entries", { deleted_at: "2026-12-18", item_id: null }, s.find("bill_mb_entries", later));
  assert.deepEqual(getBill(deps, ask("pavan.r", {}, next.id)).revisions.map((r) => [r.revision, r.state]), [[0, "SUPERSEDED"]]);
  fails(() => reviseBill(deps, ask("ramesh.p", { reason }, id)), 409);
});
test("the minimum interim bill refuses SPS-16 at nothing and passes it at ₹1,54,80,000.00", () => {
  const { id } = billOf("NH44-B/SPS-16"),
    pile = one("SELECT id FROM bill_client_bill_items WHERE bill_id=? AND item_code='01-P-P8' AND deleted_at IS NULL", id).id;
  assert.equal(word(sheet("mounika.s", id), "MIN_INTERIM_BILL"), "MISSING");
  const asked = askOverride(deps, ask("harish.n", { reason }, pile), key());
  act("mahesh.r", "BILL_OVERRIDE", asked.id);
  const view = sheet("mounika.s", id);
  assert.deepEqual([view.grossPaise, word(view, "MIN_INTERIM_BILL"), word(view, "GATES"), view.missing], [1548000000, "DONE", "OVERRIDDEN", 0]);
  submitBill(deps, ask("mounika.s", {}, id), key());
  assert.equal(billOf("NH44-B/SPS-16").state, "IN_APPROVAL");
});
test("a contract whose parts have their own engineers has a series of bills for each part", () => {
  const terms = one("SELECT * FROM bill_contract_terms WHERE project_id=? AND state='APPROVED'", lake),
    parts = db.prepare("SELECT id,name FROM proj_payment_parts WHERE project_id=? AND deleted_at IS NULL AND name<>'External development' ORDER BY created_at,rowid").all(lake);
  s.save("bill_contract_terms", { certifying_chain_json: JSON.stringify(parts.map((p) => ({ step: "CERTIFIED", by: "EE", word: "certifies", partId: p.id, part: p.name }))) }, terms);
  const services = parts.find((p) => p.name === "Lifts and E&M"),
    made = entry(lake, { part_id: services.id, place: "Shaft 2", item_code: "E-9" }),
    p = preview("pavan.r", lake, { partId: services.id, ...december });
  assert.deepEqual(p.series.map((x) => x.name), ["Civil and structure", "Lifts and E&M"]);
  assert.deepEqual([p.parts.map((x) => x.name), p.reference], [["Lifts and E&M"], "LVR-A/RA-P2-01"]);
  fails(() => saveBill(deps, ask("pavan.r", { projectId: lake, ...december })), 422, "Choose the part of the contract");
  const bill = saveBill(deps, ask("pavan.r", { projectId: lake, partId: services.id, ...december }));
  assert.deepEqual([bill.reference, bill.billingPartId], ["LVR-A/RA-P2-01", services.id]);
  fails(() => saveBill(deps, ask("pavan.r", { projectId: lake, partId: services.id, ...december })), 409, "Finish the draft of this contract first");
  s.save("bill_contract_terms", { certifying_chain_json: terms.certifying_chain_json }, s.find("bill_contract_terms", terms.id));
  assert.ok(made);
});
test("who may not read or write gets nothing, on every path", async () => {
  const ra = billOf("LVR-A/RA-18").id,
    get = ["bill/client-bills?projectId=LVR-A", "bill/client-bills/" + ra, "bill/client-bills/" + ra + "/checklist", "bill/checklist-lines?projectId=LVR-A"],
    post = [
      ["bill/client-bills/preview", { projectId: lake }],
      ["bill/client-bills", { projectId: lake, ...december }],
      ["bill/client-bills/" + ra + "/override", { key: "REGISTERS", reason }],
      ["bill/client-bills/" + ra + "/submit-to-client", { on: "2026-12-18" }],
      ["bill/client-bills/" + ra + "/revise", { reason }],
      ["bill/client-bills/" + ra + "/papers", { kind: "MAS_REGISTER" }],
      ["bill/checklist-changes", { projectId: lake, action: "ADD", label: "x", reason }],
    ];
  // Raju B is an engineer of the site, Mounika S surveys the other project.
  for (const who of ["raju.b", "mounika.s"]) {
    const api = await as(who);
    for (const path of get) await api(path, "GET", undefined, 403);
    for (const [path, body] of post) await api(path, "POST", body, 403);
  }
  const pavan = await as("pavan.r"),
    list = await pavan("bill/client-bills?projectId=LVR-A");
  assert.ok(list.rows.every((r) => r.projectId === lake));
  assert.equal(list.total, Object.values(list.counts).reduce((a, n) => a + n, 0));
  await pavan("bill/client-bills/preview", "POST", { projectId: bridge }, 403);
  // The same request twice attaches one paper, and a draft is made once.
  const draft = billOf("LVR-A/RA-19"),
    same = key(),
    body = { kind: "TEST_REGISTER", fileId: paper(lake, "pavan.r") },
    first = await pavan(`bill/client-bills/${draft.id}/papers`, "POST", body, 201, same),
    again = await pavan(`bill/client-bills/${draft.id}/papers`, "POST", body, 201, same);
  assert.deepEqual(again, first);
  await pavan("bill/client-bills", "POST", { projectId: lake, ...december }, 409);
  assert.equal((await pavan("bill/client-bills/preview", "POST", { projectId: lake })).grossPaise, 745015000);
  assert.equal(listBills(deps, ask("pavan.r", { projectId: lake, q: "RA-18" })).rows.length, 1);
});
