// ERP-103: a Request for Inspection raised from the work. The demo stands on
// 18 Dec 2026, 10:40. The columns C1 to C6 of the demo drawing get a level of their
// own here, so that the demo requests stay as they are.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { workHolds } from "../src/server/modules/core/workHolds.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { decide } from "../src/server/modules/qa/requests.js";
import { withSite } from "../src/server/modules/site/index.js";
import { countedRows, sheetPaper } from "../src/server/modules/site/measures.js";
import { store } from "../src/server/modules/updates/store.js";
const deps = withQa(withCtr(withSite(withEngg({ ...base, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  count = (table) => one("SELECT count(*) n FROM " + table).n,
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  rfis = "qa/inspection-requests",
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } };
let desk, shot = 0, work, ids, points;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "rfi-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  body = (who, more = {}) => ({ requestedFor: later(5), photoIds: photos(who, more.projectId ?? lake, 2), ...more }),
  // The inspection of a request from its start to its decision.
  judge = (who, id, more = {}) => {
    const x = call(startInspection, who, {}, { id });
    if (x.lines.length)
      call(saveAnswers, who, { version: x.version, answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.kind === "VALUE" && { valueMilli: l.most }) })) }, { id: x.id });
    const row = s.find("qa_inspection_requests", id);
    return call(decide, who, { version: row.version, result: "APPROVED", place: place[row.project_id], photoIds: photos(who, row.project_id, 3), ...more }, { id });
  };
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
// The server of the tests starts after the hooks, so the ground is a test of its own.
test("the ground: a level of columns with three planned points", async () => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = qaDesk(db, { mode: "test", demo: true });
  const kiran = await as("kiran.j"),
    columns = item("WI-0102"),
    made = await kiran("site/desk", "POST", {
      action: "assign",
      projectId: lake,
      kind: "PLAN",
      title: "Columns C1 to C6, level 13",
      ownerId: "CLS:raju.b",
      wbsCode: columns.wbs_code,
      location: "Tower B · Columns, level 13",
      drawingRefs: JSON.parse(columns.drawing_refs_json),
      dueOn: "2026-12-19",
      day: "2026-12-19",
    });
  work = s.find("site_work_items", made.id);
  const itp = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id;
  points = call(planPoints, "sunitha.k", {
    itpId: itp,
    wbsCode: columns.wbs_code,
    location: "Tower B · Columns, level 13",
    steps: [{ no: 2, title: "Level 13 reinforcement" }, { no: 1, title: "Level 13 shuttering" }, { no: 6, title: "Level 13 curing" }],
  }).map((id) => s.find("qa_planned_points", id));
  ids = Object.fromEntries(
    db.prepare("SELECT e.code,e.id FROM engg_elements e JOIN engg_drawing_revisions r ON r.id=e.revision_id WHERE r.superseded_at IS NULL AND e.project_id=? AND e.code IN ('C1','C2','C3','C4')").all(lake).map((e) => [e.code, e.id]),
  );
  assert.deepEqual([points.length, Object.keys(ids).length], [3, 4]);
});
const pick = async (who, codes) => {
  const me = await as(who),
    q = "site/selection?workItemId=" + work.id + "&day=2026-12-19",
    now = await me(q);
  return me("site/selection", "PUT", { workItemId: work.id, day: "2026-12-19", version: now.version, elements: codes.map((c) => ids[c]) });
};
const form = async (who, more = "") => (await as(who))(rfis + "/draft?projectId=" + lake + "&workItemId=" + work.id + "&day=2026-12-19" + more);

