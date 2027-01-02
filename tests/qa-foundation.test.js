import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { cubeLabels, qaDesk, seedQaRows } from "../seeds/demo/qa.js";
import { seedQaBudget } from "../seeds/demo/qaBudget.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withBudget, budgetScope } from "../src/server/modules/bud/service.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { qualityBudget } from "../src/server/modules/qa/budget.js";
import { inspectionPurposes, planPoints } from "../src/server/modules/qa/itps.js";
import { saveCost } from "../src/server/modules/qa/ncrCost.js";
import { openNcr } from "../src/server/modules/qa/ncrs.js";
import { decideNcr, ncrPage, planRepair, rectify, sendClosure } from "../src/server/modules/qa/ncrWork.js";
import { optionOf, putSettings } from "../src/server/modules/qa/options.js";
import { cardPage, checkCard, checksFor, holdsOf, holdWords, raiseCard, releaseCard, sendCard } from "../src/server/modules/qa/pourCards.js";
import { pourStop } from "../src/server/modules/qa/pourPlant.js";
import { decide, witness } from "../src/server/modules/qa/inspect.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { requestDraft } from "../src/server/modules/qa/requestForm.js";
import { listRequests } from "../src/server/modules/qa/requestList.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { distanceOf, nextNumber, placeKey, qaScope } from "../src/server/modules/qa/service.js";
import { castCubes, enterCubeResult, orderTest } from "../src/server/modules/qa/tests.js";
import { workRows } from "../src/server/modules/qa/today.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { migrateDown, openDatabase, transaction } from "../src/server/platform/db/index.js";
import { cubeSets, qaOptions } from "../src/shared/qa.js";
import { fits } from "../src/shared/optionKinds.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
const deps = withQa(withCtr(withSite(withEngg({ ...base, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  scope = (project, who) => qaScope(deps, actor(who ?? (project === lake ? "ramesh.p" : "venkat.s")), project, "qa.inspection_request.view", "ff.qa.p2003"),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  ncr = (reference) => one("SELECT * FROM qa_ncrs WHERE reference=?", reference),
  card = (reference) => one("SELECT * FROM qa_pour_cards WHERE reference=?", reference),
  // A refused call leaves nothing behind, as over HTTP.
  fails = (fn, status, message) => assert.throws(() => undone(fn), { status, ...(message && { message }) }),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  // A test that changes the demo takes it back.
  undone = (fn) => {
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
    }
  },
  inside = (fn) => undone(() => (db.isTransaction ? fn() : transaction(db, fn)));
let desk, shot = 0;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "test-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  point = (title) => one("SELECT * FROM qa_planned_points WHERE title=?", title),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  raise = (who, pointId, more = {}, k = key()) => {
    const project = one("SELECT project_id FROM qa_planned_points WHERE id=?", pointId).project_id;
    return call(raiseRequest, who, { projectId: project, pointId, requestedFor: later(5), photoIds: photos(who, project, 2), ...more }, undefined, k);
  },
  answered = (who, id, more = {}) => {
    const x = call(startInspection, who, {}, { id });
    if (!x.lines.length) return x;
    return call(saveAnswers, who, {
      version: x.version,
      answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.kind === "VALUE" && { valueMilli: l.most }), ...(l.photo && { photoIds: photos(who, one("SELECT project_id p FROM qa_inspection_requests WHERE id=?", id).p, 1) }), ...(more[l.key] ?? {}) })),
    }, { id: x.id });
  },
  judge = (who, id, more = {}, k = key()) => {
    const row = one("SELECT * FROM qa_inspection_requests WHERE id=?", id);
    return call(decide, who, { version: row.version, result: "APPROVED", place: spot[row.project_id], photoIds: photos(who, row.project_id, 3), ...more }, { id }, k);
  },
  option = (projectId, name, value) =>
    call(putSettings, projectId === lake ? "ramesh.p" : "venkat.s", { key: name, projectId, value, reason: "For this test" });
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => {
  now("2026-12-18T05:10:00Z");
  desk = qaDesk(db, { mode: "test", demo: true });
});

