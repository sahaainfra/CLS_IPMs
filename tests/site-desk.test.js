import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteDeskRows } from "../seeds/demo/siteDesk.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { addElements } from "../src/server/modules/engg/elements.js";
import { withSite } from "../src/server/modules/site/index.js";
import {
  registerClearanceSource,
  registerCoverSource,
} from "../src/server/modules/site/needs.js";
import { dropCover } from "../src/server/modules/site/coverage.js";
import { dropClearance } from "../src/server/modules/qa/clearance.js";
import { deskNotices } from "../src/server/modules/site/deskNotices.js";
import { sendSheet } from "../src/server/modules/site/measures.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { transaction } from "../src/server/platform/db/index.js";
import { emit } from "../src/server/platform/events/index.js";
import { store } from "../src/server/modules/updates/store.js";
import { quantityType, remainder, sumUp } from "../src/shared/siteDesk.js";
const deps = withSite(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  lake = "LVR-A",
  bridge = "NH44-B";
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
// One action on the desk, with the version that the item has now.
const act = async (name, id, action, more = {}, status = 200, k = key()) =>
  (await as(name))("site/desk", "POST", { id, version: s.find("site_work_items", id).version, action, ...more }, status, k);
const assign = async (name, more = {}, status = 200) =>
  (await as(name))(
    "site/desk",
    "POST",
    { action: "assign", projectId: lake, kind: "TASK", title: "Test work", dueOn: "2026-12-19", ...more },
    status,
  );
// A second row like one that is there, with the changes that make it another.
const copy = (table, row, change) => {
  const x = { ...row, ...change };
  db.prepare(`INSERT INTO ${table}(${Object.keys(x).join()}) VALUES (${Object.keys(x).map(() => "?").join()})`).run(...Object.values(x));
  return x.id;
};
const photo = (login) => {
  const old = one("SELECT f.* FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.purpose='PROGRESS' WHERE f.mime LIKE 'image/%' LIMIT 1"),
    meta = one("SELECT * FROM core_file_meta WHERE file_id=?", old.id),
    id = copy("core_files", old, { id: key(), request_key: key(), created_by: "CLS:" + login, project_id: lake });
  copy("core_file_meta", meta, { ...("id" in meta && { id: key() }), file_id: id, entity_type: null, entity_id: null });
  return id;
};
test.before(() => now("2026-12-18T06:30:00Z"));

test("the demo desk of 18 Dec 2026 in the shape the page reads", async () => {
  assert.equal(seedSiteDeskRows(db, base.config), 0);
  assert.throws(() => seedSiteDeskRows(db, { ...base.config, demo: false }), /disabled/);
  const kiran = await as("kiran.j"),
    desk = await kiran("site/desk?projectId=" + lake);
  assert.deepEqual(
    [desk.me.name, desk.today, desk.counts],
    ["Kiran J", "2026-12-18", { monitoring: 7, overdue: 1, approvals: 0, requests: 0, chat: 0 }],
  );
  assert.deepEqual(desk.rows.map((r) => r.reference), ["WI-0099", "WI-0104", "WI-0105", "WI-0101", "WI-0102", "WI-0106", "WI-0107"]); // The slab edge of 19 and 21 Dec (ERP-117)
  assert.deepEqual(desk.rows.filter((r) => r.overdue).map((r) => r.reference), ["WI-0099"]);
  assert.deepEqual(desk.filters, { open: 7, overdue: 1, today: 4, done: 2 });
  const slab = desk.rows.find((r) => r.reference === "WI-0101");
  assert.deepEqual(
    [slab.kind, slab.state, slab.owner.name, slab.holder.name, slab.crew, slab.crewNeeded, slab.crewWord, slab.actual, slab.planned, slab.unit, slab.foreman],
    ["PLAN", "WORKING", "Kiran J", "Raju B", 26, 34, "Short", 2500, 2540, "MT", "Srinivas B"],
  );
  assert.deepEqual(slab.drawingRefs.map((r) => r.drawingNo + " " + r.revision), ["LVR-STR-TB-112 C"]);
  assert.deepEqual(slab.history.map((h) => h.action), ["assign", "start", "progress"]);
  assert.deepEqual(desk.people.map((p) => p.name), ["Anitha R", "Kiran J", "Raju B"]);
  // The reviewer and the owner see the photos of the supervisor.
  assert.equal(Object.values((await kiran("site/desk/" + slab.id)).photos).filter((p) => p.small && p.by === "Raju B").length, 3);
  // The cost is for those who may see the budget.
  assert.equal((await kiran("site/desk/" + slab.id)).figures, null);
  const pm = await (await as("ramesh.p"))("site/desk/" + slab.id);
  assert.deepEqual(pm.figures, { labourPaise: 1550000, materialPaise: -267800 });
  assert.deepEqual([pm.activity.code, pm.order.reference, pm.pages], ["LVR-A.04.002-TB-S14", "WOP-0001", { safety: true, requisition: true, labour: true, measure: true, hindrance: false, raiseRfi: false }]);
  const done = await kiran("site/desk?tab=requests&filter=done&projectId=" + lake);
  assert.deepEqual(done.rows.map((r) => [r.reference, r.state]), [["WI-0103", "CLOSED"]]);
  const gopal = await (await as("gopal.k"))("site/desk?projectId=" + bridge),
    starters = gopal.rows.find((r) => r.reference === "WI-0206");
  assert.equal(gopal.counts.monitoring + gopal.counts.requests, 8); // With the welding of ERP-115, which waits for its permit, and the pit of pile cap P8 on 21 Dec (ERP-117)
  assert.deepEqual([starters.state, starters.blockedBy.number, starters.blockedBy.note], ["BLOCKED", "TQ-0015", "waiting for TQ-0015"]);
});
test("daily planning: seven days and the month by unit, never one sum", async () => {
  const p = await (await as("kiran.j"))("site/planning?projectId=" + lake);
  assert.deepEqual([p.today, p.tomorrow, p.week.from, p.month.from], ["2026-12-18", "2026-12-19", "2026-12-12", "2026-12-01"]);
  const units = p.week.units.map((u) => [u.unit, u.actual, u.planned]);
  assert.deepEqual(units, [["MT", 7500, 7620], ["m²", 96000, 120000]]);
  assert.deepEqual(p.rows.map((r) => [r.reference, r.carried]), [["WI-0101", false], ["WI-0102", false]]);
  // Tomorrow has what is not finished today.
  const next = await (await as("kiran.j"))("site/planning?projectId=" + lake + "&day=2026-12-19");
  assert.deepEqual(next.rows.map((r) => [r.reference, r.carried]), [["WI-0101", true], ["WI-0102", true], ["WI-0106", false]]);
  await (await as("kiran.j"))("site/planning?day=tomorrow", "GET", undefined, 422);
});
test("project scope and rights hold on the server", async () => {
  const id = item("WI-0101").id,
    qs = await as("pavan.r");
  for (const path of ["site/desk", "site/desk/" + id, "site/desk/form?projectId=" + lake, "site/planning", "site/needs", "site/needs?workItemId=" + id])
    await qs(path, "GET", undefined, 403);
  await qs("site/desk", "POST", { action: "assign", projectId: lake }, 403);
  const gopal = await as("gopal.k");
  await gopal("site/desk?projectId=" + lake, "GET", undefined, 403);
  await gopal("site/desk/" + id, "GET", undefined, 404);
  await gopal("site/needs?workItemId=" + id, "GET", undefined, 404);
  await gopal("site/desk", "POST", { id, action: "comment", note: "Hello", version: 3 }, 404);
  // A Site Supervisor sees the own work only, and gives work to nobody else.
  const raju = await (await as("raju.b"))("site/desk");
  assert.deepEqual(raju.rows.map((r) => r.reference), ["WI-0101", "WI-0102", "WI-0106", "WI-0107"]);
  await assign("raju.b", { ownerId: "CLS:kiran.j" }, 403);
  for (const q of ["tab=x", "filter=x", "scope=x", "offset=-1"])
    await (await as("raju.b"))("site/desk?" + q, "GET", undefined, 422);
});
test("every action needs its reason, its proof and the right person", async () => {
  const made = await assign("kiran.j", { ownerId: "CLS:kiran.j", holderId: "CLS:raju.b", reviewerId: "CLS:ramya.d", evidence: "PHOTO", wbsCode: "LVR-A.04.002" }),
    { id } = made;
  // The drawings of the WBS code came along.
  assert.deepEqual([made.state, made.drawingRefs.map((r) => r.drawingNo + " Rev " + r.revision)], ["ASSIGNED", ["LVR-STR-TB-112 Rev C", "LVR-STR-TB-208 Rev B"]]);
  await act("kiran.j", id, "start", {}, 403);
  await act("raju.b", id, "accept");
  await act("raju.b", id, "start");
  await act("raju.b", id, "submit", {}, 422);
  for (const action of ["block", "help", "progress", "comment", "hold", "delegate"])
    await act("raju.b", id, action, action === "block" ? { blockedBy: { kind: "MATERIAL" } } : {}, 422);
  await act("raju.b", id, "block", { note: "No bars" }, 422);
  await act("raju.b", id, "block", { note: "No answer", blockedBy: { kind: "TECHNICAL_QUERY", id: item("WI-0206").blocked_by_json && JSON.parse(item("WI-0206").blocked_by_json).id } }, 422);
  const blocked = await act("raju.b", id, "block", { note: "No bars", blockedBy: { kind: "MATERIAL", number: "SRQ-0014" } });
  assert.deepEqual([blocked.state, blocked.blockedBy.kind, blocked.blockedBy.number], ["BLOCKED", "MATERIAL", "SRQ-0014"]);
  await act("raju.b", id, "unblock");
  const sent = await act("raju.b", id, "submit", { photoIds: [photo("raju.b")] });
  assert.deepEqual([sent.state, sent.holder.name, sent.history.at(-1).photoIds.length], ["REVIEW", "Ramya D", 1]);
  // Only the reviewer closes, and a return says why.
  await act("raju.b", id, "close", {}, 403);
  await act("kiran.j", id, "close", {}, 403);
  await act("ramya.d", id, "return", {}, 422);
  assert.equal((await (await as("ramya.d"))("site/desk?tab=approvals")).counts.approvals, 1);
  assert.equal((await act("ramya.d", id, "return", { note: "Cover blocks missing" })).state, "RETURNED");
  await act("raju.b", id, "start");
  await act("raju.b", id, "submit", {}, 422);
  await act("raju.b", id, "submit", { photoIds: [photo("raju.b")] });
  const closed = await act("ramya.d", id, "close");
  assert.deepEqual([closed.state, closed.actions, closed.hours], ["CLOSED", [], null]);
  await act("raju.b", id, "comment", { note: "Late word" }, 409);
  // Nothing changed without a row of the history.
  const rows = all("SELECT sequence,to_state FROM site_work_item_events WHERE item_id=? ORDER BY sequence", id);
  assert.deepEqual(rows.map(([n]) => n), rows.map((_, i) => i + 1));
  assert.equal(rows.at(-1)[1], "CLOSED");
});
test("a stale version answers with both versions", async () => {
  const { id, version } = await assign("raju.b");
  await act("raju.b", id, "start");
  await (await as("raju.b"))("site/desk", "POST", { id, version, action: "hold", note: "Rain" }, 409);
  assert.equal(s.find("site_work_items", id).state, "WORKING");
});
test("a delegation ends with its last day", async () => {
  const { id } = await assign("raju.b");
  const given = await act("raju.b", id, "delegate", { note: "On leave", toId: "CLS:kiran.j", until: "2026-12-18" });
  assert.deepEqual([given.holder.name, given.delegatedFrom.name, given.delegateUntil], ["Kiran J", "Raju B", "2026-12-18"]);
  const before = clock();
  advance(86400000);
  people.clear();
  const list = await (await as("raju.b"))("site/desk"),
    back = list.rows.find((r) => r.id === id);
  assert.deepEqual([back.holder.name, back.history.at(-1).action], ["Raju B", "delegation_ended"]);
  advance(before - clock());
  people.clear();
});
test("progress writes one draft row of the daily measurement", async () => {
  const { id } = item("WI-0101"),
    k = key(),
    body = { note: "Grid D to F tied", actualMilli: 2540, photoIds: [photo("raju.b")], offline: { madeAt: "2026-12-18T05:00:00Z" }, version: item("WI-0101").version },
    first = await act("raju.b", id, "progress", body, 200, k);
  assert.deepEqual([first.measuredNow.written, first.measuredNow.day, first.measured.state, first.measured.quantity_milli], [true, "2026-12-18", "DRAFT", 2540]);
  // The phone sends the same entry again: one step, one row.
  assert.deepEqual(await act("raju.b", id, "progress", body, 200, k), first);
  const measures = () => all("SELECT r.quantity_milli,r.unit,r.work_item_id,json_array_length(r.proof_files),h.state FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id WHERE r.day='2026-12-18' AND r.deleted_at IS NULL");
  assert.deepEqual(measures(), [[2540, "MT", id, 1, "DRAFT"]]);
  assert.equal(one("SELECT count(*) n FROM site_work_item_events WHERE item_id=? AND action='progress' AND at LIKE '2026-12-18%'", id).n, 1);
  assert.equal(one("SELECT entered_offline n FROM site_work_item_events WHERE item_id=? ORDER BY sequence DESC", id).n, 1);
  // An entry with signal is no entry without signal, unless it came late.
  const flag = async (offline) => {
    await act("raju.b", id, "comment", { note: "Test", offline });
    return one("SELECT entered_offline n FROM site_work_item_events WHERE item_id=? ORDER BY sequence DESC", id).n;
  };
  assert.deepEqual([await flag({ madeAt: new Date(clock()).toISOString(), direct: true }), await flag({ madeAt: new Date(clock() - 600000).toISOString(), direct: true })], [0, 1]);
  // A later figure of the day takes its place and keeps the photos.
  await act("raju.b", id, "progress", { note: "One more bay", actualMilli: 2600, photoIds: [photo("raju.b")] });
  assert.deepEqual(measures(), [[2600, "MT", id, 2, "DRAFT"]]);
  // Work without an activity keeps its progress, and the answer says what is left.
  const columns = await act("raju.b", item("WI-0102").id, "progress", { note: "C19 to C24", actualMilli: 100000 });
  assert.deepEqual([columns.actual, columns.measuredNow.written, columns.measuredNow.reason], [100000, false, "The work has no activity. Enter it in the measurement"]);
  // The measurement went to its check: it is not changed from the desk.
  const sheet = one("SELECT * FROM site_daily_measure_sheets WHERE day='2026-12-18'");
  sendSheet(deps, { actor: actor("raju.b"), params: { id: sheet.id } }, key());
  const late = await act("raju.b", id, "progress", { note: "After the sheet", actualMilli: 2610 });
  assert.deepEqual([late.actual, late.measuredNow], [2610, { written: false, reason: "The measurement of this day is sent already" }]);
  assert.equal(measures()[0][0], 2600);
});
test("the thread of an item: comments, a call to a person and what is new", async () => {
  const { id } = item("WI-0101");
  await act("kiran.j", id, "comment", { note: "Ask Gopal", mentions: ["CLS:gopal.k"] }, 422);
  const said = await act("kiran.j", id, "comment", { note: "Check grid F tomorrow", mentions: ["CLS:raju.b"] });
  assert.equal(said.state, "WORKING");
  const task = () => one("SELECT completed_at,link FROM ui_work_items WHERE id=?", `site-mention:${id}:CLS:raju.b`);
  assert.deepEqual([task().completed_at, task().link], [null, "/site/desk?id=" + id + "&project=" + lake]);
  const raju = await (await as("raju.b"))("site/desk?tab=chat");
  assert.deepEqual([raju.counts.chat, raju.rows.map((r) => [r.reference, r.newComments, r.lastComment])], [1, [["WI-0101", 1, "Check grid F tomorrow"]]]);
  await act("raju.b", id, "comment", { note: "I will" });
  assert.ok(task().completed_at);
  assert.equal((await (await as("raju.b"))("site/desk")).counts.chat, 0);
});
test("reminders: the holder, a day later the reviewer, and the Construction Manager", async () => {
  const words = (name, project) => deskNotices(deps, actor(name), project).map((x) => [x.item.reference, x.word]);
  assert.deepEqual(words("anitha.r", lake), [["WI-0099", "Overdue"]]);
  assert.ok(words("gopal.k", bridge).some(([r, w]) => r === "WI-0204" && w === "Due today"));
  // WI-0206 is blocked since 17 Dec 09:45.
  assert.deepEqual(words("srikanth.m", bridge), [["WI-0206", "Blocked for more than a day"]]);
  const before = clock();
  now("2026-12-20T06:30:00Z");
  assert.ok(words("ramya.d", lake).some(([r, w]) => r === "WI-0101" && w === "Escalated"));
  now(new Date(before).toISOString());
  // On My day and on the Agentic page the same items stand with their links.
  const section = (await (await as("anitha.r"))("ui/my-day")).sections.find((x) => x.code === "siteDesk");
  assert.match(section.rows[0].link, /^\/site\/desk\?id=/);
  const board = await (await as("raju.b"))("ui/agentic"),
    row = board.rows.find((r) => r.id === "site:" + item("WI-0101").id);
  assert.deepEqual([row.stage, row.unit, row.crew, row.needed, row.drawing, row.ownerId], ["Doing", "MT", 26, 34, "LVR-STR-TB-112 Rev C", "CLS:raju.b"]);
  // Another project's work never shows.
  assert.ok(!board.rows.some((r) => r.id === "site:" + item("WI-0201").id));
});
test("an approved weekly plan makes its items once", () => {
  const weekly = one("SELECT * FROM plan_documents WHERE kind='WEEKLY' AND project_id=? AND payload LIKE '%2026-12-14%'", bridge),
    lines = one("SELECT count(*) n FROM plan_commitments WHERE weekly_id=? AND deleted_at IS NULL", weekly.id).n,
    made = () => all("SELECT source_id,kind,state,owner_id,reviewer_id FROM site_work_items WHERE source='WEEKLY_PLAN' AND project_id=?", bridge),
    approve = () => transaction(db, () => emit(deps, actor("venkat.s"), "plan.weekly_plan.approved", { projectId: bridge, docId: weekly.id, docNo: weekly.reference, makerId: weekly.created_by }));
  assert.equal(made().length, 0);
  approve();
  approve();
  assert.equal(made().length, lines);
  assert.deepEqual(made()[0].slice(1), ["PLAN", "ASSIGNED", "CLS:gopal.k", "CLS:srikanth.m"]);
  // The quantity of a day is not in the plan, so it is not made up.
  const row = one("SELECT * FROM site_work_items WHERE source='WEEKLY_PLAN' AND planned_milli IS NOT NULL LIMIT 1");
  if (row) assert.equal(one("SELECT starts=finish same FROM plan_activities WHERE id=?", row.activity_id).same, 1);
});

// ---------- the elements of a drawing ----------
const wbsLeaves = ["01", "02", "03"].map((n) => "LVR-A.04.002." + n),
  ids = {};
const lines = (n, more = {}) => {
  const [bars, concrete, wire] = [
    [120000, 1200, 2000],
    [135000, 1350, 2500],
    [145000, 1450, 3500],
  ][n];
  return [
    { elementId: ids["C0" + (n + 1)], kind: "STORE", itemId: ids.steel, grade: "Fe500D", unit: "kg", milli: bars, note: "BBS line " + (n + 1), ...more },
    { elementId: ids["C0" + (n + 1)], kind: "CONCRETE", material: "Ready concrete", grade: "M30", unit: "m³", milli: concrete },
    { elementId: ids["C0" + (n + 1)], kind: "STORE", itemId: ids.wire, unit: "kg", milli: wire },
  ];
};
const needs = async (picks, name = "raju.b") =>
  (await as(name))("site/needs?workItemId=" + item("WI-0101").id + (picks ? "&elements=" + picks.map((c) => ids[c]).join() : ""));
const total = (n, unit, grade) => n.totals.find((x) => x.unit === unit && (x.grade ?? "") === (grade ?? ""));
const approveSheet = (id) => {
  const flow = workflow(deps),
    { taskId } = flow.protocol(actor("ramesh.p"), { docType: quantityType, docId: id });
  flow.transition(actor("ramesh.p"), taskId, "act", { action: "approve" }, key());
};
test("the sheet of approved quantities: maker, checker and the drawing in use", async () => {
  const parent = one("SELECT * FROM proj_wbs WHERE code='LVR-A.04.002'");
  for (const code of wbsLeaves) copy("proj_wbs", parent, { id: key(), code, number: code });
  ids.steel = "CLS:ITM-00125";
  // Another mapped material with its own item, counted in kg.
  const item0 = one("SELECT * FROM mdm_items WHERE id=?", ids.steel),
    profile = one("SELECT * FROM mdm_item_profiles WHERE id=?", ids.steel);
  ids.wire = "CLS:TEST-WIRE";
  copy("mdm_items", item0, { id: ids.wire, code: "TEST-WIRE", name: "Binding wire" });
  copy("mdm_item_profiles", profile, { id: ids.wire, unit: "kg", stock_unit: "kg" });
  const revision = one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='C'"),
    made = addElements(deps, {
      actor: actor("swathi.k"),
      params: { id: revision.id },
      body: { elements: wbsLeaves.concat("LVR-A.04.002").map((wbsCode, n) => ({ code: "C0" + (n + 1), name: "Column C0" + (n + 1), wbsCode, location: "Tower B, First Floor" })) },
    });
  made.ids.forEach((id, n) => (ids["C0" + (n + 1)] = id));
  ids.revision = revision.id;
  // Without a sheet an element has no quantity: it is said, never a nought.
  const bare = await needs(["C01"]);
  assert.deepEqual([bare.elements.map((e) => [e.code, e.ready]), bare.lines, bare.totals], [[["C01", false], ["C02", false], ["C03", false], ["C04", false]], [], []]);
  // The gap goes to the Quantity Surveyor, once.
  const raju = await as("raju.b"),
    ask = { workItemId: item("WI-0101").id, elementId: ids.C04 };
  assert.equal((await raju("site/needs/ask", "POST", ask)).askedOf, "Pavan R");
  await raju("site/needs/ask", "POST", ask);
  await raju("site/needs/ask", "POST", { ...ask, elementId: ids.C01 });
  assert.equal(one("SELECT count(*) n FROM ui_work_items WHERE id LIKE 'site-quantity:%' AND user_id='CLS:pavan.r'").n, 2);
  await raju("site/needs/ask", "POST", { ...ask, elementId: "x" }, 422);
  // A Site Supervisor reads the sheets and makes none.
  await raju("site/quantities");
  await raju("site/quantities", "POST", { projectId: lake, revisionId: revision.id, basis: "x", lines: [] }, 403);
  await (await as("naresh.p"))("site/quantities", "GET", undefined, 403);
  await (await as("mounika.s"))("site/quantities?projectId=" + lake, "GET", undefined, 403);
  const qs = await as("pavan.r"),
    save = (body, status = 201, k = key()) => qs("site/quantities", "POST", { projectId: lake, revisionId: revision.id, basis: "BBS-112 sheet 1", lines: [], ...body }, status, k);
  assert.ok((await qs("site/quantities")).open.some((r) => r.drawingNo === "LVR-STR-TB-112" && r.elements === 4 && r.canMake));
  await save({ basis: "" }, 422);
  await save({ lines: [{ ...lines(0)[0], milli: 0 }] }, 422);
  await save({ lines: [{ ...lines(0)[1], grade: "" }] }, 422);
  await save({ lines: [lines(0)[0], lines(0)[0]] }, 422);
  await save({ lines: [{ ...lines(0)[0], elementId: "other" }] }, 422);
  // The item master has no kg for the bars yet: no made-up conversion.
  await save({ lines: lines(0) }, 422);
  copy("mdm_item_units", one("SELECT * FROM mdm_item_units LIMIT 1"), { id: key(), item_id: ids.steel, unit: "kg", factor_micro: 1000 });
  const old = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='B'").id;
  await save({ revisionId: old }, 409);
  const k = key(),
    all3 = { lines: [0, 1, 2].flatMap((n) => lines(n)) },
    sheet = await save(all3, 201, k);
  assert.equal((await save(all3, 201, k)).id, sheet.id);
  await save({}, 409);
  assert.deepEqual([sheet.state, sheet.lines.length, sheet.drawingNo, sheet.revision], ["DRAFT", 9, "LVR-STR-TB-112", "C"]);
  // A draft tells the planning nothing.
  assert.equal((await needs(["C01"])).lines.length, 0);
  await (await as("kiran.j"))("site/quantities/" + sheet.id + "/send", "POST", {}, 403);
  await qs("site/quantities/" + sheet.id, "PUT", { version: 99, basis: "x", lines: [] }, 409);
  assert.equal((await qs("site/quantities/" + sheet.id + "/send", "POST", {})).state, "SUBMITTED");
  await qs("site/quantities/" + sheet.id, "PUT", { version: 2, basis: "x", lines: [] }, 409);
  approveSheet(sheet.id);
  const now2 = await qs("site/quantities/" + sheet.id);
  assert.deepEqual([now2.state, now2.approver, now2.canRenew], ["APPROVED", "Ramesh P", true]);
  assert.deepEqual(all("SELECT (completed_at IS NOT NULL) FROM ui_work_items WHERE id IN (?,?) ORDER BY id=? DESC", "site-quantity:" + ids.C01, "site-quantity:" + ids.C04, "site-quantity:" + ids.C01), [[1], [0]]);
  ids.sheet = sheet.id;
});
test("one, two and three elements give their own totals", async () => {
  const two = await needs(["C01", "C02"]);
  assert.deepEqual([total(two, "kg", "Fe500D").gross, total(two, "m³", "M30").gross, total(two, "kg").gross], [255000, 2550, 4500]);
  const three = await needs(["C01", "C02", "C03", "C01"]);
  assert.deepEqual([three.picks.length, total(three, "kg", "Fe500D").gross, total(three, "m³", "M30").gross, total(three, "kg").gross], [3, 400000, 4000, 8000]);
  // Remove the first of two: the rest is the second alone.
  assert.equal(total(await needs(["C02"]), "kg", "Fe500D").gross, 135000);
  assert.deepEqual((await needs([])).totals, []);
  // The Storekeeper sees the work, not its drawing and not the quantities.
  const store = await needs(["C01"], "naresh.p");
  assert.deepEqual([store.canSeeQuantities, store.lines, store.totals, store.elements, store.selection.missing.includes("You may not open the drawing of this work")], [false, [], [], [], true]);
  await (await as("naresh.p"))("site/needs/ask", "POST", { workItemId: item("WI-0101").id, elementId: ids.C04 }, 403);
  // The page counts with the same sum, whatever is tapped.
  assert.deepEqual(sumUp(three.lines, [ids.C01, ids.C02]), two.totals);
  const line = three.lines.find((l) => l.elementId === ids.C01 && l.grade === "Fe500D");
  assert.deepEqual([line.wbsCode, line.sheet, line.basis, line.drawingNo, line.revision, line.approver, line.itemCode], ["LVR-A.04.002.01", "EQS-0002", "BBS-112 sheet 1", "LVR-STR-TB-112", "C", "Ramesh P", "ITM-00125"]);
  // The saved picks belong to the work, the day and the person. Another project
  // carries nothing across.
  const raju = await as("raju.b"),
    workItemId = item("WI-0101").id;
  await raju("site/selection", "PUT", { workItemId, version: 0, revisionId: ids.revision, elements: [ids.C01, ids.C02] });
  const mine = await needs();
  assert.deepEqual([mine.picks, mine.selection.ready], [[ids.C01, ids.C02].sort(), true]);
  assert.equal((await needs(null, "kiran.j")).picks.length, 0);
  const other = await (await as("mahender.g"))("site/needs?workItemId=" + item("WI-0201").id);
  assert.deepEqual([other.picks, other.totals, other.lines], [[], [], []]);
});
test("what was asked for and came is taken off once", async () => {
  // The source of Stores (ERP-093) has its own tests in site-requisition.test.js.
  dropCover();
  const key1 = (await needs(["C01"])).lines.find((l) => l.grade === "Fe500D").key,
    steel = async (cover) => {
      const end = registerCoverSource(() => new Map([[key1, cover]]));
      assert.throws(() => registerCoverSource(() => new Map()), { status: 409 });
      try {
        const n = await needs(["C01", "C02", "C03"]);
        assert.equal(n.sources.requests, true);
        return total(n, "kg", "Fe500D");
      } finally {
        end();
      }
    };
  // 100 kg asked for, 70 issued, 30 to come, 10 returned and needed again.
  const kept = await steel({ supplied: 60000, open: 30000 });
  assert.deepEqual([kept.gross, kept.supplied, kept.open, kept.remaining], [400000, 60000, 30000, 310000]);
  // The return opened the request again.
  assert.equal((await steel({ supplied: 60000, open: 40000 })).remaining, 300000);
  const over = await steel({ supplied: 130000, open: 0 });
  assert.deepEqual([over.remaining, over.over], [280000, 10000]);
  assert.deepEqual(remainder(100, 150, 0), { remaining: 0, over: 50 });
  assert.equal((await needs(["C01"])).sources.requests, false);
});
test("concrete stays blocked until an inspection clears each element", async () => {
  const picks = ["C01", "C02", "C03"],
    concrete = (n) => total(n, "m³", "M30");
  // Nothing clears it before Quality is there.
  dropClearance();
  const none = await needs(picks);
  assert.deepEqual([concrete(none).eligible, concrete(none).blocked, none.sources.inspections], [0, 4000, false]);
  assert.ok(none.lines.filter((l) => l.kind === "CONCRETE").every((l) => !l.clearance.cleared && l.clearance.reason));
  // Ordinary material does not wait for it.
  assert.equal(total(none, "kg", "Fe500D").remaining, 400000);
  const cleared = new Set(["C01", "C03"]);
  let answer = (l) => cleared.has(l.elementCode);
  const end = registerClearanceSource((g, { lines: list }) => new Map(list.map((l) => [l.key, { cleared: answer(l), word: "Test", reason: "Test" }])));
  const some = concrete(await needs(picks));
  assert.deepEqual([some.eligible, some.blocked], [2650, 1350]);
  cleared.add("C02");
  assert.deepEqual([concrete(await needs(["C02"])).eligible], [1350]);
  // Only a plain yes clears: a word or a number does not.
  answer = () => "yes";
  assert.equal(concrete(await needs(picks)).eligible, 0);
  end();
});
test("gaps are shown on their line and leave it out of the request", async () => {
  db.prepare("UPDATE mdm_items SET in_use=0 WHERE id=?").run(ids.wire);
  const off = total(await needs(["C01"]), "kg");
  assert.deepEqual([off.gross, off.remaining, off.excluded, off.lines[0].gaps], [2000, 0, 1, ["The item is not in use"]]);
  db.prepare("UPDATE mdm_items SET in_use=1 WHERE id=?").run(ids.wire);
  db.prepare("UPDATE mdm_item_units SET replaced_on='2026-12-18' WHERE item_id=?").run(ids.steel);
  assert.deepEqual(total(await needs(["C01"]), "kg", "Fe500D").lines[0].gaps, ["The item master has no factor for this unit"]);
  db.prepare("UPDATE mdm_item_units SET replaced_on=NULL WHERE item_id=?").run(ids.steel);
  // The same column on a second drawing of the work: one need, or none when the
  // two do not agree.
  const work = item("WI-0101"),
    refs = work.drawing_refs_json,
    second = one("SELECT r.id revisionId,d.id drawingId,d.drawing_no drawingNo,d.title,r.revision FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-208' AND r.revision='B'");
  const twin = addElements(deps, { actor: actor("swathi.k"), params: { id: second.revisionId }, body: { elements: [{ code: "C01", name: "Column C01", wbsCode: wbsLeaves[0] }] } }).ids[0],
    sheet = one("SELECT id FROM site_quantity_sheets WHERE revision_id=? AND state='APPROVED'", second.revisionId).id,
    row = one("SELECT * FROM site_quantity_lines WHERE sheet_id=? AND element_id=? AND kind='CONCRETE'", ids.sheet, ids.C01);
  db.prepare("UPDATE site_work_items SET drawing_refs_json=? WHERE id=?").run(JSON.stringify([...JSON.parse(refs), { ...second }]), work.id);
  const twinRow = { ...row, id: key(), sheet_id: sheet, element_id: twin, position: 99 };
  db.prepare(`INSERT INTO site_quantity_lines(${Object.keys(twinRow).join()}) VALUES (${Object.keys(twinRow).map(() => "?").join()})`).run(...Object.values(twinRow));
  const same = await (await as("raju.b"))("site/needs?workItemId=" + work.id + "&elements=" + [ids.C01, twin].join());
  assert.deepEqual([same.picks.length, same.elements.filter((e) => e.code === "C01").length, total(same, "m³", "M30").gross], [1, 1, 1200]);
  db.prepare("UPDATE site_quantity_lines SET quantity_milli=1300 WHERE id=?").run(twinRow.id);
  const apart = total(await needs(["C01"]), "m³", "M30");
  assert.deepEqual([apart.excluded, apart.blocked, apart.lines[0].gaps], [1, 0, ["Two drawings give different quantities"]]);
  db.prepare("DELETE FROM site_quantity_lines WHERE id=?").run(twinRow.id);
  db.prepare("UPDATE site_work_items SET drawing_refs_json=? WHERE id=?").run(refs, work.id);
});
test("a corrected sheet takes the place of the one in force", async () => {
  const kiran = await as("kiran.j"),
    start = await kiran("site/quantities/start?revisionId=" + ids.revision);
  assert.deepEqual([start.openSheet, start.lines.length, start.basis], [null, 9, "BBS-112 sheet 1"]);
  const next = await kiran("site/quantities", "POST", { projectId: lake, revisionId: ids.revision, basis: "BBS-112 sheet 2", lines: [...lines(0, { milli: 121000 }), ...lines(1)] }, 201);
  await kiran("site/quantities/" + next.id + "/send", "POST", {});
  // Made by the Site Engineer: the Quantity Surveyor checks it first.
  const flow = workflow(deps),
    of = (name) => flow.protocol(actor(name), { docType: quantityType, docId: next.id }).taskId;
  flow.transition(actor("pavan.r"), of("pavan.r"), "act", { action: "return", comment: "C03 is missing" }, key());
  assert.deepEqual([s.find("site_quantity_sheets", next.id).state, s.find("site_quantity_sheets", next.id).sent_back], ["DRAFT", "C03 is missing"]);
  const again = await kiran("site/quantities/" + next.id);
  await kiran("site/quantities/" + next.id, "PUT", { version: again.version, basis: again.basis, lines: [...lines(0, { milli: 121000 }), ...lines(1), ...lines(2)] });
  await kiran("site/quantities/" + next.id + "/send", "POST", {});
  flow.transition(actor("pavan.r"), of("pavan.r"), "act", { action: "approve" }, key());
  assert.equal(total(await needs(["C01"]), "kg", "Fe500D").gross, 120000);
  flow.transition(actor("ramesh.p"), of("ramesh.p"), "act", { action: "approve" }, key());
  assert.equal(total(await needs(["C01"]), "kg", "Fe500D").gross, 121000);
  assert.equal(s.find("site_quantity_sheets", ids.sheet).state, "REPLACED");
});
test("a replaced drawing takes its quantities out of the planning", async () => {
  db.prepare("UPDATE engg_drawing_revisions SET superseded_at='2026-12-18T06:00:00Z' WHERE id=?").run(ids.revision);
  const n = await needs();
  assert.deepEqual([n.elements, n.lines, n.totals], [[], [], []]);
  assert.ok(n.selection.stale.includes("The drawing changed"));
  assert.equal(n.selection.ready, false);
  await (await as("pavan.r"))("site/quantities", "POST", { projectId: lake, revisionId: ids.revision, basis: "x y z", lines: [] }, 409);
});