test("the form is filled from the work, for each purpose, and saves nothing", async () => {
  await pick("raju.b", ["C1", "C2"]);
  const before = count("qa_inspection_requests"),
    x = await form("raju.b");
  assert.deepEqual([x.workItem.reference, x.location, x.wbsCode, x.wbsName, x.elements], [work.reference, "Tower B · Columns, level 13", lake + ".03.004", s.one("SELECT name FROM proj_wbs WHERE code=?", lake + ".03.004").name, ["C1", "C2"]]);
  // Only steel can be asked for now, so it is chosen. The others say why not.
  assert.deepEqual(x.purposes.choices.map((c) => [c.purpose, c.canChoose, c.waitsFor]), [["STEEL", true, null], ["SHUTTERING", false, "Level 13 reinforcement"], ["CONCRETE", false, "Level 13 reinforcement"]]);
  assert.equal(x.purposes.chosen, "STEEL");
  assert.deepEqual([x.point.itp, x.point.stepNo, x.point.pointType, x.checklist.reference, x.checklist.lines.length], ["ITP-RCC-01", 2, "HOLD", "CL-REBAR", 4]);
  assert.ok(x.drawings.some((d) => d.drawingNo === "LVR-STR-TB-208" && d.revision === "B" && !d.supersededAt));
  // Bars and concrete of the two columns from the approved sheet, each on its own line.
  const sum = (unit) => x.quantities.filter((q) => q.unit === unit).reduce((n, q) => n + q.milli, 0);
  assert.deepEqual([sum("MT"), sum("m³")], [255, 2550]);
  assert.deepEqual([x.whose.own, x.number, x.noticeHours, x.photos, x.requester.name, x.missing], [true, null, 4, 2, "Raju B", []]);
  assert.equal(x.earliest, "2026-12-18T09:30:00.000Z");
  assert.deepEqual(x.inspectors.map((p) => p.name), ["Deepa S", "Sunitha K"]);
  // Another purpose keeps the elements and still saves nothing.
  const other = await form("raju.b", "&purpose=CONCRETE");
  assert.deepEqual([other.elements, other.point.title], [["C1", "C2"], "Level 13 curing"]);
  assert.equal(count("qa_inspection_requests"), before);
  // An element with another WBS code gets a request of its own.
  db.prepare("UPDATE engg_elements SET wbs_code=? WHERE id=?").run(lake + ".04.002", ids.C2);
  const parted = await form("raju.b");
  assert.deepEqual([parted.elements, parted.leftOut.map((l) => [l.code, l.reason])], [["C1"], [["C2", "This element has another WBS code"]]]);
  db.prepare("UPDATE engg_elements SET wbs_code=? WHERE id=?").run(lake + ".03.004", ids.C2);
});

