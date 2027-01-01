// ERP-106: the QC portal, the hand-over of inspections and the client's consultant. The
// demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, client, clock, messages, password, server } from "./helpers/auth.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { registry } from "../src/server/modules/registry.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { listInvited, openInvited, signRequest } from "../src/server/modules/qa/consultant.js";
import { giveOver, takeBack } from "../src/server/modules/qa/handovers.js";
import { decide, witness } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { getPortal, putOrder } from "../src/server/modules/qa/portal.js";
import { listRequests } from "../src/server/modules/qa/requestList.js";
import { getRequest } from "../src/server/modules/qa/requestPage.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { transaction } from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
const deps = withQa(withCtr(withSite(withEngg({ ...base, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  row = (id) => s.find("qa_inspection_requests", id),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body ?? {} }, k),
  portal = (who, projectId, more = {}) => call(getPortal, who, { projectId, ...more }),
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  undone = (fn) => {
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
    }
  },
  inside = (fn) => undone(() => (db.isTransaction ? fn() : transaction(db, fn))),
  fails = (fn, status, message) => assert.throws(() => undone(fn), { status, ...(message && { message }) });
let desk, shot = 0;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "portal-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  raise = (who, body) =>
    call(raiseRequest, who, { projectId: lake, requestedFor: later(5), photoIds: photos(who, body.projectId ?? lake, 2), ...body }),
  plan = (who, projectId, location, steps) =>
    call(planPoints, who, {
      itpId: one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", projectId).id,
      wbsCode: projectId === lake ? lake + ".03.004" : one("SELECT wbs_code FROM qa_planned_points WHERE project_id=? AND title='Pile cap P7 reinforcement'", bridge).wbs_code,
      location,
      steps,
    }),
  judge = (who, id, more = {}) => {
    const x = call(startInspection, who, {}, { id }),
      projectId = row(id).project_id;
    if (x.lines.length)
      call(saveAnswers, who, {
        version: x.version,
        answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.kind === "VALUE" && { valueMilli: l.most }), ...(l.photo && { photoIds: photos(who, projectId, 1) }) })),
      }, { id: x.id });
    return call(decide, who, { version: row(id).version, result: "APPROVED", place: place[projectId], photoIds: photos(who, projectId, 3), ...more }, { id });
  },
  option = (projectId, name, value) =>
    call(putSettings, projectId === lake ? "ramesh.p" : "venkat.s", { key: name, projectId, value, reason: "For this test" }),
  // A hold point of NH-44 that asks for the client, raised and approved by us.
  hold = (place = "Pier P9, pile cap", more = {}) => {
    const [id] = plan("rajesh.v", bridge, place, [{ no: 2, title: place + " reinforcement", elements: ["E1", "E2"] }]),
      made = raise("gopal.k", { projectId: bridge, pointId: id, ...more });
    assert.equal(made.consultantState, "INVITED");
    return made.id;
  },
  sign = (id, body, who = "sanjay.m") =>
    call(signRequest, who, { version: row(id).version, designation: "Resident Engineer", organisation: "Kurnool Highway Consultants", place: place[bridge], ...body }, { id }),
  brief = (r) => [r.reference, r.kind, r.at ? new Date(Date.parse(r.at) + 19800000).toISOString().slice(11, 16) : null, r.after, r.action];
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = qaDesk(db, { mode: "test", demo: true });
});

