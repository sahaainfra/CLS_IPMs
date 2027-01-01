// ERP-104: the inspection of a request and its decisions, element by element. The demo
// stands on 18 Dec 2026, 10:40. The columns C1 to C4 of the demo drawing get levels of
// their own, so that the demo requests stay as they are.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { decide, escalate, handOver, lookAgain, witness } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { createItp, decideItp, planPoints, sendItp } from "../src/server/modules/qa/itps.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { listRequests, registerData } from "../src/server/modules/qa/requestList.js";
import { getRequest } from "../src/server/modules/qa/requestPage.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { workRows } from "../src/server/modules/qa/today.js";
import { on } from "../src/server/platform/events/index.js";
import { transaction } from "../src/server/platform/db/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { store } from "../src/server/modules/updates/store.js";
const deps = withQa(withCtr(withSite(withEngg({ ...base, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  row = (id) => s.find("qa_inspection_requests", id),
  pointOf = (id) => s.find("qa_planned_points", row(id).point_id),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  page = (id, who = "sunitha.k") => call(getRequest, who, {}, { id }),
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  // A refused call leaves nothing behind, as over HTTP. What a test changes is undone.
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
    Array.from({ length: n }, () => desk.photo(who, project, "look-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  raise = (who, body) =>
    call(raiseRequest, who, { projectId: lake, requestedFor: later(5), photoIds: photos(who, body.projectId ?? lake, 2), ...body }),
  start = (who, id, body = {}) => call(startInspection, who, body, { id }),
  // Every line OK, but for `more`: { LINE: { answer, note, … } }.
  fill = (who, x, more = {}) =>
    x.lines.length
      ? call(saveAnswers, who, {
          version: x.version,
          answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.kind === "VALUE" && { valueMilli: l.most }), ...(l.photo && { photoIds: photos(who, s.find("qa_inspections", x.id).project_id, 1) }), ...more[l.key] })),
        }, { id: x.id })
      : x,
  judge = (who, id, more = {}, k = key()) => {
    const r = row(id);
    return call(decide, who, { version: r.version, result: "APPROVED", place: place[r.project_id], photoIds: photos(who, r.project_id, 3), ...more }, { id }, k);
  },
  option = (projectId, name, value) =>
    call(putSettings, projectId === lake ? "ramesh.p" : "venkat.s", { key: name, projectId, value, reason: "For this test" }),
  columns = (level, steps = [{ no: 2 }, { no: 1 }]) =>
    call(planPoints, "sunitha.k", {
      itpId: one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id,
      wbsCode: lake + ".03.004",
      location: "Tower B · Columns, level " + level,
      steps: steps.map((x) => ({ ...x, title: `Level ${level} step ${x.no}`, elements: ["C1", "C2", "C3"] })),
    }),
  lineStates = (id) => page(id).lines.map((l) => l.element + " " + l.state);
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

test("the demo: every older decision stands with its evidence", () => {
  const cover = page(request("RFI-0136").id),
    [first] = cover.decisions;
  assert.deepEqual(
    [cover.decisions.length, first.result, first.reasonCode, first.correction, first.by, first.role, first.late, first.distanceM],
    [1, "REJECTED", "COVER", "Cover blocks placed under B15 bottom bars, ready 12 Dec", "Sunitha K", "QCE", false, 0],
  );
  const line = first.lines.find((l) => l.key === "COVER");
  assert.deepEqual([line.answer, line.photoIds.length], ["NOT_OK", 2]);
  const dirty = page(request("RFI-0215").id, "rajesh.v").decisions[0],
    sediment = dirty.lines.find((l) => l.key === "SEDIMENT");
  assert.deepEqual([sediment.valueMilli, sediment.most, sediment.answer, dirty.ncr.reference], [150000, 50000, "NOT_OK", "NCR-0022"]);
  const ncr = one("SELECT * FROM qa_ncrs WHERE reference='NCR-0022'");
  assert.deepEqual(
    [ncr.location, ncr.drawing_refs_json, one("SELECT reference FROM ctr_work_orders WHERE id=?", ncr.work_order_id).reference],
    ["Pier P8, pile P8-3", request("RFI-0215").drawing_refs_json, "WOP-0002"],
  );
  // Our decision at 14:50, the signature of the client at 15:30 ends it.
  const signed = page(request("RFI-0213").id, "rajesh.v");
  assert.deepEqual([signed.decisions[0].decidedAt, signed.decisions[0].finalizedAt, signed.finalizedAt], ["2026-12-16T09:20:00.000Z", "2026-12-16T10:00:00.000Z", "2026-12-16T10:00:00.000Z"]);
  // Who may not see the NCRs reads the decision without it.
  assert.equal(page(request("RFI-0215").id, "mahender.g").decisions[0].ncr, null);
});

test("over HTTP: start, answers, decision and reading, and 403 without the right", async () => {
  const sunitha = await as("sunitha.k"), raju = await as("raju.b"), ramesh = await as("ramesh.p"), rajesh = await as("rajesh.v"),
    id = columns(20)[0],
    made = raise("raju.b", { pointId: id }),
    path = "qa/inspection-requests/" + made.id;
  await raju(path + "/inspect", "POST", {}, 403);
  await raju(path + "/decide", "POST", { version: 1, result: "APPROVED" }, 403);
  // The Project Manager only where the ITP says so; another project shows nothing.
  await ramesh(path + "/inspect", "POST", {}, 403);
  await ramesh(path + "/decide", "POST", { version: 1, result: "APPROVED" }, 403);
  await rajesh(path + "/inspect", "POST", {}, 404);
  const x = await sunitha(path + "/inspect", "POST", { place: place[lake] }, 201);
  assert.deepEqual([x.state, x.left, x.distanceM, x.lines.length], ["OPEN", 4, 0, 4]);
  await raju("qa/inspections/" + x.id + "/answers", "PUT", { version: x.version, answers: [] }, 403);
  const saved = await sunitha("qa/inspections/" + x.id + "/answers", "PUT", {
    version: x.version,
    answers: x.lines.map((l) => ({ key: l.key, answer: "OK" })),
    photoIds: photos("sunitha.k", lake, 3),
    remark: "Seen with the foreman",
  });
  assert.deepEqual([saved.left, saved.photoIds.length, saved.remark], [0, 3, "Seen with the foreman"]);
  assert.deepEqual((await sunitha("qa/inspections/" + x.id)).lines.map((l) => l.answer), ["OK", "OK", "OK", "OK"]);
  await rajesh("qa/inspections/" + x.id, "GET", undefined, 404);
  // The photos of the look count for the decision.
  const k = key(), body = { version: row(made.id).version, result: "APPROVED", place: place[lake] },
    done = await sunitha(path + "/decide", "POST", body, 200, k);
  assert.deepEqual([done.state, done.decisionPhotoIds.length], ["APPROVED", 3]);
  // The answer that got lost on the way is given again, and nothing is decided twice.
  assert.equal((await sunitha(path + "/decide", "POST", body, 200, k)).version, done.version);
  assert.equal(page(made.id).decisions.length, 1);
  assert.equal(pointOf(made.id).state, "DONE");
});

test("the maker, the lines, a value outside, the photos and the distance", () => {
  const made = raise("gopal.k", {
      projectId: bridge,
      pointId: call(planPoints, "rajesh.v", {
        itpId: one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-PILE-01'", bridge).id,
        wbsCode: one("SELECT wbs_code w FROM qa_planned_points WHERE title='Pile P8-3 bore cleaning before the cage'").w,
        location: "Pier P9, pile P9-1",
        steps: [{ no: 2 }],
      })[0],
    }),
    x = start("rajesh.v", made.id);
  fails(() => start("gopal.k", made.id), 403);
  // Deepa S has the project too, but Rajesh V has the request.
  fails(() => start("deepa.s", made.id), 409, "This request is with another Quality Engineer");
  fails(() => judge("rajesh.v", made.id), 422, "Answer every line of the checklist first");
  fails(() => fill("rajesh.v", x, { SEDIMENT: { valueMilli: 150000 } }), 422, "Add a photo to: Sediment at the bottom");
  // The server says Not OK, whatever the phone says.
  const bad = fill("rajesh.v", x, { SEDIMENT: { answer: "OK", valueMilli: 150000, photoIds: photos("rajesh.v", bridge, 1) } });
  assert.equal(bad.lines.find((l) => l.key === "SEDIMENT").answer, "NOT_OK");
  fails(() => judge("rajesh.v", made.id), 422, "A hold line is not OK: reject the request");
  fails(() => judge("rajesh.v", made.id, { result: "APPROVED_WITH_COMMENTS", remark: "Flush it" }), 422, "A hold line is not OK: reject the request");
  const no = { result: "REJECTED", reasonCode: "SEDIMENT", remark: "Sediment 150 mm" };
  // One photo of the line and one more are not three.
  fails(() => judge("rajesh.v", made.id, { ...no, next: "NCR", photoIds: photos("rajesh.v", bridge, 1) }), 422, "Add at least 3 photos");
  fails(() => judge("rajesh.v", made.id, { ...no, next: "NCR", place: { lat: 15.8408, lng: 78.05 } }), 422, "You are 1.2 km from the site");
  fails(() => judge("rajesh.v", made.id, { ...no, next: "NCR", place: null }), 422, "Switch on the location of the phone");
  fails(() => judge("rajesh.v", made.id, no), 422, "Choose: raise an NCR, or corrected at once");
  fails(() => judge("rajesh.v", made.id, { ...no, next: "CORRECTED", correction: "Flushed" }), 422, "Say in 10 letters or more what is corrected at once");
  inside(() => {
    option(bridge, "qa.opt.ncr_on_reject", "ALWAYS");
    const done = judge("rajesh.v", made.id, no), ncr = s.find("qa_ncrs", done.ncrId), r = row(made.id);
    assert.deepEqual(
      [ncr.origin_id, ncr.defect, ncr.location, ncr.wbs_code, ncr.drawing_refs_json, ncr.severity, ncr.status],
      [r.id, "Sediment 150 mm", r.location, r.wbs_code, r.drawing_refs_json, "MAJOR", "OPEN"],
    );
    assert.deepEqual([done.decisions[0].ncr.id, pointOf(made.id).state], [ncr.id, "REQUESTED"]);
  });
  const done = judge("rajesh.v", made.id, { ...no, next: "CORRECTED", correction: "The bore is flushed again now" });
  assert.deepEqual([done.state, done.ncrId, done.decisions[0].correction, done.decisions[0].lines[1].valueMilli], ["REJECTED", null, "The bore is flushed again now", 150000]);
});

test("one element is approved, another one goes back, and both histories stay", () => {
  const heard = [],
    off = on("qa.rfi.decided", (p) => heard.push([p.result, p.elements.join(), p.cleared.join(), p.holdLifted, p.final]));
  try {
    const [steel, shutter] = columns(21),
      a = raise("raju.b", { pointId: steel, elements: ["C1", "C2", "C3"] });
    fill("sunitha.k", start("sunitha.k", a.id));
    fails(() => judge("sunitha.k", a.id, { elements: ["C9"] }), 409, "These elements are decided already, or are not of this request");
    // C1 and C3 pass. C2 waits: the attempt has no end yet, and the point is not done.
    const part = judge("sunitha.k", a.id, { elements: ["C1", "C3"] });
    assert.deepEqual([part.state, part.partial, part.finalizedAt, part.result], ["INSPECTING", { cleared: 2, of: 3 }, null, null]);
    assert.deepEqual(lineStates(a.id), ["C1 CLEARED", "C2 OPEN", "C3 CLEARED"]);
    assert.equal(pointOf(a.id).state, "REQUESTED");
    const listed = call(listRequests, "kiran.j", { projectId: lake, element: "C2", list: "waiting", size: 100 }).rows.find((r) => r.id === a.id);
    assert.deepEqual(listed.partial, { cleared: 2, of: 3 });
    // The next step may be asked for C1 and not for C2.
    inside(() => raise("raju.b", { pointId: shutter, elements: ["C1"] }));
    fails(() => raise("raju.b", { pointId: shutter, elements: ["C2"] }), 422, `An earlier hold point is not done: Level 21 step 2 (${a.reference})`);
    // The checklist starts anew: what was seen at C1 says nothing about C2.
    const again = page(a.id).look.form;
    assert.deepEqual([again.left, again.photoIds, page(a.id).look.open], [4, [], ["C2"]]);
    fails(() => judge("sunitha.k", a.id), 422, "Answer every line of the checklist first");
    fails(() => judge("sunitha.k", a.id, { elements: ["C1"], result: "REJECTED", remark: "x" }), 409);
    advance(600000);
    fill("sunitha.k", again, { COVER: { answer: "NOT_OK", photoIds: photos("sunitha.k", lake, 1), note: "Two sides" } });
    const end = judge("sunitha.k", a.id, { result: "REJECTED", reasonCode: "COVER", remark: "No cover blocks at C2", next: "NCR" });
    // One rejected element makes it a rejected attempt. The others stay cleared.
    assert.deepEqual([end.state, end.partial, end.remark, !!end.finalizedAt], ["REJECTED", { cleared: 2, of: 3 }, "C2: No cover blocks at C2", true]);
    assert.equal(s.find("qa_ncrs", end.ncrId).location, "Tower B · Columns, level 21 · C2");
    assert.deepEqual(lineStates(a.id), ["C1 CLEARED", "C2 REJECTED", "C3 CLEARED"]);
    const [first, second] = end.decisions;
    assert.deepEqual([first.result, first.elements, second.result, second.elements, second.lines[1].note], ["APPROVED", ["C1", "C3"], "REJECTED", ["C2"], "Two sides"]);
    assert.ok(first.decidedAt < second.decidedAt && first.lines.every((l) => l.answer === "OK"));
    assert.equal(first.photoIds.some((f) => second.photoIds.includes(f)), false);
    // The re-inspection is about C2 alone and has its own number.
    const b = raise("raju.b", { reinspectionOfId: a.id });
    assert.deepEqual([b.elements, b.attempt, b.reinspectionOfId, b.reference !== a.reference], [["C2"], 2, a.id, true]);
    assert.equal(page(a.id, "raju.b").can.reinspect, false);
    fill("sunitha.k", start("sunitha.k", b.id));
    judge("sunitha.k", b.id, { result: "APPROVED_WITH_COMMENTS", remark: "Keep the blocks tied" });
    assert.equal(pointOf(a.id).state, "DONE");
    // The first attempt after the second one: its decisions, evidence and times.
    const old = page(a.id);
    assert.deepEqual([old.state, old.result, old.finalizedAt], ["CLOSED", "REJECTED", end.finalizedAt]);
    assert.deepEqual(old.decisions, end.decisions);
    raise("raju.b", { pointId: shutter, elements: ["C2"] });
    assert.deepEqual(heard, [
      ["APPROVED", "C1,C3", "C1,C3", false, false],
      ["REJECTED", "C2", "", false, true],
      ["APPROVED_WITH_COMMENTS", "C2", "C2", true, true],
    ]);
  } finally {
    off();
  }
});

test("two rejected elements are asked for again one after the other", () => {
  const [steel] = columns(22),
    a = raise("raju.b", { pointId: steel }),
    no = { result: "REJECTED", reasonCode: "LAP", remark: "Laps are short", next: "CORRECTED", correction: "New bars are tied in" };
  fill("sunitha.k", start("sunitha.k", a.id), { LAPS: { answer: "NOT_OK", photoIds: photos("sunitha.k", lake, 1) } });
  judge("sunitha.k", a.id, no);
  for (const e of ["C1", "C2"]) {
    const b = raise("raju.b", { reinspectionOfId: a.id, elements: [e] });
    fill("sunitha.k", start("sunitha.k", b.id));
    judge("sunitha.k", b.id);
    // Rejected elements are left: the first attempt is not closed by the others.
    assert.equal(row(a.id).state, "REJECTED");
  }
  const c = raise("raju.b", { reinspectionOfId: a.id });
  assert.deepEqual(c.elements, ["C3"]);
  fill("sunitha.k", start("sunitha.k", c.id));
  judge("sunitha.k", c.id);
  assert.deepEqual([row(a.id).state, pointOf(a.id).state], ["CLOSED", "DONE"]);
});

test("steel and shuttering of three columns: the quantities, the days and the concrete", async () => {
  const kiran = await as("kiran.j"), raju = await as("raju.b"),
    level = one("SELECT * FROM site_work_items WHERE reference='WI-0102'"),
    [steel, shutter] = columns(23),
    item = (await kiran("site/desk", "POST", {
      action: "assign", projectId: lake, kind: "PLAN", title: "Columns C1 to C3, level 23", ownerId: "CLS:raju.b", wbsCode: level.wbs_code,
      location: "Tower B · Columns, level 23", drawingRefs: JSON.parse(level.drawing_refs_json), dueOn: "2026-12-19", day: "2026-12-19",
    })).id,
    q = "workItemId=" + item + "&day=2026-12-19",
    ids = db.prepare("SELECT e.id FROM engg_elements e JOIN engg_drawing_revisions r ON r.id=e.revision_id WHERE r.superseded_at IS NULL AND e.project_id=? AND e.code IN ('C1','C2','C3')").all(lake).map((e) => e.id);
  await raju("site/selection", "PUT", { workItemId: item, day: "2026-12-19", version: (await raju("site/selection?" + q)).version, elements: ids });
  const a = raise("raju.b", { pointId: steel, workItemId: item });
  assert.equal(a.elements.join(), "C1,C2,C3");
  fill("sunitha.k", start("sunitha.k", a.id));
  judge("sunitha.k", a.id);
  const b = raise("raju.b", { pointId: shutter, workItemId: item });
  fill("sunitha.k", start("sunitha.k", b.id));
  judge("sunitha.k", b.id, { elements: ["C1", "C3"] });
  // Two purposes and two files of an element are one quantity of the work.
  const data = registerData(deps, actor("ramesh.p"), { projectId: lake, from: "2026-12-18", to: "2026-12-18", basis: "ISSUED", q: "level 23" }),
    sum = (x) => data.totals.quantities.find((y) => y.unit === x).milli;
  assert.deepEqual([data.rows.length, sum("MT"), sum("m³")], [2, 400, 4000]);
  // By the finalized date only the steel is there, the other one is counted apart.
  const ended = registerData(deps, actor("ramesh.p"), { projectId: lake, from: "2026-12-18", to: "2026-12-18", basis: "FINALIZED", q: "level 23" });
  assert.deepEqual([ended.rows.map((r) => r.id), ended.openOnes], [[a.id], 1]);
  // The concrete of C1 and C3 is cleared, 2.650 m³. That of C2 waits, 1.350 m³.
  const lines = (await raju("site/needs?" + q)).lines.filter((l) => l.kind === "CONCRETE"),
    milli = (yes) => lines.filter((l) => l.clearance.cleared === yes).reduce((n, l) => n + l.milli, 0);
  assert.deepEqual([milli(true), milli(false)], [2650, 1350]);
});

test("the client's witness: our decisions wait, and a rejected element does not", () => {
  const itp = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", bridge).id,
    [steel] = call(planPoints, "rajesh.v", {
      itpId: itp, wbsCode: one("SELECT wbs_code w FROM qa_planned_points WHERE title='Pile cap P8 reinforcement'").w,
      location: "Pier P9, pile cap", steps: [{ no: 2, elements: ["PC1", "PC2"] }],
    }),
    a = raise("gopal.k", { projectId: bridge, pointId: steel });
  fill("rajesh.v", start("rajesh.v", a.id));
  const ours = judge("rajesh.v", a.id, { elements: ["PC1"] });
  assert.deepEqual([ours.state, ours.lines.map((l) => l.state), ours.decisions[0].finalizedAt], ["INSPECTING", ["OPEN", "OPEN"], null]);
  fails(() => call(witness, "sanjay.m", { version: ours.version, result: "SIGNED" }, { id: a.id }), 409, "This request does not wait for the client's witness");
  fill("rajesh.v", page(a.id, "rajesh.v").look.form, { LAPS: { answer: "NOT_OK", photoIds: photos("rajesh.v", bridge, 1) } });
  const all = judge("rajesh.v", a.id, { result: "REJECTED", reasonCode: "LAP", remark: "Laps are short", next: "CORRECTED", correction: "New bars are tied in" });
  assert.deepEqual([all.state, all.lines.map((l) => l.state), all.finalizedAt], ["WITNESS", ["OPEN", "REJECTED"], null]);
  // Not asked for again before the client signed the rest.
  fails(() => raise("gopal.k", { projectId: bridge, reinspectionOfId: a.id }), 409);
  call(witness, "sanjay.m", { version: all.version, result: "SIGNED" }, { id: a.id });
  const end = page(a.id, "rajesh.v");
  assert.deepEqual([end.state, end.lines.map((l) => l.state), end.decisions.map((d) => !!d.finalizedAt), pointOf(a.id).state], ["REJECTED", ["CLEARED", "REJECTED"], [true, true], "REQUESTED"]);
});

test("a decision without signal is refused, and the answers of the phone are kept", async () => {
  const sunitha = await as("sunitha.k"),
    id = raise("raju.b", { pointId: columns(24)[0] }).id,
    path = "qa/inspection-requests/" + id,
    seen = new Date(clock()).toISOString();
  advance(3600000);
  const offline = { madeAt: new Date(clock() - 600000).toISOString() },
    list = JSON.parse(row(id).checklist_json);
  // Start and answers come in one entry when the phone had no signal at the start.
  const x = await sunitha(path + "/inspect", "POST", {
    startedAt: seen, place: place[lake], offline, elements: ["C1", "C2", "C3"],
    rows: list.map((l) => ({ key: l.key, answer: "OK" })), photoIds: photos("sunitha.k", lake, 3),
  }, 201);
  assert.deepEqual([x.left, x.startedAt, x.enteredOffline, x.photoIds.length], [0, seen, true, 3]);
  await sunitha(path + "/decide", "POST", { version: row(id).version, result: "APPROVED", place: place[lake], offline }, 409);
  assert.deepEqual([row(id).state, page(id).look.form.left], ["INSPECTING", 0]);
  // An older entry of the phone does not go over a newer one.
  const newer = await sunitha("qa/inspections/" + x.id + "/answers", "PUT", { version: x.version, answers: [{ key: "CLEAN", answer: "NA" }] });
  await sunitha("qa/inspections/" + x.id + "/answers", "PUT", { version: x.version, answers: [{ key: "CLEAN", answer: "OK" }], offline }, 409);
  // The part that came without signal is not forgotten by an entry with signal.
  assert.equal((await sunitha("qa/inspections/" + x.id)).enteredOffline, true);
  // What comes again unchanged leaves no second trace.
  const trace = () => one("SELECT count(*) n FROM core_audit WHERE entity='qa_inspection_answers'").n, before = trace();
  await sunitha("qa/inspections/" + x.id + "/answers", "PUT", { version: newer.version, answers: [{ key: "CLEAN", answer: "NA" }] });
  assert.equal(trace(), before);
  assert.equal((await sunitha(path + "/decide", "POST", { version: row(id).version, result: "APPROVED", place: place[lake] })).state, "APPROVED");
  await sunitha("qa/inspections/" + x.id + "/answers", "PUT", { version: 9, answers: [{ key: "CLEAN", answer: "OK" }], offline }, 409);
});

test("a revision that came meanwhile sends the inspector back to look", () => {
  inside(() => {
    const [steel] = columns(25),
      a = raise("raju.b", { pointId: steel }),
      ref = JSON.parse(row(a.id).drawing_refs_json)[0],
      old = s.find("engg_drawing_revisions", ref.revisionId);
    fill("sunitha.k", start("sunitha.k", a.id));
    judge("sunitha.k", a.id, { elements: ["C1"] });
    fill("sunitha.k", page(a.id).look.form);
    // A drawing that was taken back is no ground for an approval.
    db.exec("SAVEPOINT taken_back");
    db.prepare("UPDATE engg_drawing_revisions SET state='WITHDRAWN',withdrawn_at=?,withdrawn_reason='Wrong bars' WHERE id=?").run(new Date(clock()).toISOString(), old.id);
    fails(() => judge("sunitha.k", a.id), 409, "This drawing was withdrawn. Ask the Document Controller which one to use: " + ref.drawingNo);
    db.exec("ROLLBACK TO taken_back; RELEASE taken_back");
    // The next revision of the drawing, as the register keeps it.
    const { id: _, revision, ...same } = old, next = key();
    db.prepare("UPDATE engg_drawing_revisions SET superseded_at=?,superseded_by_id=? WHERE id=?").run(new Date(clock()).toISOString(), null, old.id);
    const copy = { ...same, id: next, revision: revision + "1", sequence: old.sequence + 1 };
    db.prepare(`INSERT INTO engg_drawing_revisions(${Object.keys(copy)}) VALUES(${Object.keys(copy).map(() => "?")})`).run(...Object.values(copy));
    db.prepare("UPDATE engg_drawing_revisions SET superseded_by_id=? WHERE id=?").run(next, old.id);
    db.prepare("UPDATE engg_drawings SET current_revision_id=? WHERE id=?").run(next, old.drawing_id);
    fails(() => judge("sunitha.k", a.id), 409, "The drawing changed. Look at the new one before you decide: " + ref.drawingNo);
    const x = page(a.id).look.form;
    fails(() => call(lookAgain, "deepa.s", { version: x.version }, { id: x.id }), 403);
    const now = call(lookAgain, "sunitha.k", { version: x.version }, { id: x.id });
    // Every line again: "as per drawing" was said about the older one.
    assert.equal(now.left, 4);
    fails(() => judge("sunitha.k", a.id), 422, "Answer every line of the checklist first");
    fill("sunitha.k", now);
    const end = judge("sunitha.k", a.id);
    const names = end.decisions.map((d) => d.drawings.find((n) => n.startsWith(ref.drawingNo)));
    assert.deepEqual(names, [`${ref.drawingNo} Rev ${revision}`, `${ref.drawingNo} Rev ${revision}1`]);
    // C1 was cleared on the older revision and is not taken for the new one.
    const seen = db.prepare("SELECT l.element,coalesce(d.drawing_refs_json,r.drawing_refs_json) refs FROM qa_request_lines l JOIN qa_inspection_requests r ON r.id=l.request_id JOIN qa_request_decisions d ON d.id=l.decision_id WHERE r.id=? ORDER BY 1").all(a.id);
    assert.deepEqual(seen.map((l) => l.refs.includes(next)), [false, true, true]);
  });
});

test("what nobody decided in time goes up once, and ends with the decision", () => {
  inside(() => {
    const a = raise("raju.b", { pointId: columns(26)[0], requestedFor: later(5) }),
      tasks = () => db.prepare("SELECT u.name,t.title,t.completed_at IS NULL open FROM ui_work_items t JOIN iam_users u ON u.id=t.user_id WHERE t.id LIKE 'qa-late:%:'||? ORDER BY 1").all(a.id).map(Object.values),
      before = clock();
    advance(5 * 3600000 + 119 * 60000);
    escalate(deps);
    assert.equal(tasks().length, 0);
    advance(2 * 60000);
    escalate(deps);
    escalate(deps);
    const words = a.reference + ": not decided in time";
    assert.deepEqual(tasks(), [["Murali D", words, 1], ["Ramya D", words, 1]]);
    assert.ok(row(a.id).escalated_at);
    fill("sunitha.k", start("sunitha.k", a.id));
    const done = judge("sunitha.k", a.id);
    assert.deepEqual([done.decisions[0].minutesPast, done.decisions[0].late, tasks().every((t) => !t[2])], [121, true, true]);
    advance(before - clock());
  });
});

test("the request goes to another inspector, who looks alone", () => {
  inside(() => {
    const a = raise("raju.b", { pointId: columns(27)[0], inspectorId: "CLS:sunitha.k" }),
      give = (who, inspectorId, version = row(a.id).version) => call(handOver, who, { inspectorId, version }, { id: a.id });
    fill("sunitha.k", start("sunitha.k", a.id));
    fails(() => give("kiran.j", "CLS:deepa.s"), 403);
    fails(() => give("sunitha.k", "CLS:rajesh.v"), 422, "Choose a Quality Engineer of this project");
    fails(() => give("sunitha.k", "CLS:ramesh.p"), 422, "Choose a Quality Engineer of this project");
    fails(() => give("sunitha.k", "CLS:deepa.s", 1), 409);
    const next = give("murali.d", "CLS:deepa.s");
    assert.deepEqual([next.waitingWith, next.inspectorId], [["Deepa S"], "CLS:deepa.s"]);
    assert.equal(page(a.id).can.inspect, false);
    fails(() => judge("sunitha.k", a.id), 403, "This request is with another Quality Engineer");
    const x = page(a.id, "deepa.s").look.form;
    assert.equal(x.left, 4);
    fill("deepa.s", x);
    assert.equal(judge("deepa.s", a.id).decidedBy, "Deepa S");
  });
});

test("the Project Manager inspects where the ITP lets them", () => {
  inside(() => {
    const old = JSON.parse(one("SELECT steps_json FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).steps_json),
      itpId = call(createItp, "sunitha.k", { projectId: lake, reference: "ITP-PM-01", title: "Small works", steps: [{ ...old[1], manager: true }] });
    call(sendItp, "sunitha.k", {}, { id: itpId });
    call(decideItp, "murali.d", { action: "approve" }, { id: itpId });
    const [id] = call(planPoints, "sunitha.k", { itpId, wbsCode: lake + ".03.004", location: "Tower B, sump" }),
      a = raise("raju.b", { pointId: id });
    assert.deepEqual(a.waitingWith, ["Deepa S", "Ramesh P", "Sunitha K"]);
    assert.ok(workRows(deps, actor("ramesh.p"), lake).some((r) => r.id === a.id && r.link.startsWith("/qa/inspection-requests/inspect?")));
    assert.equal(workRows(deps, actor("ramesh.p"), lake).some((r) => r.title.startsWith("RFI-0144")), false);
    fill("ramesh.p", start("ramesh.p", a.id));
    const done = judge("ramesh.p", a.id);
    assert.deepEqual([done.state, done.decidedBy, done.decisions[0].role], ["APPROVED", "Ramesh P", "PM"]);
  });
});

test("the migration goes back and keeps the requests, and comes again with their decisions", () => {
  inside(() => {
    const sql = (way) => readFileSync(`migrations/20270102110400_qa_inspect.${way}.sql`, "utf8"),
      id = request("RFI-0136").id, before = page(id).decisions[0], count = one("SELECT count(*) n FROM qa_inspection_requests").n;
    db.exec(sql("down"));
    assert.equal(one("SELECT count(*) n FROM qa_inspection_requests").n, count);
    db.exec(sql("up"));
    const { id: _, ...now } = page(id).decisions[0], { id: __, ...was } = before;
    assert.deepEqual(now, was);
    assert.equal(one("SELECT count(*) n FROM qa_request_lines l JOIN qa_inspection_requests r ON r.id=l.request_id WHERE r.result IS NOT NULL AND l.decision_id IS NULL").n, 0);
  });
});