test("a draft asks nobody, and one confirmed request is made once", async () => {
  const raju = await as("raju.b"), kiran = await as("kiran.j"),
    images = photos("raju.b", lake, 2),
    draft = await raju(rfis + "/drafts", "POST", { projectId: lake, pointId: points[0].id, workItemId: work.id, elements: ["C1", "C2"], requestedFor: later(6), description: "Cover blocks are placed", photoIds: images });
  assert.deepEqual([draft.state, draft.reference, draft.issuedOn, draft.waitingWith, draft.lines], ["DRAFT", null, null, [], []]);
  assert.equal(s.find("qa_planned_points", points[0].id).state, "PLANNED");
  // The next save changes the same draft. An older version is told so.
  const again = await raju(rfis + "/drafts", "POST", { projectId: lake, pointId: points[0].id, workItemId: work.id, elements: ["C1", "C2"], requestedFor: later(6), description: "Cover blocks are placed, bars are tied", version: draft.version });
  assert.deepEqual([again.id, again.photoIds], [draft.id, images]);
  await raju(rfis + "/drafts", "POST", { projectId: lake, pointId: points[0].id, version: draft.version }, 409);
  // It is of Raju alone: not in the list and not on the page of another person.
  await kiran(rfis + "/" + draft.id, "GET", undefined, 404);
  await kiran(rfis + "/" + draft.id + "/submit", "POST", {}, 404);
  assert.ok(!(await kiran(rfis + "?projectId=" + lake)).rows.some((r) => r.id === draft.id));
  assert.ok((await raju(rfis + "?projectId=" + lake + "&list=mine")).rows.some((r) => r.id === draft.id));
  assert.equal((await form("raju.b")).draft.id, draft.id);
  // Sent. The answer that got lost on the way comes again, with the same number.
  const k = key(),
    sent = await raju(rfis + "/" + draft.id + "/submit", "POST", { version: again.version }, 200, k),
    [rows, numbers] = [count("qa_inspection_requests"), one("SELECT max(reference) n FROM qa_inspection_requests").n],
    replayed = await raju(rfis + "/" + draft.id + "/submit", "POST", { version: again.version }, 200, k);
  assert.deepEqual([sent.id, sent.state, sent.issuedOn, sent.issuedZone, sent.description], [draft.id, "SUBMITTED", "2026-12-18", "Asia/Kolkata", "Cover blocks are placed, bars are tied"]);
  assert.match(sent.reference, /^RFI-\d{4}$/);
  assert.deepEqual([replayed.reference, replayed.issuedAt, count("qa_inspection_requests"), one("SELECT max(reference) n FROM qa_inspection_requests").n], [sent.reference, sent.issuedAt, rows, numbers]);
  await raju(rfis + "/" + draft.id + "/submit", "POST", {}, 409);
  assert.equal(count("wf_instances WHERE doc_id='" + draft.id + "'"), 1);
  // What the server filled in: the step, the checklist, the drawing, the budget line.
  const row = s.find("qa_inspection_requests", draft.id);
  assert.deepEqual([row.point_id, row.step_no, row.point_type, row.purpose, row.work_item_id, JSON.parse(row.checklist_json).length], [points[0].id, 2, "HOLD", "STEEL", work.id, 4]);
  const { n, id } = one("SELECT count(*) n,min(l.id) id FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id WHERE l.project_id=? AND l.wbs_code=? AND d.kind='BUDGET' AND d.state='APPROVED' AND l.deleted_at IS NULL AND d.deleted_at IS NULL", lake, lake + ".03.004");
  assert.equal(row.budget_line_id, n === 1 ? id : null);
  assert.deepEqual(sent.lines.map((l) => [l.element, l.state]), [["C1", "OPEN"], ["C2", "OPEN"]]);
  // The page, with the pinned quantities and their source.
  const page = await kiran(rfis + "/" + draft.id);
  assert.deepEqual([page.whose.own, page.workItem.reference, page.itp, page.checklistNo], [true, work.reference, "ITP-RCC-01", "CL-REBAR Rev 0"]);
  assert.deepEqual(page.quantities.filter((q) => q.unit === "MT").map((q) => [q.element, q.milli, q.sheet, q.drawing]), [["C1", 120, "EQS-0001", "LVR-STR-TB-208 Rev B"], ["C2", 135, "EQS-0001", "LVR-STR-TB-208 Rev B"]]);
});