test("the demo of both projects: the day in time order, what comes, and the month", () => {
  const d = portal("sunitha.k", lake);
  assert.deepEqual(d.tiles, { inspect: 1, pours: 1, cubes: { sets: 7, on: "2026-12-21" }, ncrs: 0 });
  // NCR-0019 is with the Quality Manager and stays off this list.
  assert.deepEqual(d.today.map(brief), [
    ["RFI-0144", "INSPECT", "12:00", null, "Inspect"],
    ["PC-0053", "CHECK", null, "RFI-0144", "Check"],
  ]);
  const [rfi] = d.today;
  assert.deepEqual([rfi.by, rfi.place, rfi.state, rfi.with, rfi.link.path, d.today[1].samePlace], ["Raju B", "Tower B · Columns, level 12", "SUBMITTED", ["Sunitha K"], "/qa/inspection-requests/inspect", true]);
  assert.deepEqual(d.coming.points.map((p) => [p.on, p.title]), [["2026-12-21", "Slab 14 embedments"], ["2026-12-21", "Slab 14 reinforcement"]]);
  assert.deepEqual(d.coming.pours.map((p) => [p.on, p.reference]), [["2026-12-20", "PC-0053"], ["2026-12-22", "PC-0052"]]);
  assert.deepEqual(d.coming.tests.map((x) => [x.on, x.reference, x.sets]), [["2026-12-21", "PC-0051", 7]]);
  assert.deepEqual([d.month.decided, d.month.passBp, d.month.own], [8, 8750, true]);
  assert.deepEqual(d.activities.map((a) => [a.location, a.cleared, a.required, a.waiting, a.requests.map((r) => r.reference)]), [["Tower B · Columns, level 12", 1, 4, 1, ["RFI-0144"]]]);
  const x = portal("rajesh.v", bridge);
  assert.deepEqual(brief(x.today[0]), ["PC-0047", "POUR", "05:30", null, "Cubes"]);
  assert.deepEqual(x.today[0].cubeSets, { taken: 3, planned: 6 });
  assert.deepEqual(x.coming.points.map((p) => [p.on, p.title, p.witness]), [["2026-12-21", "Pile cap P8 reinforcement", true]]);
  assert.deepEqual(x.coming.tests.map((t) => [t.on, t.reference, t.sets]), [["2026-12-25", "PC-0047", 3]]);
  // The Quality Manager has the closure of the NCR and sees the team's requests.
  const m = portal("murali.d", lake);
  assert.deepEqual([m.tiles.ncrs, m.today.at(-1).reference, m.today[0].action, m.month.own], [1, "NCR-0019", null, false]);
});

test("one list in time and place order, with tests, held material and the decided ones", () => {
  inside(() => {
    const at = later(4.5),
      pointsOf = (level) => plan("sunitha.k", lake, "Tower B · Columns, level " + level, [{ no: 2, title: "Level " + level + " steel", elements: ["C1", "C2"] }])[0],
      // Raised out of order; level 9 stands before level 10 at the same time.
      ten = raise("raju.b", { pointId: pointsOf(10), requestedFor: at }),
      nine = raise("raju.b", { pointId: pointsOf(9), requestedFor: at });
    let d = portal("sunitha.k", lake);
    assert.deepEqual(d.today.map((r) => r.reference), ["RFI-0144", "PC-0053", nine.reference, ten.reference]);
    // The own order stays, and a row that came later stands where the walk puts it.
    const keys = d.today.map((r) => r.key),
      own = [keys[3], keys[0], keys[1]];
    d = call(putOrder, "sunitha.k", { projectId: lake, rows: own });
    assert.deepEqual([d.ownOrder, d.today.map((r) => r.reference)], [true, [ten.reference, "RFI-0144", "PC-0053", nine.reference]]);
    assert.equal(portal("murali.d", lake).ownOrder, false);
    assert.equal(call(putOrder, "sunitha.k", { projectId: lake, rows: [] }).ownOrder, false);
    for (const rows of [null, ["x"], [keys[0], keys[0]]])
      fails(() => call(putOrder, "sunitha.k", { projectId: lake, rows }), 422);
    // A decision for one element: the row says how far it is and stays on the list.
    judge("sunitha.k", nine.id, { elements: ["C1"] });
    let mine = portal("sunitha.k", lake).today.find((r) => r.reference === nine.reference);
    assert.deepEqual([mine.partial, mine.finalizedAt, mine.state], [{ cleared: 1, of: 2 }, null, "INSPECTING"]);
    judge("sunitha.k", nine.id);
    d = portal("sunitha.k", lake);
    assert.ok(!d.today.some((r) => r.reference === nine.reference));
    assert.deepEqual(d.done.map((r) => [r.reference, r.state, !!r.finalizedAt]), [[nine.reference, "APPROVED", true]]);
    assert.equal(d.month.decided, 9);
  });
  inside(() => {
    // Cubes that are due today, and a received line that waits for its tests.
    db.prepare("UPDATE qa_cube_tests SET due_on='2026-12-18' WHERE project_id=? AND due_on='2026-12-21'").run(lake);
    const line = one("SELECT l.id,i.name FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id WHERE d.project_id=? AND d.state='POSTED' AND NOT EXISTS(SELECT 1 FROM qa_material_lots t WHERE t.grn_line_id=l.id) LIMIT 1", lake);
    db.prepare("UPDATE inv_grn_lines SET quality_state='HOLD' WHERE id=?").run(line.id);
    const d = portal("sunitha.k", lake),
      cubes = d.today.find((r) => r.kind === "TEST" && r.alert === "DUE_TODAY");
    assert.deepEqual([cubes.reference, cubes.sets, cubes.action, d.tiles.cubes], ["PC-0051", 7, "Test", { sets: 7, on: "2026-12-18" }]);
    assert.deepEqual([d.materials.held.total, d.materials.held.rows[0].item], [1, line.name]);
    db.prepare("UPDATE inv_grn_lines SET quality_state='NO_REPORT' WHERE id=?").run(line.id);
    const off = portal("sunitha.k", lake).materials;
    assert.deepEqual([off.held.total, off.noReport.total, off.noReport.rows[0].dueOn], [0, 1, null]);
  });
});