test("the demo story on 18 Dec 2026", () => {
  assert.deepEqual(
    all("SELECT u.name,a.role_code,a.project_id FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id WHERE a.role_code IN ('QCE','QCMGR','LABTECH','CONSULTANT') ORDER BY 1,3"),
    [
      ["Deepa S", "QCE", lake], ["Deepa S", "QCE", bridge],
      ["Murali D", "QCMGR", lake], ["Murali D", "QCMGR", bridge],
      ["Prakash T", "LABTECH", lake], ["Rajesh V", "QCE", bridge], ["Sanjay M", "CONSULTANT", bridge],
      ["Sunitha K", "QCE", lake], ["Yusuf M", "LABTECH", bridge],
    ],
  );
  assert.deepEqual(
    all("SELECT project_id,reference,state,json_array_length(steps_json),(SELECT name FROM iam_users u WHERE u.id=approved_by) FROM qa_itps ORDER BY 1,2"),
    [[lake, "ITP-RCC-01", "APPROVED", 7, "Murali D"], [bridge, "ITP-PILE-01", "APPROVED", 4, "Murali D"], [bridge, "ITP-RCC-01", "APPROVED", 7, "Murali D"]],
  );
  assert.deepEqual(
    all("SELECT reference,state,consultant_state,substr(decided_at,1,16),(SELECT name FROM iam_users u WHERE u.id=decided_by) FROM qa_inspection_requests WHERE reference IN ('RFI-0136','RFI-0137','RFI-0139','RFI-0142','RFI-0144','RFI-0213','RFI-0214','RFI-0215','RFI-0216') ORDER BY 1"),
    [
      ["RFI-0136", "CLOSED", "NOT_NEEDED", "2026-12-11T06:10", "Sunitha K"],
      ["RFI-0137", "APPROVED", "NOT_NEEDED", "2026-12-12T07:15", "Sunitha K"],
      ["RFI-0139", "APPROVED", "NOT_NEEDED", "2026-12-14T10:50", "Sunitha K"],
      ["RFI-0142", "APPROVED", "NOT_NEEDED", "2026-12-15T10:00", "Sunitha K"],
      ["RFI-0144", "SUBMITTED", "NOT_NEEDED", null, null],
      ["RFI-0213", "APPROVED", "SIGNED", "2026-12-16T09:20", "Rajesh V"],
      ["RFI-0214", "APPROVED", "NOT_NEEDED", "2026-12-17T05:30", "Rajesh V"],
      ["RFI-0215", "CLOSED", "NOT_NEEDED", "2026-12-17T04:45", "Rajesh V"],
      ["RFI-0216", "APPROVED", "NOT_NEEDED", "2026-12-17T11:40", "Rajesh V"],
    ],
  );
  // First-time pass of December: a re-inspection is no first request.
  const pass = (project) => {
    const rows = all("SELECT result FROM qa_inspection_requests WHERE project_id=? AND decided_at LIKE '2026-12%' AND attempt=1", project).flat();
    return [rows.filter((x) => x !== "REJECTED").length, rows.length];
  };
  assert.deepEqual([pass(lake), pass(bridge)], [[7, 8], [5, 6]]);
  // The points of the next three days that a request must answer.
  assert.deepEqual(
    all("SELECT project_id,title FROM qa_planned_points WHERE state='PLANNED' AND planned_on<='2026-12-21' ORDER BY 1,sequence"),
    [[lake, "Slab 14 reinforcement"], [lake, "Slab 14 embedments"], [bridge, "Pile cap P8 reinforcement"]],
  );
  const view = (reference) => {
    const row = card(reference), x = cardPage(scope(row.project_id), row);
    return [x.stateWord, x.holdWords, x.cubeSetsTaken, x.cubeSetsPlanned, x.releasedBy];
  };
  assert.deepEqual(["PC-0051", "PC-0053", "PC-0052", "PC-0047"].map(view), [
    ["Poured", "", 7, 7, "Ramesh P"],
    ["Held", "Shuttering RFI-0144, Sunitha K", 0, 3, null],
    ["Held", "Reinforcement; Embedments", 0, 7, null],
    ["Pouring", "", 3, 6, "Venkat S"],
  ]);
  assert.deepEqual(
    all("SELECT due_on,age_days,count(*) FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id JOIN qa_pour_cards c ON c.id=s.pour_card_id GROUP BY c.reference,1,2 ORDER BY 1"),
    [["2026-12-21", 7, 7], ["2026-12-25", 7, 3], ["2027-01-11", 28, 7], ["2027-01-15", 28, 3]],
  );
  assert.deepEqual(
    all("SELECT reference,status,severity,cost_owner,rectification_paise,kind FROM qa_ncrs ORDER BY 1"),
    [
      ["NCR-0019", "CLOSURE_REVIEW", "MAJOR", "SUBCONTRACTOR", 1860000, "WORKMANSHIP"],
      ["NCR-0020", "OPEN", "MAJOR", "PLANT", null, "MATERIAL"],
      ["NCR-0022", "CLOSURE_REVIEW", "MAJOR", "SUBCONTRACTOR", 0, "WORKMANSHIP"],
    ],
  );
  assert.equal(ncr("NCR-0022").origin_id, request("RFI-0215").id);
  assert.match(ncr("NCR-0020").defect, /30\.20 MPa, limit 31\.00 MPa/);
  assert.deepEqual(ncrPage(scope(lake, "murali.d"), ncr("NCR-0019")).waitingWith, ["Murali D"]);
  assert.deepEqual(all("SELECT t.reference,samples,amount_paise,due_on,p.name FROM qa_test_requests t JOIN mdm_catalog p ON p.id=t.laboratory_id"), [["TRQ-0031", 3, 2400000, "2026-12-22", "Sri Sai Testing Laboratory"]]);
  // A second run adds nothing.
  assert.equal(seedQaRows(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedQaRows(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});

test("numbers have four digits, count for the company and never change", () => {
  inside(() => {
    const at = (project, prefix, who, k = key()) => nextNumber(scope(project, who), prefix, k);
    const again = key();
    assert.deepEqual(
      [at(lake, "RFI", "kiran.j", again), at(bridge, "RFI", "gopal.k"), at(lake, "NCR", "sunitha.k"), at(bridge, "PC", "gopal.k")],
      ["RFI-0218", "RFI-0219", "NCR-0023", "PC-0054"],
    );
    // The same call again gives the same number.
    assert.equal(at(lake, "RFI", "kiran.j", again), "RFI-0218");
    fails(() => at(lake, "RFI", "sunitha.k"), 403);
  });
  // The day of the number is the day in India, also just after midnight there.
  inside(() => {
    const before = clock();
    now("2026-12-18T18:45:00Z");
    const row = raise("kiran.j", point("Slab 14 reinforcement").id);
    assert.deepEqual([row.issuedOn, row.issuedAt.slice(0, 10)], ["2026-12-19", "2026-12-18"]);
    advance(before - clock());
  });
});

test("the options: first values, a value of a project, and who may change them", async () => {
  // 24 of ERP-101, the check of a load of ERP-105, and the time of the client's consultant of ERP-106.
  assert.equal(qaOptions.length, 26);
  for (const o of qaOptions) assert.ok(fits(o, o.standard), o.key);
  const at = (project, name) => optionOf(scope(project).s, project, name);
  assert.deepEqual([at(lake, "qa.opt.consultant_witness"), at(bridge, "qa.opt.consultant_witness")], [false, true]);
  assert.deepEqual([at(lake, "qa.opt.rfi_min_photos"), at(lake, "qa.cube_ages"), at(lake, "qa.opt.ncr_on_reject")], [{ raise: 2, decide: 3 }, [7, 28], "ASK"]);
  const pm = await as("ramesh.p"), se = await as("kiran.j"),
    settings = await pm("qa/settings?projectId=" + lake);
  assert.equal(settings.options.length, 26);
  assert.deepEqual(settings.always.map((x) => x.key), ["pour", "plant", "bill", "drawing", "protocol"]);
  assert.deepEqual(settings.hold.projects, [{ projectId: lake, on: true, canChange: true }]);
  assert.equal(settings.canChangeCompany, false);
  // Without the right: refused, and the refusal stays in the audit.
  const body = { key: "qa.opt.geo_check_m", projectId: lake, value: 100, reason: "Small site" },
    refusals = () => one("SELECT count(*) n FROM core_audit WHERE entity='qa_options' AND json_extract(after_json,'$.event')='refused'").n,
    before = refusals();
  await se("qa/settings?projectId=" + lake, "GET", undefined, 403);
  await se("qa/settings", "PUT", body, 403);
  await pm("qa/settings", "PUT", { ...body, projectId: bridge }, 403);
  await pm("qa/settings", "PUT", { ...body, projectId: null }, 403);
  assert.equal(refusals(), before + 3);
  for (const [name, value] of [
    ["qa.opt.geo_check_m", -1], ["qa.opt.geo_check_m", "300"], ["qa.opt.ncr_on_reject", "SOMETIMES"], ["qa.cube_ages", []], ["qa.cube_ages", [7, 9]],
    ["qa.opt.rfi_min_photos", { raise: 2 }], ["qa.opt.rfi_min_photos", { raise: 2, decide: 3, more: 1 }],
    ["qa.opt.cube_sampling", { steps: [{ upTo: 15, samples: 2 }, { upTo: 5, samples: 1 }], over: 50, spare: 0 }],
    ["qa.opt.cube_sampling", { steps: [], over: 50, spare: 0 }],
    ["qa.tp_share", [{ material: "Cubes", test: "28 days", share: 10 }, { material: "cubes", test: "28 days", share: 20 }]],
  ])
    await pm("qa/settings", "PUT", { key: name, projectId: lake, value, reason: "Wrong value" }, 422);
  await pm("qa/settings", "PUT", { ...body, reason: "no" }, 422);
  await pm("qa/settings", "PUT", { ...body, key: "qa.opt.nothing" }, 422);
  await pm("qa/settings", "PUT", body);
  assert.deepEqual([at(lake, "qa.opt.geo_check_m"), at(bridge, "qa.opt.geo_check_m")], [100, 300]);
  await pm("qa/settings", "PUT", { ...body, value: null });
  assert.equal(at(lake, "qa.opt.geo_check_m"), 300);
  const { changes } = await pm("qa/settings?projectId=" + lake);
  assert.deepEqual(changes.slice(0, 2).map((c) => [c.key, c.from, c.to, c.by, c.reason]).sort(), [
    ["qa.opt.geo_check_m", 100, null, "Ramesh P", "Small site"],
    ["qa.opt.geo_check_m", null, 100, "Ramesh P", "Small site"],
  ].sort());
});

test("cube sets by the volume of the pour, IS 456 clause 15.2.2", () => {
  const { standard } = qaOptions.find((o) => o.key === "qa.opt.cube_sampling");
  assert.deepEqual(
    [199250, 142000, 24000, 1000, 5000, 6000, 15000, 16000, 30000, 31000, 50000, 50001, 100000, 100001, 0].map((v) => cubeSets(v, standard)),
    [7, 6, 3, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 0],
  );
});

test("an entry without signal is made once, and an older version answers with both", async () => {
  const raju = await as("raju.b"), sunitha = await as("sunitha.k"),
    target = point("Slab 14 reinforcement"), again = key(),
    body = {
      projectId: lake, pointId: target.id, requestedFor: later(6), photoIds: photos("raju.b", lake, 2),
      inspectorId: "CLS:sunitha.k", offline: { madeAt: new Date(clock() - 3600000).toISOString() },
    },
    made = await raju("qa/inspection-requests", "POST", body, 201, again),
    twice = await raju("qa/inspection-requests", "POST", body, 201, again);
  assert.deepEqual([made.id, made.reference], [twice.id, twice.reference]);
  assert.equal(one("SELECT count(*) n FROM qa_inspection_requests WHERE point_id=?", target.id).n, 1);
  assert.deepEqual([made.raisedOffline, made.madeAt, made.issuedOn], [true, body.offline.madeAt, "2026-12-18"]);
  assert.deepEqual(made.drawings.map((x) => [x.drawingNo, x.revision, x.statusWord]), [["LVR-STR-TB-112", "C", "In use"]]);
  // Another key, the same place: the request that is there, not a second one.
  const second = await fetchError("raju.b", { ...body, photoIds: photos("raju.b", lake, 2) });
  assert.deepEqual([second.status, second.message], [409, "A request is open already: " + made.reference]);
  // Two answers of one inspection. The older one gets what stands on the server.
  const inspection = await sunitha(`qa/inspection-requests/${made.id}/inspect`, "POST", {}, 201),
    answer = (version, note) => ({ version, answers: [{ key: "BARS", answer: "OK", note }], offline: { madeAt: new Date(clock()).toISOString() } }),
    path = `qa/inspections/${inspection.id}/answers`;
  assert.equal(inspection.left, 4);
  const first = await sunitha(path, "PUT", answer(inspection.version, "First"));
  assert.deepEqual([first.left, first.enteredOffline], [3, true]);
  const stale = await fetchError("sunitha.k", answer(inspection.version, "Second"), path, "PUT");
  assert.equal(stale.status, 409);
  assert.equal(stale.details.conflict.current.lines.find((l) => l.key === "BARS").note, "First");
  assert.equal(stale.details.conflict.sent.answers[0].note, "Second");
  // Nothing of a decision is kept for later: refused, and the answers stay.
  const decision = { version: made.version, result: "APPROVED", offline: { madeAt: new Date(clock()).toISOString() } };
  const refused = await fetchError("sunitha.k", decision, `qa/inspection-requests/${made.id}/decide`);
  assert.deepEqual([refused.status, refused.message], [409, "Decisions are made online, as per the protocol"]);
  assert.equal(request(made.reference).state, "INSPECTING");
  assert.equal(one("SELECT count(*) n FROM qa_inspection_answers WHERE inspection_id=?", inspection.id).n, 1);
});
// A call that is refused, with the whole answer of the server.
async function fetchError(name, body, path = "qa/inspection-requests", method = "POST") {
  const { message, actual } = await (await as(name))(path, method, body).then(() => assert.fail("not refused"), (e) => e);
  return { status: actual, ...JSON.parse(message.slice(message.indexOf("{")).split("\n")[0]) };
}

test("every decision of the chain is refused from the queue of the phone", () => {
  const offline = { madeAt: new Date(clock()).toISOString() },
    changes = () => one("SELECT count(*) n FROM wf_history").n, before = changes(),
    words = "Decisions are made online, as per the protocol";
  for (const [fn, who, id, body = {}] of [
    [decide, "sunitha.k", request("RFI-0144").id, { result: "APPROVED" }],
    [witness, "sanjay.m", request("RFI-0213").id, { result: "SIGNED" }],
    [sendCard, "kiran.j", card("PC-0053").id],
    [checkCard, "sunitha.k", card("PC-0053").id, { checks: [] }],
    [releaseCard, "ramesh.p", card("PC-0053").id],
    [decideNcr, "murali.d", ncr("NCR-0022").id, { action: "approve" }],
  ])
    fails(() => call(fn, who, { ...body, offline }, { id }), 409, words);
  assert.equal(changes(), before);
  assert.equal(request("RFI-0144").state, "SUBMITTED");
});

test("raising: the notice, the photos, the order of the hold points and the place", () => {
  const target = point("Slab 14 embedments"), short = { requestedFor: later(3) };
  // The reinforcement of the slab is a hold point before the embedments.
  fails(() => inside(() => raise("raju.b", target.id)), 422, "An earlier hold point is not done: Slab 14 reinforcement (RFI-0218)");
  const free = point("Pile cap P8 reinforcement").id;
  inside(() => {
    fails(() => raise("gopal.k", free, short), 422, "Give 4 hours of notice, or say why it is urgent");
    assert.equal(raise("gopal.k", free, { ...short, urgentReason: "The pour is tomorrow" }).urgentReason, "The pour is tomorrow");
  });
  inside(() => {
    fails(() => raise("gopal.k", free, { photoIds: photos("gopal.k", bridge, 1) }), 422, "Add at least 2 photos");
    // A photo of another person, and a photo that proves another record.
    fails(() => raise("gopal.k", free, { photoIds: photos("mahender.g", bridge, 2) }), 422, "Check the photos");
    fails(() => raise("gopal.k", free, { photoIds: JSON.parse(request("RFI-0215").photo_ids_json) }), 409);
    fails(() => raise("gopal.k", free, { requestedFor: later(-1) }), 422, "Check the time of the inspection");
    fails(() => raise("gopal.k", free, { inspectorId: "CLS:sunitha.k" }), 422, "Choose a Quality Engineer of this project");
    fails(() => raise("gopal.k", free, { projectId: lake }), 403, "Quality access denied");
    fails(() => raise("rajesh.v", free), 403, "Quality access denied");
    fails(() => raise("gopal.k", free, { elements: ["<b>"] }), 422, "Check the elements");
    const old = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='NH44-STR-PS-04' AND r.revision='1'").id;
    fails(() => raise("gopal.k", free, { drawingRefs: [{ revisionId: old }] }), 422, "NH44-STR-PS-04 Rev 1 is superseded by Rev 2 (10 Dec 2026)");
  });
  // Cleared work is not asked for again.
  fails(() => raise("raju.b", point("Slab 14 staging and shuttering").id), 409, "This is cleared already by RFI-0142");
  assert.equal(placeKey("Tower B · Columns,  level 12"), placeKey("tower b, columns level 12"));
  // One place and three purposes. The next one is suggested, not chosen.
  const g = scope(bridge), place = { location: "Pier P8, pile cap" }, purposes = inspectionPurposes(g, place);
  assert.deepEqual(purposes.choices.map((c) => [c.purpose, c.canChoose, c.why]), [
    ["STEEL", true, null], ["SHUTTERING", false, "An earlier hold point is not done"], ["CONCRETE", false, "An earlier hold point is not done"],
  ]);
  assert.deepEqual([purposes.chosen, purposes.suggested, inspectionPurposes(g, { location: "Nowhere" }).choices.every((c) => !c.canChoose)], ["STEEL", "STEEL", true]);
  // The form of the desk: filled by the server, and nothing saved.
  const before = one("SELECT total_changes() n").n,
    draft = call(requestDraft, "raju.b", { projectId: lake, workItemId: one("SELECT id FROM site_work_items WHERE reference='WI-0102'").id });
  assert.equal(one("SELECT total_changes() n").n, before);
  assert.deepEqual([draft.workItem.reference, draft.location, draft.number, draft.missing], ["WI-0102", "Tower B, columns level 12", null, ["No open planned point at this place"]]);
});

test("deciding: the checklist, the photos, the place, the maker and the way after a rejection", () => {
  const id = request("RFI-0144").id;
  inside(() => {
    fails(() => judge("sunitha.k", id), 422, "Answer every line of the checklist first");
    fails(() => call(startInspection, "deepa.s", {}, { id }), 403, "This request is with another Quality Engineer");
    const x = call(startInspection, "sunitha.k", {}, { id }),
      save = (answers) => call(saveAnswers, "sunitha.k", { version: one("SELECT version v FROM qa_inspections WHERE id=?", x.id).v, answers }, { id: x.id });
    fails(() => save([{ key: "LINE", answer: "NOT_OK" }]), 422, "Add a photo to: Shuttering plumb and aligned");
    fails(() => save([{ key: "PROPS", answer: "NA" }]), 422, "This line must be checked: Staging props at 1.0 m");
    fails(() => save([{ key: "PROPS", valueMilli: 5 }]), 422, "Check the value");
    fails(() => save([{ key: "NOTHING" }]), 422, "Check the check line");
    fails(() => judge("deepa.s", id), 403, "This request is with another Quality Engineer");
    save(["COVER", "LINE", "PROPS", "JOINTS"].map((k) => ({ key: k })));
    fails(() => save([{ key: "OWN_1" }]), 422, "Add a photo to: Shutter oil applied, no excess");
    save([{ key: "OWN_1", photoIds: photos("sunitha.k", lake, 1) }]);
    save([{ key: "CLEAN", answer: "NOT_OK", photoIds: photos("sunitha.k", lake, 1) }]);
    fails(() => judge("sunitha.k", id), 422, "A line is not OK: approve with comments or reject");
    fails(() => judge("sunitha.k", id, { result: "APPROVED_WITH_COMMENTS" }), 422, "The remark is too long");
    fails(() => judge("sunitha.k", id, { photoIds: [], result: "APPROVED_WITH_COMMENTS", remark: "Clean first" }), 422, "Add at least 3 photos");
    fails(() => judge("sunitha.k", id, { place: undefined, result: "APPROVED_WITH_COMMENTS", remark: "Clean first" }), 422, "Switch on the location of the phone");
    fails(() => judge("sunitha.k", id, { place: { lat: 17.4108, lng: 78.48 }, result: "APPROVED_WITH_COMMENTS", remark: "Clean first" }), 422, "You are 1.2 km from the site");
    const done = judge("sunitha.k", id, { result: "APPROVED_WITH_COMMENTS", remark: "Clean first" });
    assert.deepEqual([done.state, done.lines.map((l) => l.state), done.distanceM], ["APPROVED_WITH_COMMENTS", ["CLEARED"], 0]);
    fails(() => judge("sunitha.k", id), 409, "This request is decided already");
    // With the shuttering cleared nothing holds the card of the columns.
    assert.deepEqual(holdsOf(scope(lake), card("PC-0053")), []);
  });
  // A hold line that is not OK: only a rejection, and the choice after it.
  const rejected = (more) =>
    inside(() => {
      const x = call(startInspection, "sunitha.k", {}, { id });
      call(saveAnswers, "sunitha.k", { version: x.version, answers: x.lines.map((l) => ({ key: l.key, ...(l.photo && { photoIds: photos("sunitha.k", lake, 1) }), ...(l.key === "PROPS" && { answer: "NOT_OK", photoIds: photos("sunitha.k", lake, 1) }) })) }, { id: x.id });
      fails(() => judge("sunitha.k", id, { result: "APPROVED_WITH_COMMENTS", remark: "Props" }), 422, "A hold line is not OK: reject the request");
      const answer = { result: "REJECTED", reasonCode: "OTHER", remark: "Two props loose" };
      return more((extra) => judge("sunitha.k", id, { ...answer, ...extra }));
    });
  rejected((no) => {
    fails(() => no({}), 422, "Choose: raise an NCR, or corrected at once");
    fails(() => no({ next: "CORRECTED", correction: "Done" }), 422, "Say in 10 letters or more what is corrected at once");
    fails(() => no({ next: "NCR", reasonCode: "MOOD" }), 422, "Choose the reason");
    const row = no({ next: "CORRECTED", correction: "Props are tightened now" });
    assert.deepEqual([row.state, row.ncrId, row.correction, !!row.finalizedAt], ["REJECTED", null, "Props are tightened now", true]);
    assert.match(holdWords(holdsOf(scope(lake), card("PC-0053"))), /^Shuttering RFI-0144$/);
    // Asked again with a new number. The older one closes with the approval.
    fails(() => raise("raju.b", row.pointId ?? one("SELECT point_id p FROM qa_inspection_requests WHERE id=?", id).p), 409, "Ask for the re-inspection of the rejected request");
    const next = call(raiseRequest, "raju.b", { projectId: lake, reinspectionOfId: id, requestedFor: later(5), photoIds: photos("raju.b", lake, 2) });
    assert.deepEqual([next.attempt, next.reinspectionOfId, next.workItemId, request("RFI-0144").state], [2, id, row.workItemId, "REJECTED"]);
    fails(() => call(raiseRequest, "raju.b", { projectId: lake, reinspectionOfId: id, requestedFor: later(5), photoIds: photos("raju.b", lake, 2) }), 409);
    answered("deepa.s", next.id);
    judge("deepa.s", next.id);
    assert.equal(request("RFI-0144").state, "CLOSED");
    assert.equal(request("RFI-0144").result, "REJECTED");
  });
  rejected((no) => {
    const row = no({ next: "NCR" }), made = one("SELECT * FROM qa_ncrs WHERE id=?", row.ncrId);
    assert.deepEqual([made.origin_id, made.defect, made.location, made.wbs_code, made.status], [id, "Two props loose", row.location, row.wbsCode, "OPEN"]);
  });
  inside(() => {
    option(lake, "qa.opt.ncr_on_reject", "NEVER");
    rejected((no) => assert.equal(no({}).ncrId, null));
    option(lake, "qa.opt.ncr_on_reject", "ALWAYS");
    rejected((no) => assert.ok(no({}).ncrId));
  });
  // In My approvals there is no plain press for a request.
  const flow = workflow(deps), who = actor("sunitha.k"),
    { taskId, canAct, waitingWith } = flow.protocol(who, { docType: "QA_INSPECTION_REQUEST", docId: id });
  assert.deepEqual([canAct, waitingWith.names], [["approve", "reject"], ["Sunitha K"]]);
  fails(() => flow.transition(who, taskId, "act", { action: "approve" }, key()), 409, "Decide this request on its own page");
  fails(() => call(decide, "rajesh.v", { version: 1, result: "APPROVED" }, { id }), 404, "Record not found");
  // 300 m is measured on the ground.
  assert.deepEqual([distanceOf(scope(lake), { lat: 17.4027, lng: 78.48 }), distanceOf(scope(lake), null)], [301, null]);
});

test("the client's witness holds the point until the signature, or the word of the Project Manager", () => {
  const steel = point("Pile cap P8 reinforcement");
  const seen = (fn) =>
    inside(() => {
      const row = raise("gopal.k", steel.id);
      assert.equal(row.consultantState, "INVITED");
      answered("rajesh.v", row.id);
      const ours = judge("rajesh.v", row.id);
      assert.deepEqual([ours.state, ours.finalizedAt, ours.lines[0].state], ["WITNESS", null, "OPEN"]);
      assert.equal(one("SELECT state FROM qa_planned_points WHERE id=?", steel.id).state, "REQUESTED");
      fn(row.id, (who, body) => call(witness, who, { version: request(row.reference).version, ...body }, { id: row.id }));
    });
  seen((id, sign) => {
    fails(() => sign("rajesh.v", { result: "SIGNED" }), 403);
    const answer = sign("sanjay.m", { result: "SIGNED" });
    assert.deepEqual(Object.keys(answer), ["id", "reference", "state", "version"]);
    assert.equal(one("SELECT state FROM qa_planned_points WHERE id=?", steel.id).state, "DONE");
    fails(() => sign("sanjay.m", { result: "SIGNED" }), 409);
  });
  seen((id, sign) => {
    fails(() => sign("sanjay.m", { result: "DECLINED", note: "Nobody came here" }), 403);
    fails(() => sign("venkat.s", { result: "DECLINED", note: "No" }), 422, "Give a reason");
    // Nobody can have stayed away before the time that was asked for (ERP-106).
    fails(() => sign("venkat.s", { result: "DECLINED", note: "Invited twice, nobody came" }), 409);
    db.prepare("UPDATE qa_inspection_requests SET requested_for=? WHERE id=?").run(new Date(clock() - 3600000).toISOString(), id);
    const row = sign("venkat.s", { result: "DECLINED", note: "Invited twice, nobody came" });
    assert.deepEqual([row.state, row.consultantState, row.consultantBy], ["APPROVED", "DECLINED", "Venkat S"]);
  });
  // With the option off nobody outside is asked.
  inside(() => {
    option(bridge, "qa.opt.consultant_witness", false);
    assert.equal(raise("gopal.k", steel.id).consultantState, "NOT_NEEDED");
  });
});

test("a pour card waits for its points at every step, and the plant asks it", () => {
  const pour = card("PC-0053"), order = one("SELECT * FROM rmc_pours WHERE id=?", pour.rmc_requisition_id), g = scope(lake),
    held = "Pour card PC-0053 is held: Shuttering RFI-0144, Sunitha K";
  assert.equal(pourStop(g, order), "Pour card PC-0053 is not released: Shuttering RFI-0144 waiting with Sunitha K");
  fails(() => call(sendCard, "kiran.j", {}, { id: pour.id }), 409, held);
  inside(() => {
    const id = request("RFI-0144").id;
    answered("sunitha.k", id);
    judge("sunitha.k", id);
    assert.equal(pourStop(g, order), "Pour card PC-0053 has no pouring permission yet");
    fails(() => call(sendCard, "raju.b", {}, { id: pour.id }), 403, "Only the maker can do this");
    call(sendCard, "kiran.j", {}, { id: pour.id });
    const at = () => card("PC-0053"), checks = checksFor(pour);
    assert.equal(checks.includes("LIGHTING"), false);
    // The press in My approvals needs the same ticks as the page.
    const flow = workflow(deps), press = (who) => flow.transition(actor(who), flow.protocol(actor(who), { docType: "QA_POUR_CARD", docId: pour.id }).taskId, "act", { action: "approve" }, key());
    fails(() => press("sunitha.k"), 422, "Tick every check before the pour");
    fails(() => call(checkCard, "sunitha.k", { version: at().version, checks: checks.slice(1) }, { id: pour.id }), 422, "Tick every check before the pour");
    fails(() => call(releaseCard, "ramesh.p", { version: at().version }, { id: pour.id }), 409, "The Quality Engineer has not checked this card yet");
    call(checkCard, "sunitha.k", { version: at().version, checks }, { id: pour.id });
    // The request is opened again before the permission: the card is held again.
    const steps = one("SELECT point_id p FROM qa_inspection_requests WHERE id=?", id).p;
    undone(() => {
      db.prepare("UPDATE qa_planned_points SET state='REQUESTED' WHERE id=?").run(steps);
      fails(() => call(releaseCard, "ramesh.p", { version: at().version }, { id: pour.id }), 409, "Pour card PC-0053 is held: Shuttering RFI-0144");
      fails(() => press("ramesh.p"), 409, "Pour card PC-0053 is held: Shuttering RFI-0144");
    });
    fails(() => call(releaseCard, "kiran.j", { version: at().version }, { id: pour.id }), 403);
    const released = call(releaseCard, "ramesh.p", { version: at().version }, { id: pour.id });
    assert.deepEqual([released.state, released.releasedBy], ["RELEASED", "Ramesh P"]);
    assert.equal(one("SELECT count(*) n FROM wf_outbox WHERE event='qa.pourcard.released' AND json_extract(payload,'$.docNo')='PC-0053' AND json_extract(payload,'$.requisitionId')=?", order.id).n, 1);
    assert.equal(pourStop(g, order), null);
    // Also after the permission: a point that is open again locks the plant.
    db.prepare("UPDATE qa_planned_points SET state='REQUESTED' WHERE id=?").run(steps);
    assert.equal(pourStop(g, order), "Pour card PC-0053 is not released: Shuttering RFI-0144");
  });
  assert.equal(pourStop(g, { ...order, id: "none" }), "Make the pour card first");
  assert.equal(pourStop(g, { ...order, id: "none", grade: "pcc m10" }), null);
  const body = { projectId: lake, title: "Test", grade: "M30", volumeMilli: 1000, plannedAt: later(30), wbsCode: lake + ".03.004" };
  fails(() => call(raiseCard, "kiran.j", { ...body, location: "Roof" }), 422, "The approved ITP has no hold point at this place. Plan the points first");
  fails(() => call(raiseCard, "kiran.j", { ...body, grade: "PCC M15", location: "Roof" }), 422, "PCC M15 needs no pour card");
  fails(() => call(raiseCard, "kiran.j", { ...body, location: "Tower B · Columns, level 12", requisitionId: order.id }), 409, "This concrete request has a pour card already");
  fails(() => call(raiseCard, "sunitha.k", { ...body, location: "Roof" }), 403);
});

test("cube results: three cubes, the right day, and an NCR when a set is below the limit", () => {
  const sample = one("SELECT s.id FROM qa_cube_samples s JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference='PC-0051' LIMIT 1").id,
    tests = Object.fromEntries(all("SELECT age_days,id FROM qa_cube_tests WHERE sample_id=?", sample)),
    // ERP-108: a result names the machine of the laboratory.
    equipmentId = one("SELECT id FROM qa_lab_equipment WHERE reference='CTM-1'").id,
    enter = (id, strengthsMilli, testedOn, who = "prakash.t") => call(enterCubeResult, who, { version: one("SELECT version v FROM qa_cube_tests WHERE id=?", id).v, strengthsMilli, testedOn, equipmentId, labels: cubeLabels(desk.s, id) }, { id });
  fails(() => enter(tests[7], [20000, 20000], "2026-12-18"), 422, "Enter the strength of the 3 cubes");
  fails(() => enter(tests[7], [20000, 20000, 20000], "2026-12-18"), 422, "The cubes are not old enough on this day");
  fails(() => enter(tests[7], [20000, 20000, 20000], "2026-12-21"), 422, "Check the date of the test");
  fails(() => enter(tests[7], [20000, 20000, 20000], "2026-12-18", "yusuf.m"), 404);
  const before = clock();
  // ERP-108: a test is entered while its time lasts, so the 7-day set on its day.
  now("2026-12-21T06:00:00Z");
  inside(() => {
    const row = enter(tests[7], [15000, 15000, 15000], "2026-12-21").tests[0];
    // Seven days only show the way.
    assert.deepEqual([row.meanMilli, row.passed, row.ncrId], [15000, null, null]);
  });
  now("2027-01-11T06:00:00Z");
  try {
    inside(() => {
      fails(() => enter(tests[7], [15000, 15000, 15000], "2026-12-21"), 409, "The time of this test has passed. Close it as missed with a reason");
      assert.deepEqual([26000, 25999].map((v) => undone(() => enter(tests[28], [v, v, v], "2027-01-11").tests[1].passed)), [true, false]);
      const weak = enter(tests[28], [25000, 26000, 26000], "2027-01-11").tests[1];
      const made = one("SELECT * FROM qa_ncrs WHERE id=?", weak.ncrId);
      assert.deepEqual([made.origin_kind, made.origin_id, made.severity, made.kind], ["TEST", tests[28], "MAJOR", "MATERIAL"]);
      fails(() => enter(tests[28], [30000, 30000, 30000], "2027-01-11"), 409, "This result is entered already");
    });
    inside(() => {
      option(lake, "qa.opt.auto_ncr_on_test_fail", false);
      assert.equal(enter(tests[28], [25000, 25000, 25000], "2027-01-11").tests[1].ncrId, null);
    });
  } finally {
    advance(before - clock());
  }
  fails(() => call(castCubes, "prakash.t", { projectId: lake, pourCardId: card("PC-0053").id, castAt: new Date(clock()).toISOString() }), 409, "Cubes are cast while the pour goes on");
  // More ages: one more row for each set that is cast from now on.
  inside(() => {
    option(bridge, "qa.cube_ages", [7, 14, 21, 28]);
    const row = call(castCubes, "yusuf.m", { projectId: bridge, pourCardId: card("PC-0047").id, castAt: new Date(clock()).toISOString() });
    assert.deepEqual(row.tests.map((t) => [t.ageDays, t.dueOn]), [[7, "2026-12-25"], [14, "2027-01-01"], [21, "2027-01-08"], [28, "2027-01-15"]]);
  });
  fails(() => call(orderTest, "yusuf.m", { projectId: bridge }), 403);
});

test("an NCR closes after a checked repair, with the Project Manager for a Major one, and posts once", () => {
  const close = (who, id, action = "approve", comment) => call(decideNcr, who, { action, comment }, { id });
  inside(() => {
    const { id } = ncr("NCR-0022");
    fails(() => close("rajesh.v", id), 403);
    close("murali.d", id);
    assert.equal(ncr("NCR-0022").status, "CLOSURE_REVIEW");
    fails(() => close("murali.d", id), 403);
    close("venkat.s", id);
    assert.deepEqual([ncr("NCR-0022").status, ncr("NCR-0022").verified_by], ["CLOSED", "CLS:venkat.s"]);
    // No cost to anybody: nothing for Accounts.
    assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE module='qa'").n, 0);
  });
  // The bill of the subcontractor: the recovery is only a memo here.
  inside(() => {
    const { id } = ncr("NCR-0019");
    close("murali.d", id, "return", "Send the photo of the repaired face");
    assert.deepEqual([ncr("NCR-0019").status, ncr("NCR-0019").sent_back], ["RECTIFIED", "Send the photo of the repaired face"]);
    call(sendClosure, "sunitha.k", {}, { id });
    close("murali.d", id);
    close("ramesh.p", id);
    assert.deepEqual(all("SELECT event_name,doc_no,amount_paise,json_extract(o.payload,'$.memo') FROM core_posting_queue q JOIN wf_outbox o ON o.id=q.event_id WHERE q.module='qa'"), [["qa.post.ncr_backcharge", "NCR-0019", 1860000, 1]]);
  });
  // Our own repair: actual cost on the WBS code, once, after the closure.
  inside(() => {
    const row = call(openNcr, "sunitha.k", { projectId: lake, kind: "WORKMANSHIP", severity: "MINOR", defect: "Edge broken", location: "Tower B, slab 12", wbsCode: lake + ".03.004" }),
      at = () => one("SELECT * FROM qa_ncrs WHERE id=?", row.id), params = { id: row.id },
      step = (fn, who, body) => call(fn, who, { version: at().version, ...body }, params);
    fails(() => step(planRepair, "sunitha.k", { disposition: "REPAIR" }), 403);
    step(planRepair, "murali.d", { disposition: "REPAIR" });
    step(saveCost, "kiran.j", { labour: [{ trade: "Mason", daysMilli: 2000 }] });
    fails(() => step(sendClosure, "sunitha.k", { reinspectionId: request("RFI-0138").id }), 409, "Repair the NCR first");
    step(rectify, "kiran.j", { words: "Edge made good", photoIds: photos("kiran.j", lake, 1) });
    fails(() => step(sendClosure, "sunitha.k", { reinspectionId: request("RFI-0138").id }), 422, "Choose the approved request that checked the repair");
    advance(60000);
    const [spot] = call(planPoints, "sunitha.k", { itpId: one("SELECT id FROM qa_itps WHERE project_id=?", lake).id, wbsCode: lake + ".03.004", location: "Tower B, slab 12 edge", steps: [{ no: 7 }] }),
      again = raise("kiran.j", spot);
    answered("sunitha.k", again.id);
    judge("sunitha.k", again.id);
    fails(() => step(sendClosure, "sunitha.k", { reinspectionId: again.id }), 422, "Choose the WBS code and the cost code of the repair");
    fails(() => step(planRepair, "murali.d", { costCode: "NOPE" }), 422, "Choose an active cost code");
    step(planRepair, "murali.d", { costCode: "LAB-SKL" });
    step(sendClosure, "sunitha.k", { reinspectionId: again.id });
    // A Minor one needs the Quality Manager alone.
    close("murali.d", row.id);
    assert.deepEqual([at().status, at().posted_cost_paise], ["CLOSED", 190000]);
    assert.deepEqual(all("SELECT event_name,amount_paise,wbs_code,cost_code FROM core_posting_queue WHERE module='qa'"), [["qa.post.ncr_rework_cost", 190000, lake + ".03.004", "LAB-SKL"]]);
    assert.deepEqual(all("SELECT kind,amount_paise,wbs_code,cost_code FROM bud_cost_entries WHERE doc_no=?", at().reference), [["ACTUAL", 190000, lake + ".03.004", "LAB-SKL"]]);
  });
  // With the option off a Major one closes with the Quality Manager.
  inside(() => {
    option(bridge, "qa.opt.ncr_pm_closure", false);
    const { id } = ncr("NCR-0022");
    close("murali.d", id, "return", "Look again");
    call(sendClosure, "rajesh.v", {}, { id });
    close("murali.d", id);
    assert.equal(ncr("NCR-0022").status, "CLOSED");
  });
  // The cost is for those who may see it.
  const view = (who) => "costPaise" in ncrPage(qaScope(deps, actor(who), lake, "qa.ncr.view", "ff.qa.p2007"), ncr("NCR-0019"));
  assert.deepEqual(["murali.d", "ramesh.p", "sunitha.k", "kiran.j"].map(view), [true, true, false, false]);
});

test("the one door of the NCRs gives the next number and respects a running closure", async () => {
  const qce = await as("sunitha.k"), item = one("SELECT i.id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.reference='WOP-0001' LIMIT 1").id,
    running = "qa/ncrs/" + ncr("NCR-0019").id, version = ncr("NCR-0019").version;
  // What the older door of Subcontracts could do past the steps is gone with it.
  await qce(running, "POST", { projectId: lake, status: "CLOSED", reason: "Done", reinspectionPassed: true }, 404);
  const body = { projectId: lake, originKind: "OTHER", kind: "WORKMANSHIP", workOrderItemId: item, location: "Slab 9", defect: "Cold joint", severity: "MINOR" },
    made = await qce("qa/ncrs", "POST", body, 201);
  assert.equal(made.reference, "NCR-0023");
  // Nobody types a number.
  assert.equal((await qce("qa/ncrs", "POST", { ...body, reference: "NCR-LVR-7" }, 201)).reference, "NCR-0024");
  await qce("qa/ncrs/" + made.id + "/submit", "POST", {}, 409);
  await qce(running + "/submit", "POST", {}, 409);
  await qce(running + "/rectify", "POST", { version, words: "Again" }, 409);
  await qce(running + "/cost", "PUT", { version }, 409);
  const plant = "qa/ncrs/" + ncr("NCR-0020").id, other = await as("rajesh.v");
  await other(plant + "/rectify", "POST", { version: ncr("NCR-0020").version, words: "Cores are taken" }, 409);
  await other(plant + "/decide", "POST", { action: "approve" }, 409);
  assert.equal(ncr("NCR-0020").status, "OPEN");
});

test("my day and my work say what waits today", () => {
  const day = (who, project) => Object.fromEntries(myDay(deps, actor(who), project).sections.filter((x) => x.code.startsWith("qa")).map((x) => [x.title, x.rows.map((r) => [r.title, r.detail, r.link])]));
  const lakeDay = day("sunitha.k", lake)["Inspections today"];
  assert.deepEqual(lakeDay[0], ["RFI-0144 · Columns C1 to C24, level 12 shuttering and cover", "Asked for · 12:00 · Urgent · Sunitha K", "/qa/inspection-requests?id=" + request("RFI-0144").id + "&project=" + lake]);
  assert.deepEqual(day("rajesh.v", bridge)["Pours today"], [["PC-0047 · Pile cap P7", "Pouring · 05:30 · M35", "/qa/pour-cards?id=" + card("PC-0047").id + "&project=" + bridge]]);
  const before = clock();
  now("2026-12-21T05:00:00Z");
  try {
    const [cubes] = day("prakash.t", lake)["Cubes to test"];
    assert.deepEqual(cubes.slice(0, 2), ["Tower B, slab 13 · M30", "Sets · 7 · 7 days"]);
    // ERP-108: the row opens the tracker.
    assert.match(cubes[2], /^\/qa\/test-tracker\?id=cube_[\w-]+&project=LVR-A$/);
    assert.match(day("ramya.d", lake)["Inspections today"][0][1], /Late · Urgent/);
  } finally {
    advance(before - clock());
  }
  const rows = (who, project) => workRows(deps, actor(who), project).map((r) => [r.stage, r.title.split(" · ")[0], r.link]),
    page = "/qa/inspection-requests?id=" + request("RFI-0144").id + "&project=" + lake;
  // Who inspects opens the inspection at once (ERP-104).
  assert.ok(rows("sunitha.k", lake).some((r) => r.join() === "Doing,RFI-0144," + page.replace("?", "/inspect?")));
  assert.ok(rows("raju.b", lake).some((r) => r.join() === "Waiting,RFI-0144," + page));
  // A point that is due opens the form of its request (ERP-103).
  assert.deepEqual(rows("mahender.g", bridge), [["Plan", "RFI to raise", "/qa/inspection-requests/new?q=point." + point("Pile cap P8 reinforcement").id + "&project=" + bridge]]);
  assert.deepEqual(rows("lakshmi.v", lake), []);
});

test("the routes answer 403 without the right and only for the own project", async () => {
  const no = await as("naresh.p"), kiran = await as("kiran.j"), consultant = await as("sanjay.m");
  for (const path of ["qa/inspection-requests", "qa/purposes", "qa/pour-cards", "qa/settings", "qa/inspection-requests/draft"]) {
    await no(path, "GET", undefined, 403);
    await no(path + "?projectId=" + lake, "GET", undefined, 403);
    await consultant(path + "?projectId=" + bridge, "GET", undefined, 403);
  }
  await kiran("qa/inspection-requests?projectId=" + bridge, "GET", undefined, 403);
  await kiran("qa/inspection-requests/" + request("RFI-0213").id, "GET", undefined, 404);
  await no("qa/inspection-requests/" + request("RFI-0144").id, "GET", undefined, 403);
  await no("qa/pour-cards/nothing", "GET", undefined, 403);
  const list = await kiran("qa/inspection-requests?projectId=" + lake + "&state=OPEN");
  assert.ok(list.rows.some((r) => r.reference === "RFI-0144" && r.waitingWith.join() === "Sunitha K"));
  assert.equal(list.total, list.rows.length);
  await kiran("qa/inspection-requests?projectId=" + lake + "&state=HOPEFUL", "GET", undefined, 422);
  assert.equal((await kiran("qa/pour-cards?projectId=" + lake)).total, 3);
  assert.equal((await kiran("qa/purposes?projectId=" + lake + "&location=" + encodeURIComponent("Tower B, slab 14"))).choices.length, 3);
  assert.equal(call(listRequests, "kiran.j", { projectId: lake, wbs: lake + ".04" }).rows.every((r) => r.wbsCode.startsWith(lake + ".04")), true);
});

test("the quality budget is read from the budget and its ledger", () => {
  inside(() => {
    seedQaBudget(db, { mode: "test", demo: true });
    assert.equal(seedQaBudget(db, { mode: "test", demo: true }), 0);
    const budget = withBudget(deps), read = (project) => qualityBudget(budgetScope(budget, actor("mahesh.r"), project)),
      money = (x) => [x.budgetPaise, x.committedPaise, x.actualPaise, x.balancePaise, x.usedBp, x.word];
    const [a, b] = [lake, bridge].map(read);
    assert.deepEqual(money(a), [480000000, 312000000, 264500000, 168000000, 6500, "Within budget"]);
    assert.deepEqual(money(b), [360000000, 228000000, 199000000, 132000000, 6333, "Within budget"]);
    assert.deepEqual(a.heads.map((h) => [h.head, h.budgetPaise, h.committedPaise, h.actualPaise]), [["QC-LAB", 120000000, 114000000, 114000000], ["QC-TPT", 280000000, 158000000, 112500000], ["QC-CON", 80000000, 40000000, 38000000]]);
    assert.deepEqual(b.heads.map((h) => h.committedPaise), [86000000, 114000000, 28000000]);
  });
});

test("RFI is a Request for Inspection in every word of Quality", () => {
  const files = [
    "src/shared/qa.js", "src/shared/words/text/qa.json", "migrations/20261231110100_qa_foundation.up.sql",
    ...["src/client/modules/qa/", "src/server/modules/qa/"].flatMap((d) => readdirSync(d).map((f) => d + f)),
  ];
  for (const f of files) assert.doesNotMatch(readFileSync(f, "utf8"), /request for information/i, f);
  for (const [label] of all("SELECT label FROM ui_navigation_entries WHERE id LIKE '/qa/%'")) assert.doesNotMatch(label, /information/i);
  const words = JSON.parse(readFileSync("src/shared/words/text/qa.json", "utf8"));
  for (const [en, x] of Object.entries(words)) if (/\bRFIs?\b/.test(en)) assert.ok(/RFI/.test(x.te) && /RFI/.test(x.hi), en);
  assert.deepEqual(SIGN_OFF_CHAINS.quality, ["QCE", "QCMGR", "PM"]);
  assert.deepEqual(all("SELECT generated_by_role,approved_by_role,authorised_by_role FROM core_signoff_chains WHERE report_key='quality'"), [["QCE", "QCMGR", "PM"]]);
});

test("the migration goes back and comes again on a database in use", () => {
  const folder = mkdtempSync(join(tmpdir(), "qa-"));
  try {
    const path = join(folder, "copy.db");
    db.prepare("VACUUM INTO ?").run(path);
    const copy = openDatabase(path),
      tables = () => copy.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'qa\\_%' ESCAPE '\\'").get().n,
      ncrs = () => copy.prepare("SELECT count(*) n FROM qa_ncrs").get().n,
      [all, kept] = [tables(), ncrs()],
      // The quantities and the comments of a request came with ERP-103, its decisions
      // with ERP-104.
      later103 = 2 + 1,
      // The changes of check lines came with ERP-110.
      later110 = 1,
      // The hand-overs and the order of the day came with ERP-106.
      later106 = 2,
      // The cost, the actions and the messages of an NCR came with ERP-107.
      later107 = 3,
      // The labels, the weather, the curing days and the audits came with ERP-111.
      later111 = 6,
      // The contract rules, the samples of a laboratory and the agency came with ERP-109.
      later109 = 9,
      // The waiver of a point came with ERP-112.
      later112 = 1;
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_qa_foundation'").get()) migrateDown(copy);
    // ERP-108 adds four tables, which go first and come last.
    assert.deepEqual([tables(), ncrs()], [all - 17 - later103 - later110 - later106 - later107 - later111 - later109 - later112, kept]);
    assert.equal(copy.prepare("SELECT label FROM ui_navigation_entries WHERE id='/quality'").get().label, "Quality");
    for (const name of ["20261231110100_qa_foundation", "20270101110800_qa_tests"])
      copy.exec(readFileSync(`migrations/${name}.up.sql`, "utf8"));
    assert.deepEqual([tables(), ncrs()], [all - later103 - later110 - later106 - later107 - later111 - later109 - later112, kept]);
    copy.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});