test("one open request for an element; the rest can be asked for", async () => {
  const raju = await as("raju.b"), kiran = await as("kiran.j"),
    open = one("SELECT reference FROM qa_inspection_requests WHERE point_id=? AND state='SUBMITTED'", points[0].id).reference,
    ask = (me, who, elements, status = 201) => me(rfis, "POST", body(who, { projectId: lake, pointId: points[0].id, workItemId: work.id, elements }), status);
  await ask(raju, "raju.b", ["C2", "C3"], 409);
  // The whole place holds C1 and C2 too.
  await ask(raju, "raju.b", [], 409);
  await pick("raju.b", ["C2", "C3"]);
  const x = await form("raju.b");
  assert.deepEqual([x.elements, x.leftOut.map((l) => [l.code, l.reason, l.request.reference])], [["C3"], [["C2", "A request is open", open]]]);
  // An element that the drawing does not show.
  await ask(raju, "raju.b", ["C99"], 422);
  const third = await ask(kiran, "kiran.j", ["C3"]);
  assert.deepEqual(third.lines.map((l) => l.element), ["C3"]);
  // Both people at once: one of them has it.
  const both = await Promise.allSettled([ask(raju, "raju.b", ["C4"]), ask(kiran, "kiran.j", ["C4"])]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
});

test("an element that passes clears no other one, and holds the next step for the rest", async () => {
  const raju = await as("raju.b"),
    first = one("SELECT r.* FROM qa_inspection_requests r JOIN qa_request_lines l ON l.request_id=r.id WHERE l.point_id=? AND l.element='C1'", points[0].id),
    shutter = (elements, status) => raju(rfis, "POST", body("raju.b", { projectId: lake, pointId: points[1].id, workItemId: work.id, elements }), status);
  await shutter(["C1"], 422);
  judge("sunitha.k", first.id);
  assert.deepEqual([s.find("qa_planned_points", points[0].id).state, s.find("qa_inspection_requests", first.id).state], ["REQUESTED", "APPROVED"]);
  // C3 is not decided yet: its shuttering waits, that of C1 does not.
  await shutter(["C1", "C3"], 422);
  await pick("raju.b", ["C1", "C2", "C3"]);
  const at = async (code) => {
    const x = await raju(rfis + "/elements?workItemId=" + work.id + "&day=2026-12-19");
    return x.purposes.map((p) => p.states.find((e) => e.code === code).word);
  };
  assert.deepEqual(await at("C1"), ["Cleared", "Not asked yet", "Later"]);
  assert.deepEqual(await at("C3"), ["Waiting for inspection", "Waits for an earlier hold point", "Later"]);
  const next = await shutter(["C1"], 201);
  assert.equal(next.purpose, "SHUTTERING");
  // Planning: the concrete of a column needs both, on the revision in use.
  const needs = async () => {
    const n = await raju("site/needs?workItemId=" + work.id + "&day=2026-12-19");
    return Object.fromEntries(n.lines.filter((l) => l.kind === "CONCRETE").map((l) => [l.elementCode, [l.clearance.cleared, l.clearance.reason]]));
  };
  assert.deepEqual((await needs()).C1, [false, "Waiting for inspection"]);
  judge("sunitha.k", next.id);
  assert.deepEqual(await needs(), { C1: [true, "Every step before the pour is cleared"], C2: [false, "Not asked yet"], C3: [false, "Waiting for inspection"] });
  const rev = JSON.parse(s.find("qa_inspection_requests", next.id).drawing_refs_json);
  db.prepare("UPDATE qa_inspection_requests SET drawing_refs_json='[]' WHERE id=?").run(next.id);
  assert.deepEqual((await needs()).C1, [false, "Inspected on another revision of the drawing"]);
  db.prepare("UPDATE qa_inspection_requests SET drawing_refs_json=? WHERE id=?").run(JSON.stringify(rev), next.id);
});

test("less notice than the rule needs a reason, and the Construction Manager hears of it", async () => {
  const gopal = await as("gopal.k"),
    cap = one("SELECT id FROM qa_planned_points WHERE title='Pile cap P8 reinforcement'").id,
    soon = { projectId: bridge, requestedFor: "2026-12-18T07:30:00.000Z" },
    refused = await fetchError(gopal, rfis, body("gopal.k", { ...soon, pointId: cap }));
  assert.deepEqual([refused.status, refused.fields.urgentReason], [422, "Give 4 hours of notice, or say why it is urgent"]);
  assert.equal((await fetchError(gopal, rfis, { ...body("gopal.k", { projectId: bridge, pointId: cap }), photoIds: photos("gopal.k", bridge, 1) })).fields.photoIds, "Add at least 2 photos");
  const urgent = await gopal(rfis, "POST", body("gopal.k", { ...soon, pointId: cap, urgentReason: "The cage of the cap stands since this morning" }), 201),
    task = s.find("ui_work_items", "qa-urgent:" + urgent.id);
  assert.deepEqual([task.title, one("SELECT name FROM iam_users WHERE id=?", task.user_id).name, task.completed_at], [urgent.reference + ": urgent inspection", "Srikanth M", null]);
  assert.deepEqual(urgent.waitingWith, ["Deepa S", "Rajesh V"]);
  judge("rajesh.v", urgent.id);
  // Decided: the task is done. The point waits for the client's signature still.
  assert.equal(s.find("ui_work_items", task.id).completed_at === null, s.find("qa_inspection_requests", urgent.id).state === "WITNESS");
});
async function fetchError(me, path, sent) {
  try {
    await me(path, "POST", sent, 201);
  } catch (e) {
    const error = JSON.parse(e.message.slice(e.message.indexOf("{"), e.message.lastIndexOf("}") + 1));
    return { status: Number(/(\d{3}) !== 201/.exec(e.message)?.[1] ?? e.actual), fields: error.details?.fields ?? {}, message: error.message };
  }
  throw Error("not refused");
}

test("the work desk raises it, and an old drawing is refused", async () => {
  const raju = await as("raju.b"), slab = item("WI-0101"),
    old = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='B'").id,
    refused = await fetchError(raju, "site/desk/" + slab.id + "/rfi", body("raju.b", { drawingRefs: [{ revisionId: old }] }));
  assert.match(refused.message, /LVR-STR-TB-112 Rev B is superseded by Rev C/);
  assert.ok(Object.keys(refused.fields)[0].startsWith("drawingRefs."));
  const made = await raju("site/desk/" + slab.id + "/rfi", "POST", body("raju.b"), 201),
    order = s.find("ctr_work_orders", slab.work_order_id ?? s.find("ctr_work_order_items", slab.work_order_item_id).work_order_id);
  assert.deepEqual([made.title, made.workItemId, made.subcontractorId, made.workOrderItemId], ["Slab 14 reinforcement", slab.id, order.subcontractor_id, slab.work_order_item_id]);
  assert.ok(made.drawings.some((d) => d.drawingNo === "LVR-STR-TB-112" && d.revision === "C"));
  const page = await raju(rfis + "/" + made.id);
  assert.deepEqual([page.whose.own, page.whose.workOrder], [false, order.reference]);
  assert.equal(page.whose.subcontractor, s.find("mdm_catalog", s.find("ctr_subcontractors", order.subcontractor_id).partner_id).name);
  // The option of the project.
  call(putSettings, "ramesh.p", { key: "qa.opt.rfi_from_desk", projectId: lake, value: false, reason: "For this test" });
  assert.equal((await fetchError(raju, "site/desk/" + slab.id + "/rfi", body("raju.b"))).message, "RFIs from the work desk are switched off");
  call(putSettings, "ramesh.p", { key: "qa.opt.rfi_from_desk", projectId: lake, value: true, reason: "For this test" });
});

test("a re-inspection carries the work on and closes the first one when it is approved", async () => {
  const raju = await as("raju.b"),
    first = one("SELECT r.* FROM qa_inspection_requests r JOIN qa_planned_points p ON p.id=r.point_id WHERE p.title='Slab 14 reinforcement' AND r.state='SUBMITTED'");
  await raju(rfis + "/" + first.id + "/reinspect", "POST", body("raju.b"), 409);
  judge("sunitha.k", first.id, { result: "REJECTED", reasonCode: "COVER", remark: "Cover blocks missing at grid 4", next: "CORRECTED", correction: "Cover blocks are placed today" });
  const x = await raju(rfis + "/draft?projectId=" + lake + "&reinspectionOfId=" + first.id);
  assert.deepEqual([x.before.reference, x.before.remark, x.point.title], [first.reference, "Cover blocks missing at grid 4", "Slab 14 reinforcement"]);
  const next = await raju(rfis + "/" + first.id + "/reinspect", "POST", body("raju.b"), 201);
  assert.deepEqual([next.attempt, next.reinspectionOfId, next.workItemId, next.workOrderItemId, next.drawings.map((d) => d.revisionId)], [2, first.id, first.work_item_id, first.work_order_item_id, JSON.parse(first.drawing_refs_json).map((d) => d.revisionId)]);
  assert.notEqual(next.reference, first.reference);
  assert.equal(s.find("qa_inspection_requests", first.id).state, "REJECTED");
  await raju(rfis + "/" + first.id + "/reinspect", "POST", body("raju.b"), 409);
  judge("sunitha.k", next.id);
  const [a, b] = [await raju(rfis + "/" + first.id), await raju(rfis + "/" + next.id)];
  assert.deepEqual([a.state, a.result, a.after.reference, b.before.reference, b.before.remark], ["CLOSED", "REJECTED", next.reference, first.reference, "Cover blocks missing at grid 4"]);
  // The register keeps the failure.
  assert.ok((await raju(rfis + "?projectId=" + lake + "&list=rejected")).rows.some((r) => r.reference === first.reference));
});

test("a measured row waits for its RFI while the option is on", () => {
  const g = { deps, actor: actor("ramesh.p"), s: store(deps, actor("ramesh.p")), projectId: lake },
    row = { id: "x", wbsCode: lake + ".03.004", activityId: null, location: "Lakeview Residency · Tower B, columns level 12" },
    wait = () => workHolds(g, [row]).get("x");
  assert.deepEqual(wait(), { word: "Waiting for RFI", reason: "Columns C1 to C24, level 12 shuttering and cover", reference: "RFI-0144", requestId: request("RFI-0144").id });
  assert.equal(workHolds(g, [{ ...row, location: "Tower B, slab 13" }]).size, 0);
  // The sheet of the day says it on its row, and the row does not count.
  const seen = one("SELECT * FROM site_daily_measures LIMIT 1") ?? null;
  assert.equal(seen, null);
  db.exec("SAVEPOINT m");
  try {
    db.exec("PRAGMA defer_foreign_keys=ON");
    const day = { project_id: lake, day: "2026-12-18" },
      sheet = s.save("site_daily_measure_sheets", { ...day, reference: "DMS-9001", state: "APPROVED" }, null, undefined, false),
      cols = db.prepare("PRAGMA table_info(site_daily_measures)").all(),
      line = Object.fromEntries(cols.filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, /INT/.test(c.type) ? 0 : ""]));
    for (const k of ["id", "company_id", "created_at", "created_by", "updated_at", "updated_by", "version"]) delete line[k];
    s.save("site_daily_measures", { ...line, ...day, sheet_id: sheet, activity_id: one("SELECT id FROM plan_activities WHERE project_id=? LIMIT 1", lake).id, location: "Tower B, columns level 12", wbs_code: row.wbsCode, unit: "m²", quantity_milli: 5000, planned_qty: 0, done_by: "OWN", owner_id: "CLS:raju.b", state: "APPROVED" }, null, undefined, false);
    const paper = () => sheetPaper(g, s.find("site_daily_measure_sheets", sheet)),
      counted = () => countedRows(g, db.prepare("SELECT * FROM site_daily_measures WHERE sheet_id=?").all(sheet)).length;
    assert.deepEqual([paper().rows[0].waiting.word, paper().rows[0].waiting.reference, counted()], ["Waiting for RFI", "RFI-0144", 0]);
    call(putSettings, "ramesh.p", { key: "qa.opt.measure_needs_rfi", projectId: lake, value: false, reason: "For this test" });
    assert.deepEqual([paper().rows[0].waiting, counted(), wait()], [null, 1, undefined]);
  } finally {
    db.exec("ROLLBACK TO m; RELEASE m");
  }
});

