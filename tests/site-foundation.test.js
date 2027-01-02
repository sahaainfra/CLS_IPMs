import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteRows, siteDesk } from "../seeds/demo/site.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { seedSiteDay } from "../seeds/demo/siteDay.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { optionOf } from "../src/server/modules/site/options.js";
import { nextNumber, siteScope } from "../src/server/modules/site/service.js";
import { actOnItem, createItem, endDelegations, historyOf, itemView, openItem } from "../src/server/modules/site/workItems.js";
import { costParts, labourPaper, linesOf, saveLabour, sendLabour } from "../src/server/modules/site/labour.js";
import { measureResolver, saveSheet, sendSheet, sheetPaper } from "../src/server/modules/site/measures.js";
import { closeHindrance, daysLost, hindrancePaper, raiseHindrance } from "../src/server/modules/site/hindrances.js";
import { registerElementSource } from "../src/server/modules/site/selections.js";
import { dropElements } from "../src/server/modules/site/needs.js";
import { dueEntries } from "../src/server/modules/site/myDay.js";
import { phoneSlots } from "../src/server/modules/ui/phone.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { emit } from "../src/server/platform/events/index.js";
import { replay } from "../src/server/platform/http/idempotency.js";
import { transaction } from "../src/server/platform/db/index.js";
import { store } from "../src/server/modules/updates/store.js";
import { siteOptions, shortOf } from "../src/shared/site.js";
import { sitePageBuilt } from "../src/shared/sitePages.js";
import { readSiteKey, siteKey, touches } from "../src/shared/siteKeys.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
const deps = withSite(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  scope = (project, who = "ramesh.p") => siteScope(deps, actor(who), project, "site.desk.view", "ff.site.p1903"),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  step = (who, id, action, more = {}) =>
    actOnItem(deps, { actor: actor(who), params: { id }, body: { version: item1(id).version, ...more, action } }),
  item1 = (id) => one("SELECT * FROM site_work_items WHERE id=?", id);
// A photo of the site by this person: a measurement goes to the check with one (ERP-095).
const desk = siteDesk(db, base.config);
function takePhoto(who, projectId) {
  desk.at("2026-12-18 09:00");
  return desk.photo(who, projectId, key(), "2026-12-18 08:50");
}
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => now("2026-12-18T06:30:00Z"));

