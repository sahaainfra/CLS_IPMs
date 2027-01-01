import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { cubeLabels, qaDesk } from "../seeds/demo/qa.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { listInvited, openConcession, signConceded } from "../src/server/modules/qa/consultant.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { pool } from "../src/server/modules/ctr/jmsPool.js";
import { outstanding } from "../src/server/modules/ctr/financeLedger.js";
import { addAction, endAction } from "../src/server/modules/qa/capa.js";
import { elementClearance } from "../src/server/modules/qa/clearance.js";
import { decide } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { costChoices, saveCost } from "../src/server/modules/qa/ncrCost.js";
import { addComment, draftNcr, getNcr, heldLines, listBackcharges, listNcrs, openNcr } from "../src/server/modules/qa/ncrs.js";
import { decideNcr, planRepair, rectify, sendClosure, signConcession } from "../src/server/modules/qa/ncrWork.js";
import { optionOf, putSettings } from "../src/server/modules/qa/options.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { qaScope } from "../src/server/modules/qa/service.js";
import { castCubes, enterCubeResult, orderTest } from "../src/server/modules/qa/tests.js";
import { transaction } from "../src/server/platform/db/index.js";
const store = mkdtempDisposableSync("/tmp/ncr-");
test.after(() => store.remove());
const deps = withQa(withCtr(withSite(withEngg({ ...base, config: { ...base.config, fileRoot: store.path }, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  ncr = (reference) => one("SELECT * FROM qa_ncrs WHERE reference=?", reference),
  byId = (id) => one("SELECT * FROM qa_ncrs WHERE id=?", id),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  undone = (fn) => {
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
    }
  },
  inside = (fn) => undone(() => (db.isTransaction ? fn() : transaction(db, fn))),
  fails = (fn, status, message) => assert.throws(() => undone(fn), { status, ...(message && { message }) }),
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } };
let desk, shot = 0;
const photos = (who, project, n = 1) =>
    Array.from({ length: n }, () => desk.photo(who, project, "ncr-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  version = (table, id) => one(`SELECT version v FROM ${table} WHERE id=?`, id).v,
  step = (fn, who, id, body = {}) => call(fn, who, { version: byId(id).version, ...body }, { id }),
  option = (project, k, value) =>
    call(putSettings, project === lake ? "ramesh.p" : "venkat.s", { key: k, projectId: project, value, reason: "For this test" }),
  // A new place with one step of the plan, asked for by the site.
  ask = (project, itp, no, location, more = {}) => {
    const plan = one("SELECT id FROM qa_itps WHERE project_id=? AND reference=?", project, itp).id,
      qce = project === lake ? "sunitha.k" : "rajesh.v", se = project === lake ? "kiran.j" : "gopal.k",
      [pointId] = call(planPoints, qce, { itpId: plan, location, steps: [{ no }], ...more.plan });
    return call(raiseRequest, se, { projectId: project, pointId, requestedFor: later(6), photoIds: photos(se, project, 2), ...more.ask });
  },
  look = (who, id, bad = null) => {
    const project = one("SELECT project_id p FROM qa_inspection_requests WHERE id=?", id).p,
      x = call(startInspection, who, {}, { id });
    if (x.lines.length)
      call(saveAnswers, who, {
        version: x.version,
        answers: x.lines.map((l, i) => ({
          key: l.key,
          answer: bad && i === 0 ? "NOT_OK" : "OK",
          ...(bad && i === 0 && { note: bad }),
          ...(l.kind === "VALUE" && { valueMilli: l.most }),
          ...((l.photo || (bad && i === 0)) && { photoIds: photos(who, project, 1) }),
        })),
      }, { id: x.id });
    return call(decide, who, {
      version: version("qa_inspection_requests", id),
      place: place[project],
      photoIds: photos(who, project, 3),
      ...(bad ? { result: "REJECTED", reasonCode: "OTHER", remark: bad, next: "NCR", severity: "MAJOR" } : { result: "APPROVED" }),
    }, { id });
  };
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = qaDesk(db, { ...deps.config });
});

test("the register of 18 Dec 2026, by project, list, severity, firm and month", () => {
  const list = (who, q = {}) => call(listNcrs, who, { projectId: "all", ...q }),
    rows = list("murali.d").rows,
    say = (r) => [r.reference, r.whose, r.severity, r.disposition, r.costOwner, r.costPaise, r.stateWord, r.daysOpen, r.waitingWith];
  assert.deepEqual(rows.map(say), [
    ["NCR-0022", "Krishna Piling", "MAJOR", "REWORK", "SUBCONTRACTOR", 0, "Closure being checked", 1, ["Murali D"]],
    ["NCR-0020", rows[1].whose, "MAJOR", null, "PLANT", null, "Open", 3, []],
    ["NCR-0019", "Bhavani Constructions", "MAJOR", "REPAIR", "SUBCONTRACTOR", 1860000, "Closure being checked", 9, ["Murali D"]],
  ]);
  assert.equal(rows[1].whose, one("SELECT name FROM rmc_plants WHERE project_id=?", bridge).name);
  assert.deepEqual({ ...list("murali.d").counts }, { all: 3, open: 1, rectified: 0, review: 2, closed: 0, mine: 2 });
  assert.deepEqual(list("murali.d", { list: "mine" }).rows.map((r) => r.reference), ["NCR-0022", "NCR-0019"]);
  const firm = list("murali.d").firms.find((f) => f.name === "Krishna Piling").id;
  assert.deepEqual(list("murali.d", { subcontractorId: firm }).rows.map((r) => r.reference), ["NCR-0022"]);
  assert.equal(list("murali.d", { severity: "MINOR" }).total, 0);
  assert.equal(list("murali.d", { month: "2026-11" }).total, 0);
  assert.equal(list("murali.d", { q: "honeycomb" }).total, 1);
  // The Site Engineer of Lakeview sees the own project, and no money.
  const own = list("kiran.j").rows;
  assert.deepEqual(own.map((r) => r.reference), ["NCR-0019"]);
  assert.ok(!("costPaise" in own[0]));
  fails(() => list("kiran.j", { projectId: bridge }), 403);
  fails(() => list("murali.d", { list: "nope" }), 422, "Choose a list");
});

test("the page: what was found, the cost with its rates, the debit note and the tests", () => {
  const page = (who, reference) => call(getNcr, who, {}, { id: ncr(reference).id }),
    a = page("murali.d", "NCR-0019");
  assert.deepEqual(a.cost.lines.map((l) => [l.label, l.quantityMilli, l.unit, l.ratePaise, l.rateSource, l.amountPaise]), [
    ["Mason · Skilled", 16000, "man-day", 95000, "Approved wage rate", 1520000],
    ["Cement OPC 53 grade", 500, "t", 624000, "Average rate of the store", 312000],
    ["M-sand", 250, "m³", 112000, "Average rate of the store", 28000],
  ]);
  assert.deepEqual([a.cost.totalPaise, a.cost.debitNote.reference, a.cost.debitNote.status, a.cost.debitNote.amountPaise], [1860000, "SDN-0003", "Draft", 1860000]);
  assert.equal(ncr("NCR-0019").debit_note_id, one("SELECT id FROM ctr_debit_notes WHERE reference='SDN-0003'").id);
  assert.deepEqual([a.steps.at(-1), a.at, a.recheck.reference, a.held, a.needsManager], ["Closed", 4, "RFI-0138", [], true]);
  const b = page("murali.d", "NCR-0022");
  assert.deepEqual([b.source.request.reference, b.source.lines.map((l) => [l.key, l.valueMilli]), b.recheck.reference, b.cost.totalPaise, b.whose], ["RFI-0215", [["SEDIMENT", 150000]], "RFI-0216", 0, "Krishna Piling"]);
  assert.equal(b.drawings[0].drawingNo, "NH44-STR-PL-03");
  const c = page("murali.d", "NCR-0020");
  assert.deepEqual([c.source.test.reference, c.source.grade, c.source.meanMilli, c.costOwner], ["CUB-0041", "M35", 30200, "PLANT"]);
  assert.deepEqual(c.tests.map((t) => [t.reference, t.amountPaise, t.dueOn]), [["TRQ-0031", 2400000, "2026-12-22"]]);
  // Without the right to the cost: what was used, and no rate and no amount anywhere.
  const seen = JSON.stringify(page("kiran.j", "NCR-0019"));
  assert.ok(!/Paise/.test(seen) && seen.includes("Mason"));
  fails(() => page("kiran.j", "NCR-0022"), 404);
});

test("raised from a rejected request, every field is copied, once", () => {
  inside(() => {
    option(lake, "qa.opt.ncr_on_reject", "NEVER");
    const item = one("SELECT i.id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.reference='WOP-0001' ORDER BY i.position LIMIT 1").id,
      activityId = ncr("NCR-0019").activity_id,
      r = ask(lake, "ITP-RCC-01", 2, "Tower B, slab 30", { plan: { activityId }, ask: { workOrderItemId: item } });
    look("sunitha.k", r.id, "Laps are 450 mm, 600 mm asked");
    assert.equal(one("SELECT ncr_id FROM qa_request_decisions WHERE request_id=?", r.id).ncr_id, null);
    const from = { projectId: lake, originKind: "INSPECTION", originId: r.id },
      form = call(draftNcr, "sunitha.k", from);
    assert.ok(form.sources.some((x) => x.id === r.id));
    assert.deepEqual([form.source.location, form.source.defect, form.source.lines.length], ["Tower B, slab 30", "Laps are 450 mm, 600 mm asked", 1]);
    fails(() => call(draftNcr, "raju.b", from), 403);
    const made = call(openNcr, "sunitha.k", { ...from, severity: "CRITICAL", photoIds: photos("sunitha.k", lake, 2), location: "Somewhere else" }),
      n = byId(made.id),
      row = one("SELECT * FROM qa_inspection_requests WHERE id=?", r.id);
    for (const k of ["project_id", "wbs_code", "budget_line_id", "activity_id", "location", "drawing_refs_json"]) assert.equal(n[k], row[k], k);
    assert.deepEqual(
      [n.ctr_wo_item_id, n.work_order_id, n.responsible_type, n.cost_owner, n.severity, n.defect, n.origin_id],
      [item, one("SELECT work_order_id w FROM ctr_work_order_items WHERE id=?", item).w, "SUBCONTRACTOR", "SUBCONTRACTOR", "CRITICAL", "Laps are 450 mm, 600 mm asked", r.id],
    );
    const page = call(getNcr, "sunitha.k", {}, { id: n.id });
    assert.deepEqual([page.source.request.reference, page.source.lines.map((l) => [l.answer, l.note]), page.source.photoIds.length, page.photoIds.found.length], [row.reference, [["NOT_OK", "Laps are 450 mm, 600 mm asked"]], 3, 2]);
    // The same rejection never gives a second one.
    fails(() => call(openNcr, "sunitha.k", { ...from, severity: "MINOR" }), 409, "This request has no rejection without an NCR");
    fails(() => call(openNcr, "rajesh.v", from), 403);
  });
  // What a person saw: the place is needed, and the subcontractor must work here.
  const own = { projectId: lake, kind: "WORKMANSHIP", severity: "MINOR", defect: "Edge broken", location: "Tower B, slab 12" };
  inside(() => {
    const made = call(openNcr, "kiran.j", { ...own, originKind: "CLIENT" });
    assert.deepEqual([byId(made.id).origin_kind, byId(made.id).responsible_type, byId(made.id).cost_owner], ["CLIENT", "OURS", "OURS"]);
  });
  fails(() => call(openNcr, "kiran.j", { ...own, location: "" }), 422, "Name the place");
  fails(() => call(openNcr, "kiran.j", { ...own, severity: "HUGE" }), 422, "Choose the severity");
  fails(() => call(openNcr, "kiran.j", { ...own, originKind: "NOBODY" }), 422);
  fails(() => call(openNcr, "kiran.j", { ...own, subcontractorId: one("SELECT subcontractor_id s FROM ctr_work_orders WHERE reference='WOP-0002'").s }), 422, "Choose a subcontractor of this project");
});

test("a failed cube of our concrete is the cost of the plant", () => {
  inside(() => {
    option(bridge, "qa.opt.auto_ncr_on_test_fail", false);
    const plantId = one("SELECT id FROM rmc_plants WHERE project_id=?", bridge).id,
      pc = one("SELECT * FROM qa_pour_cards WHERE reference='PC-0047'"),
      ticket = one("SELECT * FROM rmc_tickets WHERE pour_id=? AND state='RECEIVED' ORDER BY source_code LIMIT 1", pc.rmc_requisition_id),
      cast = call(castCubes, "yusuf.m", { projectId: bridge, pourCardId: pc.id, ticketId: ticket.id, castAt: later(0) }),
      t = cast.tests.find((x) => x.ageDays === 28);
    advance(28 * 86400000);
    const machine = one("SELECT id FROM qa_lab_equipment WHERE reference='CTM-2'").id;
    db.prepare("UPDATE qa_lab_equipment SET valid_to='2027-12-31' WHERE id=?").run(machine);
    const r = call(enterCubeResult, "yusuf.m", { version: t.version, strengthsMilli: [29000, 29500, 30000], testedOn: "2027-01-15", equipmentId: machine, labels: cubeLabels(desk.s, t.id) }, { id: t.id });
    assert.equal(r.tests.find((x) => x.ageDays === 28).ncrId, null);
    const from = { projectId: bridge, originKind: "TEST", originId: t.id },
      made = call(openNcr, "rajesh.v", { ...from, severity: "MAJOR", defect: "28-day cubes below the limit" }),
      n = byId(made.id),
      page = call(getNcr, "murali.d", {}, { id: n.id });
    assert.deepEqual([n.cost_owner, n.responsible_type, n.responsible_plant_id, n.wbs_code, n.activity_id, n.kind], ["PLANT", "PLANT", plantId, pc.wbs_code, pc.activity_id, "MATERIAL"]);
    assert.deepEqual([page.source.pourCard.reference, page.source.elements, page.source.grade, page.source.ticket.number, page.source.meanMilli], ["PC-0047", [pc.element], "M35", ticket.number, 29500]);
    assert.equal(one("SELECT ncr_id FROM qa_cube_tests WHERE id=?", t.id).ncr_id, n.id);
    fails(() => call(openNcr, "rajesh.v", from), 409, "This test has an NCR already");
    advance(-28 * 86400000);
  });
  const good = one("SELECT t.id,t.project_id p FROM qa_cube_tests t WHERE t.passed IS NOT 0 LIMIT 1");
  fails(() => call(openNcr, good.p === lake ? "sunitha.k" : "rajesh.v", { projectId: good.p, originKind: "TEST", originId: good.id, defect: "Weak" }), 409, "This test did not fail");
});

const open = (more = {}) => {
  const item = one("SELECT i.id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.reference='WOP-0001' ORDER BY i.position LIMIT 1").id;
  return call(openNcr, "sunitha.k", { projectId: lake, kind: "WORKMANSHIP", severity: "MAJOR", defect: "Cold joint", location: "Tower B, slab 31", wbsCode: lake + ".03.004", workOrderItemId: item, ...more }).id;
};
test("the cost is priced from the masters, and a back-charge makes one draft debit note", () => {
  inside(() => {
    const id = open(),
      notes = () => all("SELECT reference,state,amount_paise FROM ctr_debit_notes WHERE source_id=?", id),
      cement = one("SELECT id FROM mdm_items WHERE code='CEM-00019'").id,
      cost = (who, body) => step(saveCost, who, id, body);
    step(planRepair, "murali.d", id, { disposition: "REPAIR", plan: "Chip and grout", planBy: "Our masons", dueOn: "2026-12-20" });
    assert.deepEqual([byId(id).plan, byId(id).plan_due_on, byId(id).status], ["Chip and grout", "2026-12-20", "OPEN"]);
    fails(() => step(planRepair, "murali.d", id, { disposition: "REPAIR", costPaise: 500 }), 422, "Enter the cost by its lines");
    fails(() => step(planRepair, "sunitha.k", id, { disposition: "REPAIR" }), 403);
    fails(() => cost("ramesh.p", {}), 403);
    fails(() => cost("kiran.j", { labour: [{ trade: "Mason", daysMilli: 0 }] }), 422, "Enter the quantity");
    fails(() => cost("kiran.j", { material: [{ itemId: "nothing", quantityMilli: 1000 }] }), 422);
    fails(() => cost("kiran.j", { machine: [{ machineId: one("SELECT id FROM plant_machines WHERE project_id=?", bridge).id, daysMilli: 1000 }] }), 422, "Choose a machine of this project");
    fails(() => cost("kiran.j", { test: [{ testRequestId: one("SELECT id FROM qa_test_requests WHERE reference='TRQ-0031'").id }] }), 422, "Choose a test that was ordered for this NCR");
    fails(() => cost("kiran.j", { labour: [{ trade: "Mason", daysMilli: 1000 }, { trade: "mason", daysMilli: 2000 }] }), 422);
    // A typed rate is not read, and the person who enters the quantities sees no money.
    const seen = cost("kiran.j", { labour: [{ trade: "Mason", skill: "Skilled", daysMilli: 1500, ratePaise: 1 }], material: [{ itemId: cement, quantityMilli: 50 }] });
    assert.ok(!/Paise/.test(JSON.stringify(seen)));
    assert.equal(byId(id).rectification_paise, 1.5 * 95000 + 0.05 * 624000);
    assert.deepEqual(notes().map((n) => [n.state, n.amount_paise]), [["DRAFT", 173700]]);
    // The same list again, or another one: the one draft follows, and no second note.
    cost("kiran.j", { labour: [{ trade: "Mason", skill: "Skilled", daysMilli: 2000 }] });
    assert.deepEqual(notes().map((n) => [n.state, n.amount_paise]), [["DRAFT", 190000]]);
    assert.equal(all("SELECT 1 FROM qa_ncr_costs WHERE ncr_id=? AND deleted_at IS NULL", id).length, 1);
    assert.deepEqual(
      call(listBackcharges, "murali.d", { projectId: lake, status: "PENDING" }).rows.find((n) => n.id === id).backchargePaise,
      190000,
    );
    // A test of a laboratory comes with its order.
    const t = call(orderTest, "murali.d", { projectId: lake, title: "Core", kind: "CORE", samples: 1, ncrId: id, amountPaise: 600000, dueOn: "2026-12-22" });
    assert.deepEqual(call(costChoices, "kiran.j", {}, { id }).tests.map((x) => x.reference), [t.reference]);
    cost("kiran.j", { labour: [{ trade: "Mason", skill: "Skilled", daysMilli: 2000 }], test: [{ testRequestId: t.id }] });
    assert.equal(byId(id).rectification_paise, 790000);
    // While a draft note stands the payer and a zero cost are refused; once sent, the cost stands.
    fails(() => step(planRepair, "murali.d", id, { costOwner: "OURS" }), 409, "Cancel the draft debit note first");
    fails(() => cost("kiran.j", {}), 409, "Cancel the draft debit note first");
    db.prepare("UPDATE ctr_debit_notes SET state='SENT',answer='DISPUTED' WHERE source_id=?").run(id);
    fails(() => cost("kiran.j", { labour: [{ trade: "Mason", daysMilli: 1000 }] }), 409);
    const page = call(getNcr, "murali.d", {}, { id });
    assert.deepEqual([page.cost.debitNote.status, page.cost.canChange], ["Disputed", false]);
  });
  // Our own work: nobody is charged back.
  inside(() => {
    const id = open({ workOrderItemId: undefined });
    step(planRepair, "murali.d", id, { disposition: "REPAIR" });
    step(saveCost, "kiran.j", id, { labour: [{ trade: "Mason", daysMilli: 1000 }] });
    fails(() => step(planRepair, "murali.d", id, { costOwner: "SUBCONTRACTOR" }), 422, "This work has no subcontractor. Choose another one who pays");
    assert.equal(all("SELECT 1 FROM ctr_debit_notes WHERE source_id=?", id).length, 0);
  });
});

test("a line without an approved rate has no amount and stops the closure until there is one", () => {
  inside(() => {
    const id = open({ workOrderItemId: undefined, severity: "MINOR" });
    step(planRepair, "murali.d", id, { disposition: "REPAIR", costCode: "LAB-SKL" });
    step(saveCost, "kiran.j", id, { labour: [{ trade: "Diver", daysMilli: 1000 }, { trade: "Mason", daysMilli: 1000 }] });
    const page = call(getNcr, "murali.d", {}, { id });
    assert.deepEqual([page.cost.missing, page.cost.totalPaise, page.cost.lines.map((l) => l.noRate)], [1, 95000, [true, false]]);
    step(rectify, "kiran.j", id, { words: "Done", photoIds: photos("kiran.j", lake) });
    advance(60000);
    const again = ask(lake, "ITP-RCC-01", 7, "Tower B, slab 31", { plan: { wbsCode: lake + ".03.004" } });
    look("sunitha.k", again.id);
    fails(() => step(sendClosure, "sunitha.k", id, { reinspectionId: again.id }), 422, "No approved rate: Diver");
  });
});

test("the steps: decision, repair with photos, re-inspection, actions, Quality Manager and Project Manager", () => {
  inside(() => {
    const id = open(), end = (who, action = "approve", comment) => call(decideNcr, who, { action, comment }, { id });
    fails(() => step(rectify, "kiran.j", id, { words: "Done", photoIds: photos("kiran.j", lake) }), 409, "The Quality Manager first decides what is done");
    step(planRepair, "murali.d", id, { disposition: "REWORK" });
    fails(() => step(rectify, "kiran.j", id, { words: "Done" }), 422, "Add a photo of the repaired work");
    fails(() => call(rectify, "kiran.j", { version: 1, words: "Done" }, { id }), 409);
    step(rectify, "kiran.j", id, { words: "Joint cut and cast again", photoIds: photos("kiran.j", lake, 2) });
    advance(60000);
    // The first check fails: the site repairs again, and the older approval would not count.
    const early = ask(lake, "ITP-RCC-01", 7, "Tower B, slab 31 east", { plan: { wbsCode: lake + ".03.004" } });
    look("sunitha.k", early.id);
    advance(60000);
    step(rectify, "kiran.j", id, { words: "Cut deeper and cast again", photoIds: photos("kiran.j", lake) });
    assert.equal(JSON.parse(byId(id).repair_photo_ids_json).length, 3);
    fails(() => step(sendClosure, "sunitha.k", id, { reinspectionId: early.id }), 422, "Choose the approved request that checked the repair");
    advance(60000);
    const again = ask(lake, "ITP-RCC-01", 7, "Tower B, slab 31", { plan: { wbsCode: lake + ".03.004" } });
    fails(() => step(sendClosure, "sunitha.k", id, { reinspectionId: again.id }), 422, "Choose the approved request that checked the repair");
    look("sunitha.k", again.id);
    assert.deepEqual(call(getNcr, "sunitha.k", {}, { id }).rechecks.map((x) => x.id), [again.id]);
    // The Site Engineer does not verify the own repair.
    fails(() => step(sendClosure, "kiran.j", id, { reinspectionId: again.id }), 403);
    // A Major one waits for its corrective actions, a preventive one does not hold it.
    const me = actor("kiran.j").userId,
      add = (kind, dueOn) => call(addAction, "sunitha.k", { kind, action: kind + " work", ownerId: me, dueOn }, { id }).actions.at(-1);
    fails(() => call(addAction, "sunitha.k", { kind: "CORRECTIVE", action: "Train", ownerId: actor("gopal.k").userId, dueOn: "2026-12-20" }, { id }), 422, "Choose a person of this project");
    add("PREVENTIVE", "2026-12-30");
    add("CORRECTIVE", "2026-12-17");
    const todo = call(getNcr, "kiran.j", {}, { id }).actions.find((a) => a.kind === "CORRECTIVE");
    assert.deepEqual([todo.late, todo.canEnd, todo.owner], [true, true, "Kiran J"]);
    fails(() => step(sendClosure, "sunitha.k", id, { reinspectionId: again.id }), 409, "A corrective action is open: CORRECTIVE work");
    fails(() => call(endAction, "sunitha.k", { version: 1, evidence: "Done" }, { id: todo.id }), 403);
    fails(() => call(endAction, "kiran.j", { version: 1 }, { id: todo.id }), 422, "Write what was done");
    call(endAction, "kiran.j", { version: 1, evidence: "The gang is trained", photoIds: photos("kiran.j", lake) }, { id: todo.id });
    step(sendClosure, "sunitha.k", id, { reinspectionId: again.id });
    fails(() => end("ramesh.p"), 403);
    fails(() => call(decideNcr, "murali.d", { action: "approve", offline: { madeAt: later(0) } }, { id }), 409, "Decisions are made online, as per the protocol");
    // An action that is added while the closure waits holds it again.
    undone(() => {
      add("CORRECTIVE", "2026-12-20");
      fails(() => end("murali.d"), 409);
    });
    end("murali.d");
    assert.equal(byId(id).status, "CLOSURE_REVIEW");
    assert.deepEqual(call(getNcr, "ramesh.p", {}, { id }).waitingWith, ["Ramesh P"]);
    end("ramesh.p", "return", "Show the joint from below");
    assert.deepEqual([byId(id).status, byId(id).sent_back], ["RECTIFIED", "Show the joint from below"]);
    step(sendClosure, "sunitha.k", id);
    end("murali.d");
    end("ramesh.p");
    const done = byId(id);
    assert.deepEqual([done.status, done.verified_by, !!done.closed_at], ["CLOSED", actor("ramesh.p").userId, true]);
    fails(() => step(saveCost, "kiran.j", id, {}), 409, "This NCR is closed");
    call(addComment, "kiran.j", { words: "Photos are in the file" }, { id });
    assert.deepEqual(call(getNcr, "kiran.j", {}, { id }).comments.map((c) => [c.by, c.words]), [["Kiran J", "Photos are in the file"]]);
  });
});

test("each owner of the cost posts once on the closure", () => {
  const posted = (reference) => all("SELECT event_name e,amount_paise a,wbs_code w,cost_code c FROM core_posting_queue WHERE doc_no=? AND module='qa' ORDER BY rowid", reference).map((x) => [x.e, x.a, x.w, x.c]),
    close = (id) => {
      step(rectify, "kiran.j", id, { words: "Done", photoIds: photos("kiran.j", lake) });
      advance(60000);
      const again = ask(lake, "ITP-RCC-01", 7, "Tower B, slab " + (40 + ++shot), { plan: { wbsCode: lake + ".03.004" } });
      look("sunitha.k", again.id);
      const k = key();
      call(sendClosure, "sunitha.k", { reinspectionId: again.id }, { id }, k);
      call(decideNcr, "murali.d", { action: "approve" }, { id });
      assert.equal(byId(id).status, "CLOSED");
      fails(() => call(decideNcr, "murali.d", { action: "approve" }, { id }), 409);
    };
  for (const [owner, event, wbs] of [
    ["OURS", "qa.post.ncr_rework_cost", lake + ".03.004"],
    ["PLANT", "qa.post.plant_concrete_rejection", null],
    ["SUPPLIER", "qa.post.supplier_rejection", lake + ".03.004"],
  ])
    inside(() => {
      const id = open({ workOrderItemId: undefined, severity: "MINOR" });
      step(planRepair, "murali.d", id, { disposition: "REPAIR", costOwner: owner, costCode: "LAB-SKL" });
      step(saveCost, "kiran.j", id, { labour: [{ trade: "Mason", daysMilli: 1000 }] });
      close(id);
      assert.deepEqual(posted(byId(id).reference), [[event, 95000, wbs, owner === "OURS" ? "LAB-SKL" : null]]);
      assert.equal(byId(id).posted_cost_paise, owner === "OURS" ? 95000 : null);
    });
  // The recovery posts with the debit note. Here it is a memo that names it.
  inside(() => {
    const id = open({ severity: "MINOR" });
    step(planRepair, "murali.d", id, { disposition: "REPAIR" });
    step(saveCost, "kiran.j", id, { labour: [{ trade: "Mason", daysMilli: 1000 }] });
    close(id);
    assert.deepEqual(posted(byId(id).reference).map((x) => x.slice(0, 2)), [["qa.post.ncr_backcharge", 95000]]);
    const sent = JSON.parse(one("SELECT payload FROM wf_outbox WHERE event='qa.post.ncr_backcharge' ORDER BY rowid DESC LIMIT 1").payload);
    assert.deepEqual([sent.memo, sent.debitNote], [true, byId(id).debit_note_id]);
  });
});

test("use as it is: the Project Manager agrees, and the client's consultant signs for a structural element", () => {
  const ask = (id, more) => step(planRepair, "murali.d", id, { disposition: "USE_AS_IS", reason: "The cores are above the limit", ...more }),
    end = (who, id, action = "approve", comment) => call(decideNcr, who, { action, comment }, { id });
  inside(() => {
    const id = open();
    fails(() => step(planRepair, "murali.d", id, { disposition: "USE_AS_IS" }), 422, "Give the reason in 10 letters or more");
    fails(() => step(planRepair, "murali.d", id, { disposition: "REPAIR", reducedRatePaise: 100 }), 422, "A lower rate goes with a concession only");
    ask(id, { reducedRatePaise: 40000 });
    assert.equal(byId(id).status, "CONCESSION_REVIEW");
    fails(() => end("murali.d", id), 403);
    end("ramesh.p", id, "return", "Show me the core report");
    assert.deepEqual([byId(id).status, byId(id).sent_back], ["OPEN", "Show me the core report"]);
    ask(id, { reducedRatePaise: 40000 });
    end("ramesh.p", id);
    const row = byId(id), page = call(getNcr, "ramesh.p", {}, { id });
    assert.deepEqual([row.status, row.reduced_rate_paise, page.steps, page.at], ["CONCESSION_APPROVED", 40000, ["NCR raised", "Decision", "Concession", "Closed"], 4]);
    assert.ok(all("SELECT 1 FROM wf_outbox WHERE event='qa.ncr.concession_approved' AND payload LIKE ?", "%" + row.reference + "%").length === 1);
  });
  // Our own cost needs its place in the budget here too, and posts once with the last word.
  inside(() => {
    const id = open({ workOrderItemId: undefined, wbsCode: undefined });
    step(planRepair, "murali.d", id, { disposition: "REPAIR" });
    step(saveCost, "kiran.j", id, { labour: [{ trade: "Mason", daysMilli: 1000 }] });
    fails(() => ask(id), 422, "Choose the WBS code and the cost code of the repair");
    step(saveCost, "kiran.j", id, {});
    ask(id);
    end("ramesh.p", id);
    assert.deepEqual([byId(id).status, all("SELECT 1 FROM core_posting_queue WHERE doc_no=?", byId(id).reference).length], ["CONCESSION_APPROVED", 0]);
  });
  inside(() => {
    assert.equal(optionOf(desk.s, bridge, "qa.opt.consultant_witness"), true);
    const id = ncr("NCR-0020").id;
    ask(id, { structural: true });
    end("venkat.s", id);
    assert.deepEqual([byId(id).status, byId(id).consultant_state], ["CONCESSION_REVIEW", "INVITED"]);
    fails(() => call(signConcession, "venkat.s", {}, { id }), 403);
    assert.equal(call(signConcession, "sanjay.m", {}, { id }).status, "CONCESSION_APPROVED");
    fails(() => call(signConcession, "sanjay.m", {}, { id }), 409);
  });
  // The same on his own page: the reason and the photos, no cost, no name of a firm.
  inside(() => {
    const id = ncr("NCR-0020").id,
      list = () => call(listInvited, "sanjay.m", {}).concessions;
    assert.deepEqual(list(), []);
    fails(() => call(openConcession, "sanjay.m", {}, { id }), 404);
    ask(id, { structural: true, reducedRatePaise: 40000 });
    end("venkat.s", id);
    assert.deepEqual(list().map((x) => [x.reference, x.toSign]), [["NCR-0020", true]]);
    const page = call(openConcession, "sanjay.m", {}, { id });
    assert.equal(page.reason, "The cores are above the limit");
    assert.ok(!/paise|firm|responsible|40000/i.test(JSON.stringify(page)));
    fails(() => call(openConcession, "venkat.s", {}, { id }), 403);
    fails(() => call(signConceded, "sanjay.m", { version: page.version - 1 }, { id }), 409, "Record changed");
    const signed = call(signConceded, "sanjay.m", { version: page.version }, { id });
    assert.deepEqual([signed.toSign, signed.signedBy, byId(id).status], [false, "Sanjay M", "CONCESSION_APPROVED"]);
    fails(() => call(signConceded, "sanjay.m", { version: signed.version }, { id }), 409);
    assert.equal(list()[0].toSign, false);
  });
});

test("the measured lines of the work are held, and come free by the closure only", () => {
  inside(() => {
    seedDashboard({ ...base, config: deps.config });
    const id = ncr("NCR-0022").id,
      sheet = one("SELECT id FROM ctr_measurements WHERE reference='JMS-0003'").id,
      held = (who = "murali.d") => call(heldLines, who, {}, { id }).rows,
      free = () => all("SELECT l.id FROM ctr_measurement_lines l WHERE l.measurement_id=? AND NOT EXISTS(SELECT 1 FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED'))", sheet).length,
      end = (who) => call(decideNcr, who, { action: "approve" }, { id });
    assert.deepEqual(held().map((l) => [l.measurement, l.order, l.quantityMilli, l.amountPaise > 0]), [["JMS-0003", "WOP-0002", 96000, true], ["JMS-0003", "WOP-0002", 31000, true]]);
    assert.ok(!("amountPaise" in held("gopal.k")[0]));
    assert.equal(free(), 0);
    // JMS-0002 measures the piles of P7, and the lines of Lakeview are another work.
    assert.equal(all("SELECT DISTINCT m.reference r FROM ctr_jms_ncrs n JOIN ctr_measurement_lines l ON l.id=n.line_id JOIN ctr_measurements m ON m.id=l.measurement_id").map((x) => x.r).join(), "JMS-0003");
    assert.equal(call(listNcrs, "murali.d", { projectId: bridge }).rows.find((r) => r.id === id).held, 2);
    // Approved in Subcontracts it stands under the holds and not under what is ready.
    db.prepare("UPDATE ctr_measurements SET state='APPROVED' WHERE id=?").run(sheet);
    const q = { projectId: bridge, workOrderId: "WOP-0002" },
      of = (holds) => pool(deps, actor("mounika.s"), q, holds).rows.filter((r) => r.reference === "JMS-0003");
    assert.deepEqual([of(false).length, of(true).length, of(true)[0].holds[0].reference], [0, 2, "NCR-0022"]);
    const s = desk.s, order = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0002'");
    assert.equal(outstanding({ s, o: order, deps, actor: actor("mounika.s"), projectId: bridge }).ncr, true);
    end("murali.d");
    assert.equal(free(), 0);
    end("venkat.s");
    assert.deepEqual([ncr("NCR-0022").status, free(), held().length, of(false).length, of(true).length], ["CLOSED", 2, 0, 2, 0]);
  });
});

test("an open NCR keeps its own element from the concrete and no other one", () => {
  inside(() => {
    const wbsCode = lake + ".03.004", location = "Tower B · Columns, level 21", elements = ["C1", "C2", "C3"],
      r = ask(lake, "ITP-RCC-01", 2, location, { plan: { wbsCode, steps: [{ no: 2, title: "Level 21 steel", elements }] }, ask: { elements } }),
      x = call(startInspection, "sunitha.k", {}, { id: r.id });
    call(saveAnswers, "sunitha.k", { version: x.version, answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.photo && { photoIds: photos("sunitha.k", lake) }) })) }, { id: x.id });
    const judge = (elements, more) => call(decide, "sunitha.k", { version: version("qa_inspection_requests", r.id), elements, place: place[lake], photoIds: photos("sunitha.k", lake, 3), ...more }, { id: r.id });
    judge(["C1"], { result: "APPROVED" });
    const again = call(startInspection, "sunitha.k", {}, { id: r.id });
    call(saveAnswers, "sunitha.k", { version: again.version, answers: again.lines.map((l, i) => ({ key: l.key, answer: i ? "OK" : "NOT_OK", photoIds: photos("sunitha.k", lake) })) }, { id: again.id });
    judge(["C2"], { result: "REJECTED", reasonCode: "SPACING", remark: "C2 has one bar too few", next: "NCR" });
    const g = qaScope(deps, actor("sunitha.k"), lake, "qa.inspection_request.view", "ff.qa.p2003"),
      revisionId = JSON.parse(one("SELECT drawing_refs_json d FROM qa_inspection_requests WHERE id=?", r.id).d)[0]?.revisionId ?? null,
      now = elementClearance(g, { item: { wbs_code: wbsCode, location, activity_id: null }, lines: elements.map((c) => ({ key: c, elementCode: c, revisionId })) });
    const made = one("SELECT * FROM qa_ncrs ORDER BY rowid DESC LIMIT 1");
    assert.deepEqual([now.get("C2").cleared, now.get("C2").ncr, now.get("C2").responsible], [false, made.reference, made.reference]);
    assert.deepEqual([now.get("C1").cleared, now.get("C1").ncr, now.get("C3").ncr], [true, undefined, undefined]);
  });
});