test("another day, one project at a time, and nobody without the right", async () => {
  const d = portal("sunitha.k", lake, { date: "2026-12-21" });
  assert.deepEqual([d.isToday, d.today.map((r) => [r.reference, r.kind])], [false, [["PC-0051", "TEST"]]]);
  fails(() => portal("sunitha.k", lake, { date: "21 Dec" }), 422);
  // Without a choice the first project of the person opens.
  assert.deepEqual([portal("murali.d", "all").projectId, portal("murali.d", "all").projects.length], [lake, 2]);
  const sunitha = await as("sunitha.k"), raju = await as("raju.b"), rajesh = await as("rajesh.v");
  assert.equal((await sunitha("qa/portal?projectId=" + lake)).today.length, 2);
  await raju("qa/portal?projectId=" + lake, "GET", undefined, 403);
  await raju("qa/portal", "GET", undefined, 403);
  await rajesh("qa/portal?projectId=" + lake, "GET", undefined, 403);
  await raju("qa/portal/order", "PUT", { projectId: lake, rows: [] }, 403);
  await rajesh("qa/portal/order", "PUT", { projectId: lake, rows: [] }, 403);
  await sunitha("qa/portal/order", "PUT", { rows: [] }, 422);
  await raju("qa/portal/handover", "POST", { projectId: lake }, 403);
});

test("inspections are handed over for a period, through the delegation of the protocol", () => {
  inside(() => {
    const id = request("RFI-0144").id,
      paper = { docType: "QA_INSPECTION_REQUEST", docId: id },
      give = (body, who = "sunitha.k") => call(giveOver, who, { projectId: lake, toUserId: "CLS:deepa.s", from: "2026-12-18", to: "2026-12-19", reason: "Leave", ...body });
    fails(() => call(startInspection, "deepa.s", {}, { id }), 403);
    assert.deepEqual(portal("deepa.s", lake).today.map((r) => r.reference), []);
    fails(() => give({ toUserId: "CLS:rajesh.v" }), 422);
    fails(() => give({ toUserId: "CLS:sunitha.k" }), 422);
    fails(() => give({ from: "2026-12-17" }), 422, "The first day is over");
    fails(() => give({ to: "2026-12-17" }), 422);
    fails(() => give({ reason: " " }), 422, "Give a reason");
    fails(() => give({}, "murali.d"), 403);
    fails(() => give({ offline: { madeAt: later(-1) } }), 409);
    const h = give({});
    assert.deepEqual([h.from, h.to, h.fromOn, h.toOn], ["Sunitha K", "Deepa S", "2026-12-18", "2026-12-19"]);
    const rule = one("SELECT * FROM wf_delegations WHERE user_id='CLS:sunitha.k' AND deleted_at IS NULL");
    assert.deepEqual([rule.role, rule.delegate_id, rule.place, rule.ends_at], ["QCE", "CLS:deepa.s", lake, "2026-12-19T18:30:00.000Z"]);
    assert.ok(one("SELECT 1 FROM core_audit WHERE entity='qa_handovers' AND record_id=?", h.id));
    fails(() => give({}), 409, "The inspections of these days are handed over already");
    fails(() => give({ toUserId: "CLS:sunitha.k" }, "deepa.s"), 409);
    // Both names stand in the protocol, and the request is on the list of the other one.
    assert.deepEqual(workflow(deps).waitingNames(actor("murali.d"), paper.docType, id), ["Deepa S", "Sunitha K"]);
    const d = portal("deepa.s", lake);
    assert.deepEqual([d.today.map((r) => r.reference), d.handovers.length, d.handovers[0].toMe], [["RFI-0144", "PC-0053"], 1, true]);
    assert.deepEqual(call(listRequests, "deepa.s", { projectId: lake, waitingWith: "me" }).rows.map((r) => r.reference), ["RFI-0144"]);
    // What Sunitha K answered is no evidence of Deepa S: she starts, and then has it.
    const began = call(startInspection, "sunitha.k", {}, { id });
    call(saveAnswers, "sunitha.k", { version: began.version, answers: [{ key: began.lines[0].key, answer: "OK" }] }, { id: began.id });
    fails(() => call(decide, "deepa.s", { version: row(id).version, result: "APPROVED", place: place[lake] }, { id }), 409, "Start the inspection first");
    const look = call(startInspection, "deepa.s", {}, { id });
    assert.deepEqual([look.lines.every((l) => l.answer === null), row(id).inspector_id], [true, "CLS:deepa.s"]);
    fails(() => call(startInspection, "sunitha.k", {}, { id }), 403);
    const done = judge("deepa.s", id);
    assert.deepEqual([done.state, done.decidedBy], ["APPROVED", "Deepa S"]);
  });
  // Taken back, and after its last day, it ends. In another project it never counted.
  inside(() => {
    const id = request("RFI-0144").id,
      h = call(giveOver, "sunitha.k", { projectId: lake, toUserId: "CLS:deepa.s", from: "2026-12-18", to: "2026-12-18", reason: "Site visit" });
    db.prepare("UPDATE wf_delegations SET place=? WHERE user_id='CLS:sunitha.k'").run(bridge);
    assert.deepEqual(workflow(deps).waitingNames(actor("murali.d"), "QA_INSPECTION_REQUEST", id), ["Sunitha K"]);
    fails(() => call(takeBack, "deepa.s", {}, { id: h.id }), 403);
    call(takeBack, "sunitha.k", {}, { id: h.id });
    fails(() => call(startInspection, "deepa.s", {}, { id }), 403);
    assert.deepEqual(portal("sunitha.k", lake).handovers, []);
  });
  inside(() => {
    call(giveOver, "sunitha.k", { projectId: lake, toUserId: "CLS:deepa.s", from: "2026-12-20", to: "2026-12-21", reason: "Leave" });
    // It has not begun.
    fails(() => call(startInspection, "deepa.s", {}, { id: request("RFI-0144").id }), 403);
  });
});