test("the demo work desk and hindrances on 18 Dec 2026", () => {
  assert.deepEqual(
    all("SELECT reference,state,owner_id,holder_id,actual_milli,planned_milli,crew,crew_needed FROM site_work_items ORDER BY 1"),
    [
      // Two days before, for the daily planning of ERP-092.
      ["WI-0097", "CLOSED", "CLS:kiran.j", "CLS:ramya.d", 2500, 2540, 34, 34],
      ["WI-0098", "CLOSED", "CLS:kiran.j", "CLS:ramya.d", 2500, 2540, 34, 34],
      ["WI-0099", "ASSIGNED", "CLS:anitha.r", "CLS:anitha.r", null, null, null, null],
      ["WI-0101", "WORKING", "CLS:kiran.j", "CLS:raju.b", 2500, 2540, 26, 34],
      ["WI-0102", "WORKING", "CLS:kiran.j", "CLS:raju.b", 96000, 120000, 8, 8],
      ["WI-0103", "CLOSED", "CLS:raju.b", "CLS:kiran.j", null, null, null, null],
      ["WI-0104", "ASSIGNED", "CLS:kiran.j", "CLS:kiran.j", null, null, null, null],
      ["WI-0105", "ASSIGNED", "CLS:kiran.j", "CLS:kiran.j", null, null, null, null],
      // The slab edge of 19 and 21 Dec, and below it the pit of pile cap P8 (ERP-117).
      ["WI-0106", "ASSIGNED", "CLS:kiran.j", "CLS:raju.b", null, null, null, null],
      ["WI-0107", "ASSIGNED", "CLS:kiran.j", "CLS:raju.b", null, null, null, null],
      ["WI-0199", "ASSIGNED", "CLS:mahender.g", "CLS:mahender.g", null, null, null, null],
      ["WI-0201", "WORKING", "CLS:gopal.k", "CLS:mahender.g", 3100, 3200, 14, 16],
      ["WI-0202", "ON_HOLD", "CLS:gopal.k", "CLS:gopal.k", null, null, null, null],
      ["WI-0203", "REVIEW", "CLS:mahender.g", "CLS:venkat.s", null, null, null, null],
      ["WI-0204", "ASSIGNED", "CLS:gopal.k", "CLS:gopal.k", null, null, null, null],
      ["WI-0205", "ASSIGNED", "CLS:gopal.k", "CLS:gopal.k", null, null, null, null],
      ["WI-0206", "BLOCKED", "CLS:gopal.k", "CLS:gopal.k", null, null, null, null],
      // The welding of a pile cage: Safety holds it until its permit is active (ERP-115).
      ["WI-0207", "ASSIGNED", "CLS:gopal.k", "CLS:gopal.k", null, null, null, null],
    ],
  );
  // The figures of the step: open, overdue and blocked by project.
  const open = (project) =>
    all("SELECT id FROM site_work_items WHERE project_id=? AND state NOT IN ('CLOSED','REJECTED')", project)
      .map(([id]) => itemView(scope(project, project === "LVR-A" ? "ramesh.p" : "venkat.s"), item1(id)));
  const [lake, bridge] = ["LVR-A", "NH44-B"].map(open);
  assert.deepEqual([lake.length, lake.filter((x) => x.overdue).map((x) => x.reference)], [7, ["WI-0099"]]);
  assert.deepEqual([bridge.length, bridge.filter((x) => x.state === "BLOCKED").map((x) => x.blockedBy.number)], [8, ["TQ-0015"]]);
  const history = historyOf(scope("LVR-A"), item("WI-0101").id);
  assert.deepEqual(history.map((e) => [e.action, e.to_state, e.actor_name, e.holder_name, e.photoIds.length]), [
    ["assign", "ASSIGNED", "Ramya D", "Raju B", 0],
    ["start", "WORKING", "Raju B", "Raju B", 0],
    ["progress", "WORKING", "Raju B", "Raju B", 3],
  ]);
  assert.deepEqual(JSON.parse(item("WI-0101").drawing_refs_json).map((r) => [r.drawingNo, r.revision]), [["LVR-STR-TB-112", "C"]]);
  const paper = (reference) => {
    const row = one("SELECT * FROM site_hindrances WHERE reference=?", reference);
    return hindrancePaper(scope(row.project_id, row.project_id === "LVR-A" ? "ramesh.p" : "venkat.s"), row);
  };
  assert.deepEqual(
    ["HND-0006", "HND-0007", "HND-0008"].map(paper).map((h) => [h.cause, h.state, h.days_lost, h.working_days]),
    [
      ["WEATHER", "CLOSED", 52, 45],
      ["SUBCONTRACTOR", "CLOSED", 2, 2],
      ["CLIENT", "OPEN", 9, 8],
    ],
  );
  assert.equal(one("SELECT d.reference FROM site_hindrances h JOIN plan_documents d ON d.id=h.delay_id WHERE h.reference='HND-0006'").reference, "DL/00009");
});
test("a second seeding adds nothing, and the seed needs its switch", () => {
  const before = one("SELECT total_changes() n").n;
  assert.equal(seedSiteRows(db, base.config), 0);
  assert.equal(one("SELECT total_changes() n").n, before);
  assert.throws(() => seedSiteRows(db, { ...base.config, demo: false }), /disabled/);
});
// The next number after `last`, in four digits.
const after = (last) => last.slice(0, -4) + String(Number(last.slice(-4)) + 1).padStart(4, "0");
let givenItem;
test("the number series have four digits, and a repeated request keeps its number", () => {
  const g = siteScope(deps, actor("kiran.j"), "LVR-A", "site.desk.create", "ff.site.p1903");
  transaction(db, () => {
    const k = key();
    givenItem = after(one("SELECT max(reference) last FROM site_work_items").last);
    assert.equal(nextNumber(g, "WI", k), givenItem);
    assert.equal(nextNumber(g, "WI", k), givenItem);
    assert.equal(nextNumber(g, "HND"), "HND-0009");
    assert.equal(nextNumber(g, "DLR"), "DLR-0001");
    assert.equal(nextNumber(g, "DMS"), "DMS-0063");
  });
});
test("the options: the first value, the value of the company, the own value of a project and back", async () => {
  const pd = await as("mahesh.r"),
    first = await pd("site/settings");
  assert.deepEqual(
    first.options.map((o) => [o.key, o.company.value, o.company.saved]),
    [
      ["site.opt.desk_from_weekly_plan", true, false],
      ["site.opt.desk_requisition", true, false],
      ["site.daily_entry_due_time", "19:00", false],
      ["site.opt.labour_from_attendance", true, false],
      ["site.opt.labour_cost_posting", true, false],
      ["site.opt.daily_measure_pm_approval", true, false],
      ["site.opt.daily_measure_over_plan_pct", 10, false],
      // With ERP-095, whose page needs it.
      ["site.measure_min_photos", 1, false],
      ["site.opt.hindrance", true, false],
      ["site.opt.hindrance_to_delay", true, false],
      ["site.hindrance_full_day_hours", 8, false],
      ["site.opt.dpr_from_entries", true, false],
      // With ERP-394, whose page needs them.
      ["site.opt.productivity", true, false],
      ["site.prod.alert_pct", 80, false],
      ["site.offline_max_days", 3, false],
    ],
  );
  assert.equal(first.options.filter((o) => !o.limit).length, 11);
  assert.deepEqual([first.canChangeCompany, first.projects.map((p) => p.code)], [true, ["LVR-A", "NH44-B"]]);
  const due = "site.daily_entry_due_time",
    pct = "site.opt.daily_measure_over_plan_pct",
    pm = await as("ramesh.p");
  await pd("site/settings", "PUT", { key: due, value: "20:00", reason: "Longer evenings" });
  await pm("site/settings", "PUT", { key: pct, projectId: "LVR-A", value: 5, reason: "Tower B is close" });
  assert.deepEqual([optionOf(s, "LVR-A", due), optionOf(s, "NH44-B", due)], ["20:00", "20:00"]);
  assert.deepEqual([optionOf(s, "LVR-A", pct), optionOf(s, "NH44-B", pct)], [5, 10]);
  const mine = await pm("site/settings");
  assert.deepEqual([mine.canChangeCompany, mine.projects.map((p) => p.code)], [false, ["LVR-A"]]);
  const row = mine.options.find((o) => o.key === pct).projects[0];
  assert.deepEqual([row.own, row.value, row.changedBy, row.reason], [5, 5, "Ramesh P", "Tower B is close"]);
  assert.deepEqual(
    mine.changes.slice(0, 2).map((c) => [c.key, c.projectId, c.from, c.company, c.to, c.by]),
    [
      // Before, the project followed the company, and that was 10 %.
      [pct, "LVR-A", null, 10, 5, "Ramesh P"],
      [due, null, null, undefined, "20:00", "Mahesh R"],
    ],
  );
  // The other Project Manager does not see the change of this project.
  const other = await (await as("venkat.s"))("site/settings");
  assert.deepEqual(other.changes.map((c) => c.key), [due]);
  await pm("site/settings", "PUT", { key: pct, projectId: "LVR-A", value: null, reason: "Same as every project" });
  assert.equal(optionOf(s, "LVR-A", pct), 10);
  await pm("site/settings", "PUT", { key: pct, projectId: "LVR-A", value: null, reason: "Same as every project" }, 422);
  for (const [body, status] of [
    [{ key: "site.opt.unknown", value: true, reason: "No such option" }, 422],
    [{ key: due, value: "25:00", reason: "Not a time" }, 422],
    [{ key: pct, value: 101, reason: "Too much" }, 422],
    [{ key: pct, value: 12, reason: "abc" }, 422],
    [{ key: pct, value: null, reason: "The company needs one" }, 422],
    [{ key: due, value: "20:00", reason: "The same again" }, 422],
  ])
    await pd("site/settings", "PUT", body, status);
  await pd("site/settings", "PUT", { key: due, value: "19:00", reason: "As it was before" });
});
test("a change without the right is refused and stays in the audit", async () => {
  const refusals = () =>
      one("SELECT count(*) n FROM core_audit WHERE entity='site_options' AND json_extract(after_json,'$.event')='refused'").n,
    body = { key: "site.opt.hindrance", value: false, reason: "Not allowed" };
  assert.equal(refusals(), 0);
  const cm = await as("ramya.d");
  await cm("site/settings", "GET", undefined, 403);
  await cm("site/settings", "PUT", { ...body, projectId: "LVR-A" }, 403);
  const pm = await as("ramesh.p");
  await pm("site/settings", "PUT", { ...body, projectId: "NH44-B" }, 403);
  await pm("site/settings", "PUT", body, 403);
  await pm("site/settings", "PUT", { ...body, projectId: "NOPE" }, 403);
  assert.equal(refusals(), 3);
  assert.equal(optionOf(s, "NH44-B", "site.opt.hindrance"), true);
  // The Project Manager of NH-44 reads who tried it.
  const seen = await (await as("venkat.s"))("site/settings");
  assert.ok(seen.changes.some((c) => c.refused && c.by === "Ramesh P" && c.projectId === "NH44-B"));
});
test("the flag of the module closes every call", async () => {
  const pd = await as("mahesh.r"),
    set = (on) => db.prepare("UPDATE core_feature_flags SET enabled=? WHERE flag='ff.site.p1901' AND scope='company'").run(on);
  set(0);
  try {
    await pd("site/settings", "GET", undefined, 404);
    fails(() => scope("LVR-A"), 404);
  } finally {
    set(1);
  }
});
test("an offline create sent twice makes one record", () => {
  const who = actor("raju.b"),
    k = key(),
    body = {
      projectId: "LVR-A",
      kind: "TASK",
      title: "Clear the shuttering of slab 13",
      dueOn: "2026-12-19",
      offline: { madeAt: "2026-12-17T10:00:00Z" },
    },
    send = (b = body) =>
      replay(deps, { actor: who, method: "POST", path: "/site/desk", query: {}, body: b, get: (h) => h === "Idempotency-Key" && k }, () => ({
        status: 201,
        body: { data: createItem(deps, { actor: who, body: b }, k) },
      })),
    count = () => one("SELECT count(*) n FROM site_work_items").n,
    before = count(),
    first = send();
  assert.deepEqual(send(), first);
  assert.equal(count(), before + 1);
  fails(() => send({ ...body, title: "Another text" }), 409, "Key already used");
  const row = item1(first.body.data);
  assert.deepEqual([row.reference, row.entered_offline, row.made_at], [after(givenItem), 1, "2026-12-17T10:00:00.000Z"]);
  assert.equal(one("SELECT entered_offline n FROM site_work_item_events WHERE item_id=?", row.id).n, 1);
});
test("an entry of the phone has a limit of days", () => {
  const make = (madeAt) =>
    createItem(deps, { actor: actor("raju.b"), body: { projectId: "LVR-A", kind: "TASK", title: "Late entry", dueOn: "2026-12-19", offline: { madeAt } } }, key());
  for (const at of ["2026-12-14T06:00:00Z", "2026-12-18T08:00:00Z", "yesterday", 5])
    fails(() => make(at), 422);
  const labour = (day) =>
    saveLabour(deps, { actor: actor("kiran.j"), body: { projectId: "LVR-A", day, lines: [] } }, key());
  fails(() => labour("2026-12-14"), 422, "An entry may be 3 days old at most");
  fails(() => labour("2026-12-19"), 422, "Check the date");
  assert.equal(one("SELECT count(*) n FROM site_daily_labour").n, 0);
  assert.equal(labour("2026-12-15").state, "DRAFT");
  // The limit is an option of the project.
  store(deps, actor("ramesh.p")).save("site_options", { key: "site.offline_max_days", project_id: "LVR-A", value: "4", reason: "Weak signal" });
  assert.equal(labour("2026-12-14").day, "2026-12-14");
});
test("a stale change gets both versions back", () => {
  const { id, version } = item("WI-0102"),
    sent = { action: "comment", note: "Two more columns tomorrow", version: version - 1 };
  assert.throws(
    () => actOnItem(deps, { actor: actor("raju.b"), params: { id }, body: sent }),
    (e) => {
      assert.equal(e.status, 409);
      const { conflict } = e.iamDetails;
      assert.deepEqual([conflict.current.version, conflict.current.actual_milli, conflict.sent], [version, 96000, sent]);
      return true;
    },
  );
});
test("each action of the desk: who, in which state, with which proof", () => {
  const id = createItem(deps, {
    actor: actor("ramya.d"),
    body: {
      projectId: "LVR-A",
      kind: "TASK",
      title: "Curing of slab 13",
      ownerId: "CLS:kiran.j",
      holderId: "CLS:raju.b",
      reviewerId: "CLS:ramya.d",
      plannedMilli: 10000,
      unit: "m²",
      dueOn: "2026-12-19",
      evidence: "REFERENCE",
    },
  }, key());
  fails(() => step("kiran.j", id, "accept"), 403);
  fails(() => step("gopal.k", id, "accept"), 404);
  step("raju.b", id, "accept");
  fails(() => step("raju.b", id, "submit"), 409);
  step("raju.b", id, "start");
  fails(() => step("raju.b", id, "progress", { note: "Half" }), 422, "Check the quantity");
  step("raju.b", id, "progress", { note: "Half", actualMilli: 5000 });
  fails(() => step("raju.b", id, "block"), 422, "Give a reason");
  fails(() => step("raju.b", id, "submit"), 422, "Write the book or note number");
  const sent = step("raju.b", id, "submit", { proof: "MB-07 page 12" });
  assert.deepEqual([sent.state, sent.holder_id], ["REVIEW", "CLS:ramya.d"]);
  fails(() => step("raju.b", id, "close"), 403);
  fails(() => step("ramya.d", id, "return"), 422, "Give a reason");
  const back = step("ramya.d", id, "return", { note: "Two bays are dry" });
  assert.deepEqual([back.state, back.holder_id], ["RETURNED", "CLS:raju.b"]);
  step("raju.b", id, "start");
  // The proof from before the return does not count again.
  fails(() => step("raju.b", id, "submit"), 422, "Write the book or note number");
  step("raju.b", id, "submit", { proof: "MB-07 page 13" });
  const done = step("ramya.d", id, "close");
  assert.deepEqual([done.state, done.actions], ["CLOSED", []]);
  fails(() => step("ramya.d", id, "comment", { note: "Late" }), 409);
  assert.deepEqual(
    historyOf(scope("LVR-A"), id).map((e) => e.sequence),
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  const event = one("SELECT payload FROM wf_outbox WHERE event='site.workitem.changed' ORDER BY rowid DESC LIMIT 1");
  assert.deepEqual([JSON.parse(event.payload).action, JSON.parse(event.payload).state], ["close", "CLOSED"]);
});
test("a delegation ends with its last day", () => {
  const { id } = item("WI-0104");
  fails(() => step("kiran.j", id, "delegate", { note: "On leave", toId: "CLS:gopal.k", until: "2026-12-19" }), 422);
  fails(() => step("kiran.j", id, "delegate", { note: "On leave", toId: "CLS:raju.b", until: "2026-12-17" }), 422);
  const given = step("kiran.j", id, "delegate", { note: "On leave", toId: "CLS:raju.b", until: "2026-12-18" });
  assert.deepEqual([given.holder_id, given.delegated_from], ["CLS:raju.b", "CLS:kiran.j"]);
  assert.equal(endDelegations(deps, actor("kiran.j"), "LVR-A"), 0);
  now("2026-12-19T06:30:00Z");
  assert.equal(endDelegations(deps, actor("kiran.j"), "LVR-A"), 1);
  assert.equal(item1(id).holder_id, "CLS:kiran.j");
  assert.equal(historyOf(scope("LVR-A"), id).at(-1).action, "delegation_ended");
  now("2026-12-18T06:30:00Z");
});
test("work for another person, another project and a drawing that is not in use", () => {
  const make = (who, more) =>
    createItem(deps, { actor: actor(who), body: { projectId: "LVR-A", kind: "TASK", title: "Check", dueOn: "2026-12-19", ...more } }, key());
  fails(() => make("raju.b", { ownerId: "CLS:kiran.j" }), 403);
  fails(() => make("gopal.k"), 403);
  fails(() => make("anitha.r"), 403);
  fails(() => make("kiran.j", { ownerId: "CLS:gopal.k" }), 422);
  fails(() => make("kiran.j", { activityId: one("SELECT id FROM plan_activities WHERE code='NH44-B.03.002-P8'").id }), 422);
  fails(() => make("kiran.j", { reviewerId: "CLS:kiran.j" }), 422);
  const old = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='B'").id;
  const before = one("SELECT count(*) n FROM site_work_items").n;
  fails(() => make("kiran.j", { drawingRefs: [{ revisionId: old }] }), 422);
  assert.equal(one("SELECT count(*) n FROM site_work_items").n, before);
  // One line of a source makes one item.
  const planned = () =>
    createItem(deps, { actor: actor("kiran.j"), source: { kind: "WEEKLY_PLAN", id: "line-1:2026-12-19" }, body: { projectId: "LVR-A", kind: "PLAN", title: "From the plan", dueOn: "2026-12-19" } }, key());
  assert.equal(planned(), planned());
  // A supervisor opens the own work only, the Storekeeper reads the requests.
  const mine = make("kiran.j");
  fails(() => openItem(deps, actor("raju.b"), mine), 404);
  assert.equal(openItem(deps, actor("naresh.p"), mine).item.id, mine);
});
test("rates of a work item need the right to see the budget", () => {
  const id = createItem(deps, { actor: actor("kiran.j"), body: { projectId: "LVR-A", kind: "TASK", title: "Rates", dueOn: "2026-12-19", labourRatePaise: 620000 } }, key());
  assert.equal(itemView(scope("LVR-A", "ramesh.p"), item1(id)).labour_rate_paise, 620000);
  assert.equal("labour_rate_paise" in itemView(scope("LVR-A", "kiran.j"), item1(id)), false);
});

test("the selection of a work item: drawing first, one record, never stale", async () => {
  const raju = await as("raju.b"),
    { id: workItemId } = item("WI-0101"),
    q = "site/selection?workItemId=" + workItemId,
    empty = await raju(q);
  assert.deepEqual(
    [empty.version, empty.drawings.map((d) => [d.drawingNo, d.revision, d.status, d.changed]), empty.elements],
    [0, [["LVR-STR-TB-112", "C", "In use", false]], []],
  );
  const revisionId = empty.drawings[0].revisionId,
    put = (elements, version, more = {}, status = 200, k = key()) =>
      raju("site/selection", "PUT", { workItemId, elements, version, revisionId, ...more }, status, k),
    k = key(),
    // C02 twice, once as an object: it counts once.
    saved = await put(["C02", "C01", { id: "C02" }], 0, { offline: { madeAt: "2026-12-18T05:00:00Z" } }, 200, k);
  assert.deepEqual(await put(["C02", "C01", { id: "C02" }], 0, { offline: { madeAt: "2026-12-18T05:00:00Z" } }, 200, k), saved);
  assert.equal(one("SELECT count(*) n FROM site_selections").n, 1);
  assert.deepEqual([saved.version, saved.elements.map((e) => e.id)], [1, ["C01", "C02"]]);
  // Without a list of the elements it may be shown and not be sent on.
  // Here the test gives its own list in place of the one of ERP-092.
  dropElements();
  assert.deepEqual([saved.ready, saved.missing, saved.stale], [false, ["The elements of this drawing are not listed yet"], []]);
  const end = registerElementSource((g, { elements }) => elements.map((id) => ({ id, mapped: true, wbsCode: "LVR-A.04.002" })));
  assert.equal((await raju(q)).ready, true);
  assert.throws(() => registerElementSource(() => []), { status: 409 });
  // A stale phone gets the picks that are there now.
  const res = await fetchRaw("raju.b", { workItemId, elements: ["C09"], version: 0, revisionId });
  assert.equal(res.status, 409);
  assert.deepEqual(res.body.error.details.conflict.current.elements.map((e) => e.id), ["C01", "C02"]);
  assert.deepEqual(res.body.error.details.conflict.sent.elements, ["C09"]);
  // Remove one, then clear.
  assert.deepEqual((await put(["C02"], 1)).elements.map((e) => e.id), ["C02"]);
  // Another person, another project, a wrong project name and a wrong list.
  await (await as("gopal.k"))(q, "GET", undefined, 404);
  await (await as("mounika.s"))(q, "GET", undefined, 404);
  await put(["C01"], 2, { projectId: "NH44-B" }, 404);
  await put(["<b>"], 2, {}, 422);
  await put(["C01"], 2, { shift: "NOON" }, 422);
  // The picks of a person are the person's own.
  assert.equal((await (await as("kiran.j"))(q)).version, 0);
  // The work item moves: the picks are out of date until they are saved again.
  step("raju.b", workItemId, "progress", { note: "One more bay", actualMilli: 2520 });
  assert.deepEqual([(await raju(q)).stale, (await raju(q)).ready], [["The work item changed"], false]);
  assert.deepEqual((await put(["C02"], 2)).stale, []);
  // A new revision comes into use.
  const drawing = empty.drawings[0].drawingId,
    old = one("SELECT * FROM engg_drawing_revisions WHERE id=?", revisionId);
  db.prepare("UPDATE engg_drawing_revisions SET superseded_at='2026-12-18T06:00:00Z' WHERE id=?").run(revisionId);
  const none = await raju(q);
  assert.deepEqual([none.missing, none.stale, none.drawings[0].status], [["No revision of the drawing is in use"], ["The drawing changed"], "No drawing in use"]);
  const { id: _id, version: _v, ...copy } = old;
  db.prepare(`INSERT INTO engg_drawing_revisions(id,${Object.keys(copy).join()}) VALUES('rev-d',${Object.keys(copy).map(() => "?").join()})`)
    .run(...Object.values({ ...copy, revision: "D", sequence: old.sequence + 1, superseded_at: null, superseded_by_id: null }));
  const changed = await raju(q);
  assert.deepEqual([changed.drawings[0].revision, changed.drawings[0].plannedRevision, changed.drawings[0].changed], ["D", "C", true]);
  await put(["C01"], 3, {}, 409);
  assert.deepEqual((await put(["C01"], 3, { revisionId: "rev-d" })).stale, []);
  assert.deepEqual((await put([], 4)).elements, []);
  db.prepare("DELETE FROM engg_drawing_revisions WHERE id='rev-d'").run();
  db.prepare("UPDATE engg_drawing_revisions SET superseded_at=NULL WHERE id=?").run(revisionId);
  // The Storekeeper reads the request and may not open drawings.
  const shut = await (await as("naresh.p"))(q);
  assert.deepEqual(shut.drawings, [{ drawingId: drawing, restricted: true }]);
  assert.ok(shut.missing.includes("You may not open the drawing of this work"));
  // A work item without a drawing says so.
  assert.ok((await (await as("kiran.j"))("site/selection?workItemId=" + item("WI-0104").id)).missing.includes("This work has no drawing"));
  end();
});
async function fetchRaw(name, body) {
  const jar = await rawJar(name);
  const res = await fetch(jar.base + "/api/v1/site/selection", {
    method: "PUT",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key(), cookie: jar.cookie },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
async function rawJar(name) {
  const { client, messages, password, server } = await import("./helpers/auth.js"),
    jar = new Map(),
    auth = client(jar),
    grant = await auth("login", { user: name, password });
  if (grant.challenge) await auth("otp/verify", { challenge: grant.challenge, code: messages.at(-1).code });
  return { base: "http://127.0.0.1:" + server.address().port, cookie: [...jar.values()].join("; ") };
}
test("an entry of another person on the same phone is refused", async () => {
  const jar = await rawJar("raju.b"),
    res = await fetch(jar.base + "/api/v1/site/selection", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key(), cookie: jar.cookie, "X-Upload-Owner": encodeURIComponent(JSON.stringify(["CLS", "CLS:kiran.j"])) },
      body: JSON.stringify({ workItemId: item("WI-0101").id, elements: [], version: 5 }),
    });
  assert.equal(res.status, 403);
});
test("one key for work, day, activity and selection, and what a change touches", () => {
  const scope1 = { companyId: "CLS", userId: "CLS:raju.b", projectId: "LVR-A", workItemId: "w/1", day: "2026-12-19", shift: "DAY", activityId: "a", elements: ["C02", "C01", "C02"] },
    k = siteKey(scope1);
  assert.equal(k, siteKey({ ...scope1, elements: [{ id: "C01" }, "C02"] }));
  assert.deepEqual(readSiteKey(k), { ...scope1, elements: ["C01", "C02"] });
  assert.equal(readSiteKey("rmc/1"), null);
  for (const [change, hit] of [
    [{ projectId: "LVR-A" }, true],
    [{ projectId: "NH44-B" }, false],
    [{ workItemId: "w/1", day: "2026-12-19" }, true],
    [{ workItemId: "w/1", day: "2026-12-20" }, false],
    [{ projectId: "LVR-A", elements: ["C03"] }, false],
    [{ projectId: "LVR-A", elements: ["C03", "C01"] }, true],
    [{ activityId: "b" }, false],
  ])
    assert.equal(touches(change, k), hit, JSON.stringify(change));
});

test("the day of 17 Dec: labour against committed, own cost only, posted once", () => {
  db.exec("UPDATE site_daily_labour SET deleted_at='x' WHERE state='DRAFT'");
  assert.equal(seedSiteDay(db, base.config), true);
  const before = one("SELECT total_changes() n").n;
  assert.equal(seedSiteDay(db, base.config), false);
  assert.equal(one("SELECT total_changes() n").n, before);
  const paper = (reference, who) => {
    const row = one("SELECT * FROM site_daily_labour WHERE reference=?", reference);
    return labourPaper(scope(row.project_id, who), row);
  };
  const lake = paper("DLR-0034", "ramesh.p"),
    bridge = paper("DLR-0035", "venkat.s");
  assert.deepEqual([lake.state, lake.ours, lake.gangs, lake.committed, lake.short, lake.amount_paise], ["APPROVED", 14, 58, 80, { missing: 22, bp: 2750 }, 1130000]);
  assert.deepEqual([bridge.state, bridge.ours, bridge.gangs, bridge.committed, bridge.short, bridge.amount_paise], ["APPROVED", 9, 22, 24, { missing: 2, bp: 833 }, 705000]);
  const posted = all("SELECT doc_no,cost_code,sum(amount_paise) FROM core_posting_queue WHERE event_name='site.post.labour_cost' AND doc_no IN ('DLR-0034','DLR-0035') GROUP BY 1,2 ORDER BY 1,2");
  assert.deepEqual(posted, [
    ["DLR-0034", "LAB-SKL", 870000],
    ["DLR-0034", "LAB-UNS", 260000],
    ["DLR-0035", "LAB-SKL", 510000],
    ["DLR-0035", "LAB-UNS", 195000],
  ]);
  // The budget ledger has the same money, and nothing of a subcontractor's gang.
  assert.deepEqual(
    all("SELECT doc_no,kind,sum(amount_paise) FROM bud_cost_entries WHERE doc_no IN ('DLR-0034','DLR-0035') GROUP BY 1,2 ORDER BY 1"),
    [["DLR-0034", "ACTUAL", 1130000], ["DLR-0035", "ACTUAL", 705000]],
  );
  assert.equal(one("SELECT count(*) n FROM site_daily_labour_lines WHERE category='SUBCONTRACTOR' AND (amount_paise>0 OR rate_paise IS NOT NULL)").n, 0);
  const gang = one("SELECT * FROM site_daily_labour_lines WHERE category='SUBCONTRACTOR'");
  assert.throws(() => db.prepare("UPDATE site_daily_labour_lines SET amount_paise=1 WHERE id=?").run(gang.id), /CHECK/);
  assert.deepEqual(costParts([gang]), []);
  // The engineer reads the people and not the money.
  const seen = paper("DLR-0034", "kiran.j");
  assert.equal("amount_paise" in seen || seen.lines.some((l) => "rate_paise" in l), false);
  assert.equal(shortOf(5, 0), null);
});
test("the parts of a gang share its amount to the last paisa", () => {
  const line = { category: "HIRED", trade: "Helper", skill: "Unskilled", man_days_milli: 3000, rate_paise: 33333, amount_paise: 100000 - 1 },
    parts = costParts([{ ...line, split_json: JSON.stringify(["A", "B", "C"].map((wbsCode) => ({ wbsCode, manDaysMilli: 1000 }))) }]);
  assert.equal(parts.reduce((n, p) => n + p.amountPaise, 0), line.amount_paise);
  assert.deepEqual(parts.map((p) => p.costCode), ["LAB-CON", "LAB-CON", "LAB-CON"]);
});
test("daily labour: staff from punches, rates from the wage rates, one paper a day", () => {
  const save = (lines, more = {}, who = "kiran.j") =>
      saveLabour(deps, { actor: actor(who), body: { projectId: "LVR-A", day: "2026-12-18", lines, ...more } }, key()),
    split = (n) => [{ wbsCode: "LVR-A.04.002", manDaysMilli: n * 1000 }],
    gang = { category: "OWN_GANG", trade: "Bar bender", headcount: 2, split: split(2) },
    { id: order } = one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'");
  fails(() => save([{ category: "STAFF", trade: "Staff", headcount: 3 }]), 422, "Our staff come from the punches of the day");
  fails(() => save([{ ...gang, ratePaise: 1 }]), 422, "The rate comes from the wage rates");
  fails(() => save([{ ...gang, trade: "Welder" }]), 422, "No approved wage rate for Welder");
  fails(() => save([{ ...gang, split: split(1) }]), 422, "The parts must add up to the man-days of the gang");
  fails(() => save([{ category: "HIRED", trade: "Helper", headcount: 1, ratePaise: 70000, split: split(1) }]), 422, "Write where the rate was agreed");
  fails(() => save([{ category: "SUBCONTRACTOR", trade: "Masons", headcount: 1 }]), 422);
  fails(() => save([gang], {}, "gopal.k"), 403);
  fails(() => save([gang], {}, "ramya.d"), 403);
  const paper = save([gang, { category: "HIRED", trade: "Helper", headcount: 1, ratePaise: 70000, rateNote: "Note 14 of 12 Dec", split: split(1) }, { category: "SUBCONTRACTOR", workOrderId: order, trade: "Bar benders", headcount: 30 }]);
  assert.deepEqual([paper.staff, paper.ours, paper.hired, paper.gangs, paper.short.missing], [1, 2, 1, 30, 50]);
  fails(() => save([gang]), 409, "The labour of this day is entered already");
  fails(() => saveLabour(deps, { actor: actor("kiran.j"), params: { id: paper.id }, body: { version: 9, lines: [gang] } }, key()), 409);
  // One more punched in after the paper was saved: it goes out with both.
  const late = s.save("hr_punches", { project_id: "LVR-A", channel: "punch", person_code: "E1003", work_day: "2026-12-18", punched_at: "2026-12-18T06:20:00Z", direction: "in", late: 1, request_key: "late", creation_input: "{}" });
  sendLabour(deps, { actor: actor("kiran.j"), params: { id: paper.id } }, key());
  assert.deepEqual(linesOf(scope("LVR-A"), paper.id).map((l) => [l.category, l.headcount]), [["STAFF", 2], ["OWN_GANG", 2], ["HIRED", 1], ["SUBCONTRACTOR", 30]]);
  db.prepare("DELETE FROM hr_punches WHERE id=?").run(late);
  fails(() => saveLabour(deps, { actor: actor("kiran.j"), params: { id: paper.id }, body: { version: 2, lines: [gang] } }, key()), 409);
  fails(() => act("ramya.d", "SITE_DAILY_LABOUR", paper.id, { action: "return" }), 422);
  act("ramya.d", "SITE_DAILY_LABOUR", paper.id, { action: "return", comment: "Count the helpers" });
  const back = one("SELECT * FROM site_daily_labour WHERE id=?", paper.id);
  assert.deepEqual([back.state, back.sent_back], ["DRAFT", "Count the helpers"]);
  // Nothing of ours is left: the amount of the approval follows.
  saveLabour(deps, { actor: actor("kiran.j"), params: { id: paper.id }, body: { version: back.version, lines: [{ category: "SUBCONTRACTOR", workOrderId: order, trade: "Bar benders", headcount: 30 }] } }, key());
  sendLabour(deps, { actor: actor("kiran.j"), params: { id: paper.id } }, key());
  assert.equal(one("SELECT amount FROM wf_instances WHERE doc_id=?", paper.id).amount, 0);
  act("ramya.d", "SITE_DAILY_LABOUR", paper.id);
  assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE doc_id=?", paper.id).n, 0);
  assert.equal(one("SELECT count(*) n FROM ntf_approval_alerts WHERE doc_id=?", paper.id).n, 1);
});
test("labour cost is not posted where the option is off", () => {
  store(deps, actor("venkat.s")).save("site_options", { key: "site.opt.labour_cost_posting", project_id: "NH44-B", value: "false", reason: "Trial month" });
  const paper = saveLabour(deps, { actor: actor("gopal.k"), body: { projectId: "NH44-B", day: "2026-12-18", lines: [{ category: "OWN_GANG", trade: "Helper", headcount: 2, split: [{ wbsCode: "NH44-B.03.002", manDaysMilli: 2000 }] }] } }, key());
  sendLabour(deps, { actor: actor("gopal.k"), params: { id: paper.id } }, key());
  act("srikanth.m", "SITE_DAILY_LABOUR", paper.id);
  assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE doc_id=?", paper.id).n, 0);
  assert.equal(linesOf(scope("NH44-B", "venkat.s"), paper.id).filter((l) => l.category === "OWN_GANG")[0].amount_paise, 130000);
});

test("the measurement sheets of 17 Dec and their steps", () => {
  const sheet = (reference) => one("SELECT * FROM site_daily_measure_sheets WHERE reference=?", reference);
  assert.deepEqual([sheet("DMS-0061").state, sheet("DMS-0062").state], ["APPROVED", "SUBMITTED"]);
  const waiting = workflow(deps).protocol(actor("venkat.s"), { docType: "SITE_DAILY_MEASURES", docId: sheet("DMS-0062").id });
  assert.deepEqual([waiting.waitingWith.names, waiting.steps[0].by], [["Venkat S"], "Gopal K"]);
  assert.deepEqual(
    all("SELECT doc_no,amount_paise FROM core_posting_queue WHERE event_name='site.post.work_done_accrual'"),
    // Slab 14 of 15 and 16 Dec came with ERP-095.
    [["DMS-0059", 1550000], ["DMS-0060", 1550000], ["DMS-0061", 1550000]],
  );
});
test("daily measurement: reason above the plan, no row twice, the maker's own step falls away", () => {
  const { id: activityId } = one("SELECT a.id FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.code='LVR-A.03.004-TB-S12' AND d.state='APPROVED'"),
    row = { activityId, location: "Slab 12", quantityMilli: 11000, plannedMilli: 10000, unit: "m³" },
    save = (rows, who = "kiran.j") =>
      saveSheet(deps, { actor: actor(who), body: { projectId: "LVR-A", day: "2026-12-18", rows } }, key());
  fails(() => save([{ ...row, quantityMilli: 11001 }]), 422, "Give a reason: more than 10 % above the plan");
  fails(() => save([row, row]), 422, "The same work stands on two rows");
  fails(() => save([{ ...row, location: "" }]), 422, "Write the place");
  fails(() => save([row], "pavan.r"), 403);
  fails(() => save([null]), 422, "Check the measurement");
  // The Site Engineer corrects the draft of the supervisor: the photos that the
  // supervisor took stay, and photos of another person are not taken in.
  const [photo, other] = one("SELECT group_concat(photo_ids_json,';') p FROM site_work_item_events e JOIN site_work_items w ON w.id=e.item_id WHERE w.reference='WI-0101'").p.split(";").flatMap(JSON.parse),
    // The sheet of the whole project for this day is in the demo since ERP-095: this one is of the site.
    { id: siteId } = one("SELECT id FROM proj_sites WHERE code='LVR-A-SITE'"),
    draft = saveSheet(deps, { actor: actor("raju.b"), body: { projectId: "LVR-A", siteId, day: "2026-12-16", rows: [{ ...row, photoIds: [photo] }] } }, key()),
    correct = (photoIds) => saveSheet(deps, { actor: actor("kiran.j"), params: { id: draft.id }, body: { version: draft.version, rows: [{ ...row, quantityMilli: 10500, photoIds }] } }, key());
  fails(() => correct([photo, other]), 422, "Check the photos");
  assert.deepEqual(correct([photo]).rows.map((r) => [r.quantity_milli, r.photoIds]), [[10500, [photo]]]);
  // The Site Engineer wrote these figures, so the Construction Manager checks them.
  sendSheet(deps, { actor: actor("raju.b"), params: { id: draft.id } }, key());
  assert.deepEqual(workflow(deps).protocol(actor("ramya.d"), { docType: "SITE_DAILY_MEASURES", docId: draft.id }).waitingWith.names, ["Ramya D"]);
  const paper = save([{ ...row, quantityMilli: 12000, reason: "Second pump came", photoIds: [takePhoto("kiran.j", "LVR-A")] }]);
  sendSheet(deps, { actor: actor("kiran.j"), params: { id: paper.id } }, key());
  const flow = workflow(deps).protocol(actor("ramya.d"), { docType: "SITE_DAILY_MEASURES", docId: paper.id });
  assert.deepEqual(flow.waitingWith.names, ["Ramya D"]);
  act("ramya.d", "SITE_DAILY_MEASURES", paper.id, { action: "return", comment: "Which bay?" });
  assert.deepEqual(sheetPaper(scope("LVR-A"), one("SELECT * FROM site_daily_measure_sheets WHERE id=?", paper.id)).rows.map((r) => r.state), ["DRAFT"]);
  // With the option off the check is the last step.
  const option = store(deps, actor("ramesh.p")).save("site_options", { key: "site.opt.daily_measure_pm_approval", project_id: "LVR-A", value: "false", reason: "Trial month" });
  sendSheet(deps, { actor: actor("kiran.j"), params: { id: paper.id } }, key());
  act("ramya.d", "SITE_DAILY_MEASURES", paper.id);
  assert.equal(one("SELECT state FROM site_daily_measure_sheets WHERE id=?", paper.id).state, "APPROVED");
  db.prepare("DELETE FROM site_options WHERE id=?").run(option);
});
test("the daily rows fill the match of the joint measurement, and its bill takes the memo back once", async () => {
  seedDashboard({ db, config: base.config });
  const memo = () =>
      all("SELECT amount_paise FROM core_posting_queue WHERE event_name='site.post.work_done_accrual' AND project_id='NH44-B' ORDER BY rowid").flat(),
    lines = db.prepare("SELECT l.*,m.id jms FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.reference='JMS-0002' ORDER BY l.position").all(),
    enter = (day, parts) => {
      now(day + "T12:30:00Z");
      const { id } = saveSheet(deps, {
        actor: actor("mahender.g"),
        body: {
          projectId: "NH44-B",
          day,
          rows: lines.map((l, i) => ({ activityId: l.activity_id, location: l.location, workOrderItemId: l.work_order_item_id, quantityMilli: parts[i], photoIds: [takePhoto("mahender.g", "NH44-B")] })),
        },
      }, key());
      sendSheet(deps, { actor: actor("mahender.g"), params: { id } }, key());
      act("gopal.k", "SITE_DAILY_MEASURES", id);
      act("venkat.s", "SITE_DAILY_MEASURES", id);
    },
    match = async () => (await (await as("mounika.s"))("ctr/measurements/JMS-0002/daily-match")).map((l) => l.status);
  // The demo bill of this work is approved already. Here its approval comes last.
  db.prepare("UPDATE ctr_bills SET state='SUBMITTED' WHERE reference='SRA-0002'").run();
  assert.deepEqual(lines.map((l) => l.quantity_milli), [182000, 22000, 214000]);
  assert.deepEqual(await match(), ["No daily rows yet", "No daily rows yet", "No daily rows yet"]);
  enter("2026-12-10", [100000, 10000, 100000]);
  assert.deepEqual(await match(), ["Differs", "Differs", "Differs"]);
  enter("2026-12-11", [82000, 12000, 114000]);
  assert.deepEqual(await match(), ["Same", "Same", "Same"]);
  now("2026-12-18T06:30:00Z");
  const before = memo();
  assert.equal(before.reduce((a, b) => a + b, 0), lines.reduce((n, l) => n + l.amount_paise, 0));
  const bill = (reference) => {
      const b = one("SELECT * FROM ctr_bills WHERE reference=?", reference);
      emit(deps, actor("lakshmi.v"), "ctr.post.bill_approved", {
        projectId: b.project_id, docNo: reference, docType: "CTR_SUB_BILL", docId: b.id, docOn: b.billed_on, amountPaise: b.gross_paise, postingDate: "2026-12-18",
        wbsCode: null, budgetLineId: null, costCode: null, subcontractorId: null, workOrderId: b.work_order_id, gst: 0, tds: 0,
      });
    };
  // A bill of the other project leaves it alone, and it covers slabs 12 and 13:
  // the work of slab 14 on the same day still waits for its own bill.
  bill("SRA-0001");
  assert.deepEqual(memo(), before);
  assert.deepEqual(all("SELECT amount_paise FROM core_posting_queue WHERE event_name='site.post.work_done_accrual' AND project_id='LVR-A'"), [[1550000], [1550000], [1550000]]);
  db.prepare("UPDATE ctr_bills SET state='APPROVED' WHERE reference='SRA-0002'").run();
  bill("SRA-0002");
  bill("SRA-0002");
  assert.equal(memo().length, before.length * 2);
  assert.equal(memo().reduce((a, b) => a + b, 0), 0);
  // A sheet that is approved after its bill makes no memo: the cost is there.
  const [row] = db.prepare("SELECT * FROM site_daily_measures WHERE sheet_id=(SELECT id FROM site_daily_measure_sheets WHERE day='2026-12-11' AND project_id='NH44-B')").all();
  db.prepare("UPDATE site_daily_measures SET accrued_paise=0,accrual_bill_id=NULL WHERE sheet_id=?").run(row.sheet_id);
  db.prepare("UPDATE site_daily_measure_sheets SET state='SUBMITTED' WHERE id=?").run(row.sheet_id);
  const count = memo().length,
    { id: paper } = one("SELECT id FROM wf_instances WHERE doc_id=?", row.sheet_id);
  measureResolver(deps).onDecision(actor("venkat.s"), { id: paper, doc_id: row.sheet_id, status: "APPROVED" });
  assert.equal(one("SELECT state FROM site_daily_measure_sheets WHERE id=?", row.sheet_id).state, "APPROVED");
  assert.equal(memo().length, count);
});

test("hindrances: cause, order, days, option and claim", () => {
  const raise = (more, who = "kiran.j") =>
      raiseHindrance(deps, { actor: actor(who), body: { projectId: "LVR-A", title: "Stopped", cause: "CLIENT", from: "2026-12-17T08:00:00+05:30", wbsCode: "LVR-A.04.002", ...more } }, key()),
    row = (id) => one("SELECT * FROM site_hindrances WHERE id=?", id);
  fails(() => raise({ cause: "SUBCONTRACTOR" }), 422);
  fails(() => raise({ cause: "MOON" }), 422);
  fails(() => raise({ from: "2026-12-17" }), 422);
  fails(() => raise({ from: "2026-12-10T08:00:00+05:30" }), 422);
  fails(() => raise({ to: "2026-12-16T08:00:00+05:30" }), 422);
  fails(() => raise({}, "ramya.d"), 403);
  fails(() => raise({}, "gopal.k"), 403);
  const id = raise({ idle: [{ kind: "LABOUR", trade: "Bar bender", skill: "Skilled", count: 6, daysMilli: 1000 }] });
  fails(() => closeHindrance(deps, { actor: actor("kiran.j"), params: { id }, body: { version: 1, to: "2026-12-18T06:00:00Z" } }), 409);
  act("ramya.d", "SITE_HINDRANCE", id);
  // A cause of the client also needs the Project Manager (ERP-096).
  assert.equal(row(id).state, "SUBMITTED");
  act("ramesh.p", "SITE_HINDRANCE", id);
  assert.equal(row(id).state, "OPEN");
  const closed = closeHindrance(deps, { actor: actor("ramya.d"), params: { id }, body: { version: row(id).version, to: "2026-12-18T06:00:00Z" } });
  assert.deepEqual([closed.state, closed.days_lost], ["CLOSED", 2]);
  assert.equal("idle_cost_paise" in closed, false);
  assert.deepEqual(all("SELECT doc_id,amount_paise FROM core_posting_queue WHERE event_name='site.post.hindrance_claim'"), [[id, 510000]]);
  // A cause that is not the client's asks no money from the client.
  const rain = raise({ cause: "WEATHER", idle: [{ kind: "LABOUR", trade: "Bar bender", count: 1 }], to: "2026-12-18T05:00:00Z" });
  act("ramya.d", "SITE_HINDRANCE", rain);
  assert.equal(row(rain).state, "CLOSED");
  assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE event_name='site.post.hindrance_claim'").n, 1);
  const off = store(deps, actor("ramesh.p")).save("site_options", { key: "site.opt.hindrance", project_id: "LVR-A", value: "false", reason: "Not used here" });
  fails(() => raise({}), 404, "The hindrance register is switched off for this project");
  db.prepare("DELETE FROM site_options WHERE id=?").run(off);
  assert.deepEqual(daysLost(scope("LVR-A"), "2026-12-12T03:00:00Z", "2026-12-14T03:00:00Z"), { days_lost: 3, working_days: 2, days_milli: 3000, working_milli: 2000 });
});

test("what a person owes today, and the menu and My work before and after the pages", async () => {
  const due = (who, project, day) => dueEntries(deps, actor(who), project, day).map((e) => [e.title, e.dueTime]);
  assert.deepEqual(due("kiran.j", "LVR-A", "2026-12-19"), [["Daily labour", "19:00"], ["Daily measurement", "19:00"]]);
  assert.deepEqual(due("kiran.j", "LVR-A", "2026-12-17"), []);
  assert.deepEqual(due("ramya.d", "LVR-A", "2026-12-19"), []);
  const day = await (await as("kiran.j"))("ui/my-day?projectId=LVR-A");
  // Both pages are there (ERP-094, ERP-095).
  assert.deepEqual(day.sections.filter((x) => x.code === "site").flatMap((x) => x.rows.map((r) => r.link)), []);
  const nav = await (await as("mahesh.r"))("ui/navigation"),
    group = nav.groups.find((g) => g.title === "Site work");
  assert.deepEqual(group.pages.map((p) => p.path), ["/site/desk", "/site/planning", "/site/requisitions", "/site/labour", "/site/measure", "/site/hindrances", "/site/dprs", "/site/productivity", "/site/approvals", "/site/settings", "/site/quantities"]);
  assert.deepEqual(["/site/settings", "/site/desk", "/site/labour", "/site/measure", "/site/requisitions", "/site/hindrances", "/work"].map(sitePageBuilt), [true, true, true, true, true, true, true]);
  assert.deepEqual(
    all("SELECT label FROM ui_navigation_entries WHERE group_name='Site work' ORDER BY position").flat(),
    ["Site work dashboard", "My work desk", "Daily planning", "Requisitions from site", "Daily labour", "Daily measurement", "Hindrances", "Daily progress report", "Productivity", "Site work approvals", "Site work reports", "Site options", "Element quantities", "Site diary (DPR)"],
  );
  const entries = [{ path: "/home" }, { path: "/work", name: "My work" }, { path: "/site/desk" }],
    slot = (roles, list = entries) => phoneSlots(list, roles).compactBar[1].path;
  assert.equal(slot([{ code: "SE" }]), "/site/desk");
  assert.equal(slot([{ code: "QS" }]), "/work");
  assert.equal(slot([{ code: "SE" }], entries.slice(0, 2)), "/work");
});
test("the register of the module: options, sign-off chain and rights", async () => {
  const { default: baseline } = await import("../docs/erp/PERMISSION_BASELINE.json", { with: { type: "json" } });
  assert.deepEqual(baseline["site.settings.edit"], ["PM", "PD"]);
  assert.equal(new Set(siteOptions.map((o) => o.key)).size, siteOptions.length);
  assert.deepEqual(SIGN_OFF_CHAINS.sitework, ["SE", "CM", "PM"]);
  assert.deepEqual(
    all("SELECT generated_by_role,approved_by_role,authorised_by_role FROM core_signoff_chains WHERE report_key='sitework'"),
    [["SE", "CM", "PM"]],
  );
});