test("a step without one of the three purposes is found from the place", async () => {
  const gopal = await as("gopal.k"),
    x = await gopal(rfis + "/draft?projectId=" + bridge + "&location=" + encodeURIComponent("Pier P8, pile P8-2")),
    bore = await gopal(rfis + "/draft?projectId=" + bridge + "&location=" + encodeURIComponent("Pier P8, pile P8-1"));
  // The cage of P8-2 is steel and comes next there. At P8-1 only the boring depth is left.
  assert.deepEqual([x.point.title, bore.point.title, bore.point.purpose], ["Pile P8-2 cage and cover", "Pile P8-1 boring depth and founding strata", null]);
});

test("an entry without signal is judged by its own time and made once", async () => {
  const mahender = await as("mahender.g"),
    point = one("SELECT id FROM qa_planned_points WHERE title='Pile P8-2 cage and cover'").id,
    made = later(-6),
    entry = body("mahender.g", { projectId: bridge, pointId: point, requestedFor: later(-1), offline: { madeAt: made } }),
    k = key(),
    first = await mahender(rfis, "POST", entry, 201, k),
    rows = count("qa_inspection_requests"),
    again = await mahender(rfis, "POST", entry, 201, k);
  assert.deepEqual([again.id, again.reference, count("qa_inspection_requests")], [first.id, first.reference, rows]);
  // Both times stay: when it was made, and when the server issued it.
  assert.deepEqual([first.raisedOffline, first.madeAt, first.issuedAt > made], [true, made, true]);
  assert.ok(first.drawings.length, "the drawings come with the sync");
});