test("the routes answer with their rights", async () => {
  const murali = await login("murali.d"), kiran = await login("kiran.j"), raju = await login("raju.b"), sanjay = await login("sanjay.m"),
    id = ncr("NCR-0019").id, q = "?projectId=" + lake;
  for (const path of ["qa/ncrs", "qa/ncrs/draft", "qa/ncrs/backcharges", "qa/ncrs/" + id, "qa/ncrs/" + id + "/held-lines"]) {
    await murali(path + q);
    await raju(path + q, "GET", undefined, 403);
  }
  await raju("qa/ncrs", "POST", { projectId: lake }, 403);
  await sanjay("qa/ncrs/" + id, "GET", undefined, 403);
  await kiran("qa/ncrs/" + ncr("NCR-0022").id, "GET", undefined, 404);
  await kiran("qa/ncrs/" + id + "/repair", "POST", {}, 403);
  await kiran("qa/ncrs/" + id + "/submit", "POST", {}, 403);
  await kiran("qa/ncrs/" + id + "/cost", "PUT", { version: ncr("NCR-0019").version }, 409);
  assert.ok(!/Paise/.test(JSON.stringify(await kiran("qa/ncrs/backcharges" + q))));
  const note = (await murali("qa/ncrs/" + id)).cost.debitNote;
  const qs = await login("pavan.r");
  assert.equal((await qs("ctr/debit-notes/" + note.id)).source?.reference ?? "NCR-0019", "NCR-0019");
});