test("the consultant sees the invited requests of the own project, without money or names of parties", () => {
  const list = call(listInvited, "sanjay.m", {});
  assert.deepEqual([list.projects.map((p) => p.code), list.waiting, list.done.map((r) => [r.reference, r.consultantWord])], [[bridge], [], [["RFI-0213", "Signed"]]]);
  const d = call(openInvited, "sanjay.m", {}, { id: request("RFI-0213").id });
  assert.deepEqual(
    [d.signature.name, d.signature.designation, d.signature.organisation, d.signature.at, d.signature.distanceM],
    ["Sanjay M", "Resident Engineer", "Kurnool Highway Consultants (Authority's Engineer)", "2026-12-16T10:00:00.000Z", 0],
  );
  assert.deepEqual([d.decisions.length, d.decisions[0].result, d.decisions[0].lines.every((l) => l.answer === "OK"), d.photoIds.length], [1, "APPROVED", true, 2]);
  // Nothing of ours that the witness does not need.
  assert.deepEqual(
    [...JSON.stringify(d).matchAll(/"(\w*(?:paise|cost|rate|amount|subcontractor|ncr|budget|comment|wbs|urgent)\w*)":/gi)].map((m) => m[1]),
    [],
  );
  // A request without a witness, one of another project, and a draft are not there.
  for (const reference of ["RFI-0214", "RFI-0144"])
    fails(() => call(openInvited, "sanjay.m", {}, { id: request(reference).id }), 404, "Record not found");
  fails(() => call(listInvited, "sanjay.m", { projectId: lake }), 403);
  fails(() => call(listInvited, "venkat.s", {}), 403);
  fails(() => call(openInvited, "rajesh.v", {}, { id: request("RFI-0213").id }), 403);
  // With the option off the page is not there, and a new request asks for no witness.
  inside(() => {
    option(bridge, "qa.opt.consultant_witness", false);
    fails(() => call(listInvited, "sanjay.m", {}), 404);
    fails(() => call(openInvited, "sanjay.m", {}, { id: request("RFI-0213").id }), 404);
  });
});