test("the register: lists, filters, whole days and nobody else's project", async () => {
  const kiran = await as("kiran.j"), sunitha = await as("sunitha.k"), ramesh = await as("ramesh.p"),
    q = rfis + "?projectId=" + lake,
    all = await kiran(q),
    names = (x) => x.rows.map((r) => r.reference);
  assert.deepEqual([all.rows.length, all.total], [Math.min(50, all.counts.all), all.counts.all]);
  const waits = all.rows.find((r) => r.reference === "RFI-0144");
  assert.deepEqual([waits.waitingWith, waits.stateWord, waits.minutesPast < 0, waits.drawings[0], waits.raisedBy], [["Sunitha K"], "Waiting for inspection", true, "LVR-STR-TB-208 Rev B", "Raju B"]);
  // December of the demo: 8 first requests decided, 7 of them approved.
  const december = await kiran(q + "&from=2026-12-01&to=2026-12-17&size=100");
  const firsts = december.rows.filter((r) => r.attempt === 1 && r.result);
  assert.deepEqual([firsts.length, firsts.filter((r) => r.result === "APPROVED").length], [8, 7]);
  const rejected = await kiran(q + "&list=rejected&to=2026-12-17");
  assert.deepEqual(names(rejected), ["RFI-0136"]);
  assert.equal(december.rows.find((r) => r.reference === "RFI-0137").reinspectionOf, "RFI-0136");
  // A planned point has no number.
  assert.ok((await kiran(q + "&list=planned")).rows.every((r) => r.itemKind === "PLANNED" && r.reference === null && r.plannedOn));
  assert.deepEqual(names(await kiran(q + "&purpose=STEEL&to=2026-12-13")), ["RFI-0137", "RFI-0136"]);
  assert.ok((await sunitha(q + "&waitingWith=me")).rows.every((r) => r.waitingWith.includes("Sunitha K")));
  assert.equal((await kiran(q + "&waitingWith=me")).rows.length, 0);
  assert.deepEqual(names(await kiran(q + "&element=B15")), ["RFI-0137", "RFI-0136"]);
  await kiran(q + "&from=2026-12-18&to=2026-12-17", "GET", undefined, 422);
  await kiran(q + "&from=18-12-2026", "GET", undefined, 422);
  await kiran(q + "&basis=EDITED", "GET", undefined, 422);
  // Who works on one project sees one, also with "all".
  assert.ok((await kiran(rfis + "?projectId=all&size=100")).rows.every((r) => r.projectId === lake));
  // The activities count what the ITPs ask for, once.
  const places = await ramesh(rfis + "/activities?projectId=" + lake),
    level = places.rows.find((r) => r.location === "Tower B · Columns, level 13");
  assert.deepEqual([level.required, level.cleared, level.points.map((p) => [p.state, p.partial])], [3, 0, [["OPEN", true], ["FREE", true], ["FREE", false]]]);
  assert.ok(places.rows.every((r) => r.required === r.cleared + r.waiting + r.inspecting + r.rejected + r.unasked));
});

