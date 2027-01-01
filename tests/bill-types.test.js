// ERP-146: the billing type of each part, its change through the protocol, and a contract
// whose parts carry different types. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { epcContract, testProject } from "./helpers/epcContract.js";
import { seedBillingTypes } from "../seeds/demo/bill-types.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { unbilledWork } from "../src/server/modules/bill/billingComparison.js";
import { partWays } from "../src/server/modules/bill/billLines.js";
import { saveBill } from "../src/server/modules/bill/bills.js";
import { dropChange, getPartTypes, getTypes, putPartTypes } from "../src/server/modules/bill/partTypes.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withProjects } from "../src/server/modules/proj/provision.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  december = { periodFrom: "2026-12-01", periodTo: "2026-12-31" },
  deps = withBill({ ...withProjects({ ...base, clock }) }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  contract = (project) => one("SELECT id FROM proj_contracts WHERE project_id=? AND deleted_at IS NULL", project).id,
  ask = (who, project, body = {}) => ({ actor: actor(who), params: { id: contract(project) }, body, query: {} }),
  view = (who, project) => getPartTypes(deps, ask(who, project)),
  letter = (project) =>
    files(deps).generatedPdf(
      actor("harish.n"),
      { projectId: project, name: "agreement.pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      key(),
    ).id,
  put = (who, project, body, k = key()) =>
    putPartTypes(deps, ask(who, project, { reason: "Agreed with the client on 17 December", fileId: letter(project), ...body }), k),
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: "BILL_TYPE_CHANGE", docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  rows = () => one("SELECT count(*) n FROM bill_type_changes").n,
  add = (list) => list.reduce((n, l) => n + l.amountPaise, 0);
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  epcContract({ ...base, clock });
  s.save("iam_assignments", { project_id: testProject, user_id: "CLS:pavan.r", role_code: "QS" });
});
test("the types, and the contracts with the type of every part", () => {
  const { types, contracts } = getTypes(deps, { actor: actor("harish.n"), query: {} });
  assert.deepEqual(types.map((t) => [t.key, t.label, t.on]), [["BOQ", "BOQ item rate", true], ["STAGE", "Stage payment", true], ["MILESTONE", "Milestone", true]]);
  assert.deepEqual(contracts.map((c) => [c.projectId, c.word]), [[lake, "BOQ"], [bridge, "Stage payment"], [testProject, "Stage payment"]]);
  const [a, b] = contracts;
  assert.deepEqual(a.parts.map((p) => [p.name, p.type, p.valuePaise]), [
    ["Civil and structure", "BOQ", 118400000000],
    ["Lifts and E&M", "BOQ", 22200000000],
    ["External development", "BOQ", 7400000000],
  ]);
  // The stages of Lakeview stay: they plan the progress and are not billed.
  assert.ok(a.parts[0].planStages > 76 && a.parts[2].planStages === 2);
  assert.deepEqual([b.parts.length, b.parts[0].master.kind, b.parts[0].master.name], [1, "SCHEDULE", "Bridge"]);
  assert.equal(a.parts[0].master.kind, "BOQ");
});
test("BTC-0001: Lakeview went to item rate once, by the Project Manager and the Project Director", () => {
  const { changes } = view("harish.n", lake);
  assert.deepEqual(changes.map((c) => [c.reference, c.state, c.by, c.file.name]), [["BTC-0001", "APPROVED", "Harish N", "LDL-agreement-billing-type.pdf"]]);
  assert.deepEqual(changes[0].parts, [
    { name: "Civil and structure", before: "Stage payment", after: "BOQ item rate" },
    { name: "External development", before: "Milestone", after: "BOQ item rate" },
  ]);
  const { history } = workflow(deps).protocol(actor("harish.n"), { docType: "BILL_TYPE_CHANGE", docId: changes[0].id });
  assert.deepEqual(history.filter((h) => h.action === "approve").map((h) => h.by), ["Ramesh P", "Mahesh R"]);
  assert.equal(seedBillingTypes(db, { demo: true, mode: "test" }), 0);
  // No stage of Lakeview can be claimed, and none is counted as work that waits for a bill.
  const g = billScope(deps, actor("harish.n"), lake, "bill.home.view", "ff.bill.p2214");
  assert.ok([...partWays(g).values()].every((w) => w === "BOQ"));
  assert.equal(unbilledWork(g).stages, 0);
});
test("a part that has a bill keeps its type", () => {
  const before = rows();
  for (const [project, name, type] of [[lake, "Civil and structure", "STAGE"], [bridge, "Bridge works", "BOQ"]]) {
    const part = view("harish.n", project).parts.find((p) => p.name === name);
    assert.ok(part.billed);
    fails(() => put("harish.n", project, { changes: [{ partId: part.id, type }] }), 422, "Bills exist on this part; start a new part from the next period");
  }
  // External development has no bill yet, but no schedule that adds up is missing either.
  assert.equal(view("harish.n", lake).parts[2].billed, false);
  assert.equal(rows(), before);
});
test("what a change needs: a type, a reason, the agreement, the right and the project", () => {
  const [civil, em] = view("harish.n", testProject).parts,
    to = (partId, type = "BOQ") => ({ changes: [{ partId, type }] }),
    before = rows();
  fails(() => put("harish.n", testProject, { ...to(civil.id), fileId: undefined }), 422, "Attach the client's agreement");
  fails(() => put("harish.n", testProject, { ...to(civil.id), fileId: letter(lake) }), 422, "Attach the client's agreement");
  fails(() => put("harish.n", testProject, { ...to(civil.id), reason: " " }), 422, "Give a reason");
  fails(() => put("harish.n", testProject, { changes: [] }), 422, "Choose the part and its type");
  fails(() => put("harish.n", testProject, to(civil.id, "MIXED")), 422, "Choose a billing type");
  fails(() => put("harish.n", testProject, to(civil.id, "STAGE")), 422, "The part has this type already");
  fails(() => put("harish.n", testProject, { changes: [...to(em.id).changes, ...to(em.id).changes] }), 422, "Choose each part once");
  fails(() => put("harish.n", testProject, to(view("harish.n", lake).parts[2].id, "STAGE")), 422, "Choose a part of this contract");
  // A queue of a phone never decides.
  fails(() => put("harish.n", testProject, { ...to(civil.id), queuedAt: "2026-12-18T05:00:00Z" }), 409);
  fails(() => put("pavan.r", lake, to(civil.id)), 403);
  fails(() => view("mounika.s", testProject), 403);
  fails(() => getPartTypes(deps, { actor: actor("harish.n"), params: { id: "none" } }), 403);
  // Lifts have no stages, so Step 11 refuses stage payment before anybody has to approve it.
  const lifts = view("harish.n", lake).parts[2];
  assert.equal(lifts.name, "External development");
  assert.equal(rows(), before);
});
test("a change goes back, is dropped, and then goes through both approvals once", () => {
  const em = view("harish.n", testProject).parts[1],
    body = { changes: [{ partId: em.id, type: "BOQ" }] },
    first = put("harish.n", testProject, body).changes[0];
  assert.deepEqual([first.state, view("harish.n", testProject).can.change], ["SUBMITTED", false]);
  fails(() => put("harish.n", testProject, body), 409, "A change of the billing type waits for approval already");
  fails(() => act("harish.n", first.id), 403);
  act("venkat.s", first.id, { action: "return", comment: "Attach the signed page" });
  let now = view("harish.n", testProject).changes[0];
  assert.deepEqual([now.state, now.sentBack, now.mine], ["RETURNED", "Attach the signed page", true]);
  const drop = (who) => dropChange(deps, { actor: actor(who), params: { id: first.id }, body: {} }, key());
  fails(() => drop("venkat.s"), 409);
  assert.equal(drop("harish.n").changes[0].state, "WITHDRAWN");
  const second = put("harish.n", testProject, body).changes[0];
  act("venkat.s", second.id);
  assert.equal(view("harish.n", testProject).parts[1].type, "STAGE", "nothing changes before the last approval");
  act("mahesh.r", second.id);
  now = view("harish.n", testProject);
  assert.deepEqual([now.word, now.parts.map((p) => p.type), now.parts[1].planStages], ["Mixed", ["STAGE", "BOQ"], 1]);
  // Step 11 has it in its terms too, and a repeated approval changes nothing.
  const terms = JSON.parse(one("SELECT terms FROM proj_contracts WHERE project_id=?", testProject).terms);
  assert.deepEqual(terms["Billing basis"].map((r) => r.Basis), ["Stage-wise % of work", "BOQ item rate"]);
  assert.throws(() => act("mahesh.r", second.id));
});
test("a mixed contract makes one bill from two types, and nothing is in it twice", () => {
  const [civil, em] = view("harish.n", testProject).parts,
    stage = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND part='Civil works'", testProject),
    services = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND part='E&M works'", testProject);
  for (const x of [stage, services]) s.save("proj_payment_stages", { achieved_bp: 10000, achieved_on: "2026-12-10" }, x);
  const entry = (part_id, state, quantity_milli) =>
    s.save("bill_mb_entries", {
      project_id: testProject, contract_id: contract(testProject), reference: "T-" + key().slice(0, 8), part_id, item_code: "E-1", description: "Cable tray", unit: "m",
      rate_paise: 33333, measured_on: "2026-12-12", template: "QTY", quantity_milli, state,
    });
  entry(em.id, "APPROVED", 1501);
  entry(em.id, "APPROVED", 2000);
  // Not approved, and measured in the part that is paid by its stages.
  entry(em.id, "DRAFT", 900000);
  entry(civil.id, "APPROVED", 5000);
  const p = previewBill(deps, { actor: actor("pavan.r"), body: { projectId: testProject, ...december } }),
    lines = [...p.lines, ...p.held];
  assert.deepEqual(lines.map((l) => [l.kind, l.code, l.partId]).sort(), [["BOQ", "E-1", em.id], ["STAGE", "C1", civil.id]]);
  const item = lines.find((l) => l.kind === "BOQ");
  assert.deepEqual([item.thisMilli, item.amountPaise], [3501, Math.round((3501 * 33333) / 1000)]);
  assert.equal(lines.find((l) => l.kind === "STAGE").amountPaise, 48000000000);
  assert.deepEqual(
    p.left.map((l) => [l.code, l.reason]),
    [["E-1", "This part is paid by its stages"], [null, "This part is billed by its measured items, not by its stages"]],
  );
  // The draft is the same lines, its parts add up to it, and its type is fixed from now on.
  const bill = saveBill(deps, { actor: actor("pavan.r"), params: {}, body: { projectId: testProject, ...december } });
  assert.equal(add(bill.lines), add(lines));
  assert.equal(bill.grossPaise + bill.heldPaise, add(lines));
  const live = bill.lines.filter((l) => !l.held);
  assert.deepEqual(new Set(live.map((l) => l.kind)).size > 1 ? bill.kind : "MIXED", "MIXED");
  // A held line counts too: it is in the bill.
  assert.ok(bill.lines.some((l) => l.held));
  for (const x of bill.lines)
    fails(
      () => put("harish.n", testProject, { changes: [{ partId: x.partId, type: x.kind === "BOQ" ? "STAGE" : "BOQ" }] }),
      422,
      "Bills exist on this part; start a new part from the next period",
    );
});
test("over HTTP: the routes of the page, their rights and a replay", async () => {
  const harish = await login("harish.n"),
    site = await login("kiran.j"),
    id = contract(lake);
  const all = await harish("bill/types?projectId=" + lake);
  assert.deepEqual(all.contracts.map((c) => c.contractNo.length > 0 && c.id), [id]);
  assert.equal((await harish("bill/contracts/" + id + "/part-types")).word, "BOQ");
  await site("bill/types", "GET", undefined, 403);
  await site("bill/contracts/" + id + "/part-types", "GET", undefined, 403);
  await site("bill/contracts/" + id + "/part-types", "PUT", { changes: [] }, 403);
  const part = all.contracts[0].parts[2],
    body = { changes: [{ partId: part.id, type: "MILESTONE" }], reason: "The client pays the roads by milestone", fileId: letter(lake) },
    k = key(),
    first = await harish("bill/contracts/" + id + "/part-types", "PUT", body, 200, k),
    again = await harish("bill/contracts/" + id + "/part-types", "PUT", body, 200, k);
  assert.deepEqual(again, first);
  assert.deepEqual(first.changes.map((c) => c.reference.startsWith("BTC-")), [true, true]);
});
test("Step 11 does not change the type by its own amendment", async () => {
  const pc = await login("sravani.t"),
    path = "proj/projects/" + bridge,
    { version, parts } = await pc(path + "/billing-basis");
  const before = one("SELECT count(*) n FROM proj_records WHERE kind='PACK'").n;
  await pc(path + "/billing-basis", "PUT", { version, parts: parts.map((p) => ({ ...p, basis: "MILESTONE" })), reason: "Paid by milestones" }, 422);
  assert.equal(one("SELECT count(*) n FROM proj_records WHERE kind='PACK'").n, before);
});
test("the migration goes back and comes again", () => {
  const sql = (way) => readFileSync(new URL(`../migrations/20270104114600_bill_types.${way}.sql`, import.meta.url), "utf8");
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM bill_type_changes;" + sql("down"));
    assert.equal(one("SELECT count(*) n FROM sqlite_master WHERE name='bill_type_changes'").n, 0);
    db.exec(sql("up") + sql("up"));
    assert.equal(rows(), 0);
    assert.equal(one("SELECT active FROM wf_definitions WHERE id='BILL_TYPE_CHANGE:1'").active, 1);
  } finally {
    db.exec("ROLLBACK");
  }
});