test("the signature lifts the hold, and Not satisfied sends the request back", () => {
  inside(() => {
    const id = hold();
    // Invited, and nothing of an open look is shown.
    let [x] = call(listInvited, "sanjay.m", {}).waiting;
    assert.deepEqual([x.id, x.toSign, x.stateWord], [id, false, "Invited"]);
    fails(() => sign(id, { result: "SIGNED" }), 409, "This request does not wait for the client's witness");
    judge("rajesh.v", id);
    [x] = call(listInvited, "sanjay.m", {}).waiting;
    assert.deepEqual([x.toSign, x.stateWord, row(id).finalized_at], [true, "Waiting for your signature", null]);
    assert.deepEqual(portal("rajesh.v", bridge).witness.map((r) => r.id), [id]);
    for (const [body, words] of [
      [{ result: "DECLINED" }, "Choose the result"],
      [{ result: "SIGNED", designation: " " }, "Write your designation"],
      [{ result: "SIGNED", organisation: undefined }, "Write your organisation"],
      [{ result: "NOT_SATISFIED" }, undefined],
      [{ result: "NOT_SATISFIED", note: "No" }, "Give a reason"],
    ])
      fails(() => sign(id, body), 422, words);
    fails(() => sign(id, { result: "SIGNED" }, "venkat.s"), 403);
    fails(() => sign(id, { result: "SIGNED", version: 1 }), 409);
    const done = sign(id, { result: "SIGNED", note: "Seen" });
    assert.deepEqual([done.state, done.consultantState, done.signature.designation, done.signature.distanceM], ["APPROVED", "SIGNED", "Resident Engineer", 0]);
    assert.equal(s.find("qa_planned_points", row(id).point_id).state, "DONE");
    fails(() => sign(id, { result: "SIGNED" }), 409);
    // What was written the last time stands in the next form.
    const next = hold("Pier P10, pile cap");
    assert.equal(call(openInvited, "sanjay.m", {}, { id: next }).me.organisation, "Kurnool Highway Consultants");
  });
  inside(() => {
    const id = hold();
    judge("rajesh.v", id, { elements: ["E1"] });
    judge("rajesh.v", id);
    const back = sign(id, { result: "NOT_SATISFIED", note: "Spacing at the corner is not as per drawing" });
    assert.deepEqual([back.state, back.result, back.consultantWord, back.elements.map((e) => e.state)], ["REJECTED", "REJECTED", "Not satisfied", ["REJECTED", "REJECTED"]]);
    const page = call(getRequest, "gopal.k", {}, { id });
    assert.deepEqual([page.consultantNote, page.can.reinspect, !!page.finalizedAt], ["Spacing at the corner is not as per drawing", true, true]);
    assert.equal(s.find("qa_planned_points", row(id).point_id).state, "REQUESTED");
    // Our own decisions stay as they were made.
    assert.deepEqual(page.decisions.map((d) => d.result), ["APPROVED", "APPROVED"]);
    // The one who asked and the one who decided are told, until it is asked for again.
    const told = () => db.prepare("SELECT user_id FROM ui_work_items WHERE title LIKE ? AND completed_at IS NULL ORDER BY user_id").all(page.reference + "%not satisfied").map((w) => w.user_id);
    assert.deepEqual(told(), ["CLS:gopal.k", "CLS:rajesh.v"]);
    const again = raise("gopal.k", { projectId: bridge, pointId: undefined, reinspectionOfId: id });
    assert.deepEqual([again.attempt, again.consultantState, told()], [2, "INVITED", []]);
    judge("rajesh.v", again.id);
    sign(again.id, { result: "SIGNED" });
    assert.deepEqual([row(id).state, row(again.id).state], ["CLOSED", "APPROVED"]);
  });
});

test("nobody came: the Project Manager writes it down when the time of the contract is over", () => {
  inside(() => {
    const id = hold();
    judge("rajesh.v", id);
    const word = () => call(witness, "venkat.s", { version: row(id).version, result: "DECLINED", note: "Invited twice, nobody came" }, { id });
    fails(word, 409, "The client's consultant still has time to come");
    db.prepare("UPDATE qa_inspection_requests SET requested_for=? WHERE id=?").run(later(-1), id);
    option(bridge, "qa.opt.consultant_notice_hours", 2);
    fails(word, 409);
    assert.deepEqual([call(getRequest, "venkat.s", {}, { id }).can.noShow, call(getRequest, "rajesh.v", {}, { id }).can.noShow], [true, false]);
    option(bridge, "qa.opt.consultant_notice_hours", 1);
    assert.deepEqual([word().state, row(id).consultant_state], ["APPROVED", "DECLINED"]);
    // Our word about it is not shown as a signature of the client.
    const d = call(openInvited, "sanjay.m", {}, { id });
    assert.deepEqual([d.signature, d.consultantBy, d.consultantWord], [null, null, "Did not come"]);
  });
});