test("the period report counts local days, each quantity once, and prints the same rows", async () => {
  const ramesh = await as("ramesh.p"), raju = await as("raju.b"),
    q = "qa/reports/rfi-register?projectId=" + lake,
    day = (basis) => ramesh(q + "&from=2026-12-18&to=2026-12-18&basis=" + basis),
    issued = await day("ISSUED"), done = await day("FINALIZED");
  // RFI-0144 is not finished: it has an RFI date and no finalized date.
  assert.ok(issued.rows.some((r) => r.reference === "RFI-0144"));
  assert.ok(!done.rows.some((r) => r.reference === "RFI-0144"));
  assert.ok(done.rows.every((r) => r.finalizedAt) && done.openOnes >= 1);
  // Steel and shuttering of C1 are two attempts on one quantity.
  const c1 = done.rows.filter((r) => r.elements.some((e) => e.element === "C1"));
  assert.deepEqual(c1.map((r) => r.purpose).sort(), ["SHUTTERING", "STEEL"]);
  const bars = (x) => x.totals.quantities.filter((y) => y.unit === "MT").reduce((n, y) => n + y.milli, 0);
  assert.equal(bars(done), 120 + 135);
  // The next midnight is out, the minute before is in.
  const id = done.rows[0].id, was = s.find("qa_inspection_requests", id).finalized_at,
    at = async (time) => {
      db.prepare("UPDATE qa_inspection_requests SET finalized_at=? WHERE id=?").run(time, id);
      return (await day("FINALIZED")).rows.some((r) => r.id === id);
    };
  assert.deepEqual([await at("2026-12-17T18:30:00.000Z"), await at("2026-12-18T18:29:59.000Z"), await at("2026-12-18T18:30:00.000Z"), await at("2026-12-17T18:29:59.000Z")], [true, true, false, false]);
  await at(was);
  assert.equal((await ramesh(q + "&from=2025-01-01&to=2025-01-31")).totals.requests, 0);
  await ramesh(q + "&from=2026-12-18", "GET", undefined, 422);
  await ramesh("qa/reports/rfi-form?projectId=" + lake + "&from=2026-12-18&to=2026-12-18", "GET", undefined, 404);
  await raju(q + "&from=2026-12-18&to=2026-12-18", "GET", undefined, 403);
  await raju("qa/reports/rfi-register", "GET", undefined, 403);
  await ramesh("qa/reports/rfi-register?projectId=" + bridge + "&from=2026-12-18&to=2026-12-18", "GET", undefined, 403);
  const pdf = await ramesh(q + "&from=2026-12-18&to=2026-12-18&format=pdf"),
    xlsx = await ramesh(q + "&from=2026-12-18&to=2026-12-18&format=xlsx");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(xlsx.subarray(0, 2).toString(), "PK");
});