test("the QR code of a cube set and of a request opens its page", async () => {
  const sunitha = await as("sunitha.k"),
    set = one("SELECT s.id,t.id test FROM qa_cube_samples s JOIN qa_cube_tests t ON t.sample_id=s.id WHERE s.project_id=? AND t.state='PLANNED' ORDER BY t.due_on LIMIT 1", lake),
    scan = async (code) => (await sunitha("ui/qr/resolve?code=" + encodeURIComponent(code))).link;
  assert.match(await scan("qa_cube_samples:" + set.id), /^\/qa\/test-tracker\?id=cube_[\w-]+&project=LVR-A$/);
  assert.equal(await scan("qa_inspection_requests:" + request("RFI-0144").id), `/qa/inspection-requests?id=${request("RFI-0144").id}&project=LVR-A`);
  await sunitha("ui/qr/resolve?code=" + encodeURIComponent("qa_inspection_requests:" + request("RFI-0213").id), "GET", undefined, 404);
});

test("every other door of the ERP is closed to the consultant", async () => {
  const jar = new Map(),
    auth = client(jar),
    grant = await auth("login", { user: "sanjay.m", password });
  // The sign-in of the portal asks for the second step like every other one.
  if (grant.challenge) await auth("otp/verify", { challenge: grant.challenge, code: messages.at(-1).code });
  const sanjay = await login("sanjay.m", jar),
    doors = [],
    note = (method) => (path) => doors.push([method.toUpperCase(), ...[path].flat().map(String)]),
    api = Object.fromEntries(["get", "post", "put", "patch", "delete"].map((m) => [m, note(m)]));
  for (const module of registry) module.mount({ ...api, use: () => {} }, base);
  const open = /^\/(?:(?:iam\/)?auth\/|(?:iam\/)?me$|iam\/me\/language$|iam\/account$|core\/words\/live$|core\/theme$|health$|portal\/qa\/)/,
    closed = doors.filter(([, path]) => !open.test(path));
  assert.ok(closed.length > 900, String(closed.length));
  for (const [method, path] of closed)
    await sanjay(path.slice(1).replace(/:\w+/g, "x") + "?projectId=" + bridge, method, method === "GET" ? undefined : {}, 403);
  // Also by another spelling of the address, and for what is not there at all.
  for (const path of ["QA/inspection-requests", "portal/qa/../../qa/portal", "portal", "portal/other", "me/", "nothing"])
    await sanjay(path, "GET", undefined, 403);
  // His own page, over HTTP, with a photo and a drawing of the request and no others.
  const { done } = await sanjay("portal/qa/rfis"),
    d = await sanjay("portal/qa/rfis/" + done[0].id);
  for (const project of [lake, "nothing"]) await sanjay("portal/qa/rfis?projectId=" + project, "GET", undefined, 403);
  await sanjay("portal/qa/rfis/" + request("RFI-0144").id, "GET", undefined, 404);
  await sanjay("portal/qa/rfis/" + done[0].id + "/sign", "POST", { result: "SIGNED", designation: "A", organisation: "B", version: done[0].version }, 409);
  const file = async (path, status, type) => {
    const res = await fetch("http://127.0.0.1:" + server.address().port + path, { headers: { cookie: [...jar.values()].join("; ") } });
    assert.equal(res.status, status, path);
    if (type) assert.match(res.headers.get("content-type"), type);
    await res.arrayBuffer();
  };
  const [photo] = d.photoIds, other = one("SELECT f.id FROM core_files f WHERE f.project_id=? AND f.mime LIKE 'image/%' AND f.id NOT IN (SELECT value FROM json_each(?)) LIMIT 1", bridge, JSON.stringify(Object.keys(d.photos))).id;
  await file(d.photos[photo].small, 200, /image\/jpeg/);
  await file(d.photos[photo].small.replace(photo, other), 404);
  const sheet = d.drawings.find((x) => x.fileUrl);
  if (sheet) await file(sheet.fileUrl, 200, /application\/pdf|image\//);
  const foreign = one("SELECT id FROM engg_drawing_revisions WHERE project_id=? AND file_id IS NOT NULL LIMIT 1", lake);
  await file(`/api/v1/portal/qa/rfis/${d.id}/drawings/${foreign.id}`, 404);
});