test("people write to each other on a request, and nothing is decided there", async () => {
  const raju = await as("raju.b"), id = request("RFI-0144").id,
    page = await raju(rfis + "/" + id + "/comments", "POST", { words: "The staircase side is ready first" }, 201);
  assert.deepEqual(page.comments.map((c) => [c.by, c.words]), [["Raju B", "The staircase side is ready first"]]);
  assert.equal(page.state, "SUBMITTED");
  await raju(rfis + "/" + id + "/comments", "POST", { words: " " }, 422);
  await (await as("gopal.k"))(rfis + "/" + id + "/comments", "POST", { words: "Hello" }, 404);
});

test("without the right to raise the server refuses", async () => {
  const sunitha = await as("sunitha.k"), id = request("RFI-0144").id;
  await sunitha(rfis, "POST", { projectId: lake, pointId: points[2].id }, 403);
  await sunitha(rfis + "/drafts", "POST", { projectId: lake, pointId: points[2].id }, 403);
  await sunitha(rfis + "/" + id + "/reinspect", "POST", {}, 403);
  await sunitha(rfis + "/" + id + "/submit", "POST", {}, 403);
  await (await as("ramya.d"))("site/desk/" + work.id + "/rfi", "POST", {}, 403);
  // Another person's draft cannot be dropped; the own one can, and is gone.
  const raju = await as("raju.b"), kiran = await as("kiran.j"),
    core = one("SELECT id FROM qa_planned_points WHERE title='Lift core walls, level 12 shuttering'").id,
    draft = await raju(rfis + "/drafts", "POST", { projectId: lake, pointId: core });
  await kiran(rfis + "/" + draft.id + "/discard", "POST", {}, 404);
  await raju(rfis + "/" + draft.id + "/discard", "POST", {});
  await raju(rfis + "/" + draft.id, "GET", undefined, 404);
  // The bridge is no project of Raju.
  await (await as("raju.b"))(rfis, "POST", { projectId: bridge, pointId: one("SELECT id FROM qa_planned_points WHERE title='Pile cap P8 shuttering'").id }, 403);
});
