// The daily measurement (ERP-095): what a row holds and is checked against, the
// steps of a sheet, what its approval does, the lists, and the measurement book.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { siteDesk } from "../seeds/demo/site.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { seedMeasuredDays, seedSiteMeasureRows } from "../seeds/demo/siteMeasure.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { writeActual } from "../src/server/modules/site/deskMeasure.js";
import { countCleared, saveSheet, sendSheet } from "../src/server/modules/site/measures.js";
import { getSummary } from "../src/server/modules/site/measurePages.js";
import { siteScope } from "../src/server/modules/site/service.js";
import { takeQuantity } from "../src/server/modules/plan/quantityProgress.js";
import { bringsProgress } from "../src/server/modules/ctr/jmsReview.js";
import { context } from "../src/server/modules/ctr/measurements.js";
import { measure } from "../src/server/modules/ctr/quantity.js";
import { workedMilli } from "../src/shared/siteMeasure.js";
import { settingOf } from "../src/server/modules/ctr/values.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { emit } from "../src/server/platform/events/index.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { store } from "../src/server/modules/updates/store.js";
import { registerWorkHold } from "../src/server/modules/core/workHolds.js";
const deps = withSite(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  desk = siteDesk(db, base.config),
  type = "SITE_DAILY_MEASURES",
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  save = (who, body, id) => saveSheet(deps, { actor: actor(who), params: { id }, body }, key()),
  send = (who, id) => sendSheet(deps, { actor: actor(who), params: { id } }, key()),
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: type, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  sheet = (reference) => one("SELECT * FROM site_daily_measure_sheets WHERE reference=?", reference),
  row = (id) => one("SELECT * FROM site_daily_measures WHERE id=?", id),
  activity = (code) => one("SELECT a.* FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.code=? AND d.state='APPROVED'", code);
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
function photo(who, projectId = "LVR-A") {
  desk.at("2026-12-18 09:00");
  return desk.photo(who, projectId, key(), "2026-12-18 08:50");
}
const steel = (more = {}) => ({
    activityId: activity("LVR-A.04.002-TB-S14").id,
    workOrderItemId: desk.orderItem("WOP-0001", 0),
    location: "Tower B, slab 14",
    quantityMilli: 2540,
    ...more,
  }),
  concrete = (more = {}) => ({
    activityId: activity("LVR-A.03.004-TB-S12").id,
    location: "Slab 12",
    unit: "m³",
    quantityMilli: 11000,
    ...more,
  }),
  lake = (rows, more = {}) => ({ projectId: "LVR-A", day: "2026-12-18", rows, ...more });
// The sheets that a test makes go away again, so that no test needs another.
function undone(fn) {
  return () => {
    db.exec("SAVEPOINT one_test");
    try {
      fn();
    } finally {
      db.exec("ROLLBACK TO one_test");
      db.exec("RELEASE one_test");
    }
  };
}
test.before(() => now("2026-12-18T06:30:00Z"));

test("the demo: the sheets of 17 Dec, and a second seeding adds nothing", async () => {
  const pm = await as("ramesh.p"),
    { rows } = await pm("site/measures?projectId=LVR-A&date=2026-12-17");
  assert.deepEqual(
    rows.map((r) => [r.sheetNo, r.state, r.location, r.doneMilli, r.plannedMilli, r.unit, r.subcontractor, r.orderNo, r.itemNo, r.crew, r.crewNeeded, r.crewWord, r.photoIds.length, r.words]),
    [
      ["DMS-0061", "APPROVED", "Tower B, columns level 12", 96000, 120000, "m²", null, null, null, 8, 8, "Balanced", 1, ["BELOW_PLAN", "WAITS"]],
      ["DMS-0061", "APPROVED", "Tower B, slab 14", 2500, 2540, "MT", "Bhavani Constructions", "WOP-0001", 1, 26, 34, "Short", 3, ["BELOW_PLAN", "WAITS"]],
    ],
  );
  assert.ok(rows[1].drawingRefs.some((r) => r.drawingNo === "LVR-STR-TB-112" && r.revision === "C"));
  const chain = workflow(deps).protocol(actor("ramesh.p"), { docType: type, docId: sheet("DMS-0061").id });
  assert.deepEqual(chain.steps.filter((x) => x.by).map((x) => x.by), ["Kiran J", "Ramesh P"]);
  const waiting = workflow(deps).protocol(actor("venkat.s"), { docType: type, docId: sheet("DMS-0062").id });
  assert.deepEqual(waiting.waitingWith.names, ["Venkat S"]);
  const bridge = await (await as("venkat.s"))("site/measures?projectId=NH44-B&date=2026-12-17");
  assert.deepEqual(
    bridge.rows.map((r) => [r.doneMilli, r.unit, r.subcontractor, r.plannedMilli]).sort(),
    [[12000, "m", "Krishna Piling", null], [3100, "MT", null, 3200], [36000, "m", "Krishna Piling", null]],
  );
  assert.equal(seedSiteMeasureRows(db, base.config), 0);
  assert.throws(() => seedSiteMeasureRows(db, { ...base.config, demo: false }), /disabled/);
});
test("the quantity from the dimensions: steel, a volume with a deduction, a length, and a unit without", undone(() => {
  const bars = (rows, more) => save("raju.b", lake([steel({ working: rows, ...more })])).rows[0];
  const weights = settingOf(store(deps, actor("raju.b")), "LVR-A", "ctr.jms.bar_weights");
  assert.equal(weights[16], 1580);
  // 100 bars of 16 mm, 12.5 m each: 1.975 t. The typed figure does not count.
  const made = bars([{ mark: "A1", diameter: 16, bars: 100, length: 12.5 }], { quantityMilli: 9 });
  assert.equal(made.quantity_milli, 1975);
  assert.deepEqual(made.working, [{ mark: "A1", diameter: 16, bars: 100, length: 12.5 }]);
  const of = (rows, more) => save("raju.b", { version: sheet("DMS-0063").version, rows: [concrete({ working: rows, ...more })] }, sheet("DMS-0063").id).rows[0].quantity_milli;
  assert.equal(of([{ description: "Bay", number: 2, length: 5, breadth: 4, depth: 0.15 }, { description: "Duct", number: 1, length: 1, breadth: 1, depth: 0.15, deduct: true }]), 5850);
  assert.equal(of([{ description: "Edge", number: 3, length: 2.5 }], { unit: "m" }), 7500);
  assert.equal(of([{ description: "Face", number: 1, length: 2.5, breadth: 2 }], { unit: "m²" }), 5000);
  fails(() => of([{ description: "Bay", number: 1, length: 5, breadth: 4 }]), 422, "Check measurement rows");
  fails(() => of([{ mark: "A1", diameter: 17, bars: 1, length: 1 }], { unit: "MT" }), 422, "Check measurement rows");
  fails(() => of([{ description: "Lot", number: 1 }], { unit: "no." }), 422, "This unit is entered as a number");
}));
test("the figure of the form while the dimensions are typed is the figure of the server", () => {
  const weights = settingOf(store(deps, actor("raju.b")), "LVR-A", "ctr.jms.bar_weights");
  for (const [unit, rows] of [
    ["MT", [{ mark: "A", diameter: 20, bars: 7, length: 11.735 }, { mark: "B", diameter: 8, bars: 33, length: 1.2 }]],
    ["kg", [{ mark: "A", diameter: 12, bars: 3, length: 11.7 }]],
    ["m³", [{ description: "a", number: 3, length: 5.25, breadth: 4.1, depth: 0.125 }, { description: "b", number: 1, length: 1.1, breadth: 1, depth: 0.125, deduct: true }]],
    ["m²", [{ description: "a", number: 2, length: 3.333, breadth: 1.5 }]],
    ["m", [{ description: "a", number: 4, length: 0.333 }]],
  ])
    assert.equal(workedMilli(unit, rows, weights), measure({ unit, description: "" }, rows, weights), unit);
  assert.equal(workedMilli("m", [{ number: 1 }], weights), null);
  assert.equal(workedMilli("no.", [{ number: 1 }], weights), null);
});
test("a sheet needs its photos before it goes, and only photos of the person", undone(() => {
  const draft = save("raju.b", lake([steel()]));
  fails(() => send("raju.b", draft.id), 422, "Photos are missing. Every row needs at least 1");
  fails(() => save("raju.b", { version: 1, rows: [steel({ photoIds: [photo("mahender.g", "NH44-B")] })] }, draft.id), 422, "Check the photos");
  const mine = photo("raju.b"),
    saved = save("raju.b", { version: 1, rows: [steel({ photoIds: [mine] })] }, draft.id);
  assert.equal(saved.rows[0].id, draft.rows[0].id);
  // The photo belongs to the sheet now, so everybody who sees the sheet sees it.
  assert.equal(one("SELECT entity_id FROM core_file_meta WHERE file_id=?", mine).entity_id, draft.id);
  store(deps, actor("ramesh.p")).save("site_options", { key: "site.measure_min_photos", project_id: "LVR-A", value: "2", reason: "Client asks" });
  fails(() => send("raju.b", draft.id), 422, "Photos are missing. Every row needs at least 2");
}));
test("beyond the work order and beyond the budget need a reason, also on two sheets side by side", undone(() => {
  const item = one("SELECT * FROM ctr_work_order_items WHERE id=?", desk.orderItem("WOP-0001", 0)),
    // 1,604.500 before the ERP and 7.500 in the demo.
    left = item.quantity_milli - 1604500 - 7500,
    site = { siteId: one("SELECT id FROM proj_sites WHERE code='LVR-A-SITE'").id };
  fails(() => save("raju.b", lake([steel({ quantityMilli: left + 1 })])), 422, "Beyond the work order: give a reason");
  // Up to the last kilogram there is nothing to say.
  const full = save("raju.b", lake([steel({ quantityMilli: left, photoIds: [photo("raju.b")] })]));
  assert.deepEqual(full.rows[0].checks.words, []);
  assert.deepEqual([full.rows[0].checks.before, full.rows[0].checks.limit], [1612000, 2140000]);
  const second = save("raju.b", lake([steel({ quantityMilli: 100, photoIds: [photo("raju.b")] })], site));
  assert.deepEqual(second.rows[0].checks.words, []);
  send("raju.b", full.id);
  // The first sheet waits for its check and counts already.
  fails(() => send("raju.b", second.id), 422, "Beyond the work order: give a reason");
  const told = save("raju.b", { version: second.version, rows: [steel({ quantityMilli: 100, reason: "Extra laps told by the consultant", photoIds: JSON.parse(row(second.rows[0].id).proof_files) })] }, second.id);
  assert.deepEqual(told.rows[0].checks.words, ["BEYOND_ORDER"]);
  assert.equal(send("raju.b", second.id).status, "SUBMITTED");
  // Our gang against the budget of the work: 18,640 m³, of which 13,980 are certified.
  const other = { projectId: "LVR-A", day: "2026-12-16", ...site },
    over = concrete({ quantityMilli: 18640000 - 13980000 + 1 });
  fails(() => save("raju.b", { ...other, rows: [over] }), 422, "Beyond the budget quantity: give a reason");
  assert.deepEqual(save("raju.b", { ...other, rows: [{ ...over, reason: "Thicker slab" }] }).rows[0].checks.words, ["BEYOND_BUDGET"]);
}));
test("the tolerance of the work order counts, and two rows of one item add up", undone(() => {
  const id = desk.orderItem("WOP-0001", 0),
    left = 2140000 - 1604500 - 7500,
    half = Math.ceil(left / 2) + 1,
    rows = [steel({ quantityMilli: half }), steel({ location: "Tower B, slab 15", quantityMilli: half })];
  fails(() => save("raju.b", lake(rows)), 422, "Beyond the work order: give a reason");
  db.prepare("UPDATE ctr_work_orders SET tolerance_bp=500 WHERE id=(SELECT work_order_id FROM ctr_work_order_items WHERE id=?)").run(id);
  assert.deepEqual(save("raju.b", lake(rows)).rows.map((r) => r.checks.words), [[], []]);
}));
test("above the plan needs a reason; the plan comes from the planned work", undone(() => {
  const item = one("SELECT * FROM site_work_items WHERE reference='WI-0101'"),
    from = (more) => ({ workItemId: item.id, workOrderItemId: item.work_order_item_id, ...more });
  fails(() => save("raju.b", lake([from({ quantityMilli: 2795, plannedMilli: 9000 })])), 422, "Give a reason: more than 10 % above the plan");
  const { rows } = save("raju.b", lake([from({ quantityMilli: 2794, plannedMilli: 9000 })]));
  assert.deepEqual([rows[0].planned_qty, rows[0].location, rows[0].crew_needed], [2540, item.location, item.crew_needed]);
}));
test("a figure that waited on a phone is kept when its reason is missing, and does not go by itself", undone(() => {
  const waited = { offline: { madeAt: "2026-12-18T04:00:00Z" }, send: true },
    mine = photo("raju.b"),
    kept = save("raju.b", lake([concrete({ plannedMilli: 5000, photoIds: [mine] })], waited));
  assert.deepEqual([kept.state, kept.entered_offline, kept.rows[0].checks.words], ["DRAFT", 1, ["ABOVE_PLAN"]]);
  // Saved and sent in one step when nothing is missing.
  const gone = save("raju.b", { ...waited, version: kept.version, rows: [concrete({ plannedMilli: 5000, reason: "Two pumps", photoIds: [mine] })] }, kept.id);
  assert.equal(gone.state, "SUBMITTED");
}));
test("somebody began the day meanwhile: both versions, then the version that the person picks", undone(() => {
  const theirs = save("kiran.j", lake([concrete()]));
  let answer;
  try {
    save("raju.b", lake([steel()]));
  } catch (e) {
    answer = e;
  }
  assert.equal(answer.status, 409);
  assert.equal(answer.iamDetails.conflict.current.id, theirs.id);
  const picked = save("raju.b", lake([steel()], { version: theirs.version }));
  assert.deepEqual([picked.id, picked.rows.map((r) => r.unit)], [theirs.id, ["MT"]]);
  // The row of the first person is gone. Its phone version comes back as a new row,
  // and a sheet of another person is not sent by it.
  const back = save("raju.b", { version: picked.version, send: true, rows: [{ ...concrete({ photoIds: [photo("raju.b")] }), id: theirs.rows[0].id }] }, theirs.id);
  assert.notEqual(back.rows[0].id, theirs.rows[0].id);
  assert.deepEqual([back.state, back.rows.length], ["DRAFT", 1]);
  fails(() => save("raju.b", { version: 1, rows: [] }, theirs.id), 409);
}));
test("the steps: who checks goes by who wrote the figures, and a later drawing stops the sending", undone(() => {
  const waits = (id) => workflow(deps).protocol(actor("ramesh.p"), { docType: type, docId: id }).waitingWith.names,
    draft = save("raju.b", lake([concrete({ photoIds: [photo("raju.b")] })])),
    [r] = draft.rows;
  // Saved again without a change: the row stays with the person who wrote it.
  const again = save("kiran.j", { version: draft.version, rows: [{ ...concrete(), id: r.id, photoIds: r.photoIds }] }, draft.id);
  assert.deepEqual([again.rows[0].entered_by, again.rows[0].version], ["CLS:raju.b", r.version]);
  send("raju.b", draft.id);
  assert.ok(waits(draft.id).includes("Kiran J"));
  act("kiran.j", draft.id, { action: "return", comment: "Which bay?" });
  assert.deepEqual([sheet("DMS-0063").state, sheet("DMS-0063").sent_back], ["DRAFT", "Which bay?"]);
  // The Site Engineer corrects the row in its place: the check goes to the manager.
  save("kiran.j", { version: sheet("DMS-0063").version, rows: [{ ...concrete({ quantityMilli: 10000 }), id: r.id, photoIds: r.photoIds }] }, draft.id);
  assert.deepEqual([row(r.id).created_by, row(r.id).entered_by], ["CLS:raju.b", "CLS:kiran.j"]);
  fails(() => send("kiran.j", draft.id), 403, "Only the maker can do this");
  send("raju.b", draft.id);
  assert.deepEqual(waits(draft.id), ["Ramya D"]);
  act("ramya.d", draft.id, { action: "return", comment: "Which revision?" });
  const [ref] = JSON.parse(row(r.id).drawing_refs_json);
  assert.ok(ref);
  db.prepare("UPDATE engg_drawing_revisions SET superseded_at='2026-12-18T06:00:00Z' WHERE id=?").run(ref.revisionId);
  assert.throws(() => send("raju.b", draft.id), (e) => e.status === 422 && /is superseded by/.test(e.message));
}));
test("the approval moves the progress of the activity once, and a joint measurement does not add it again", undone(() => {
  const work = () => activity("LVR-A.04.002-TB-S14"),
    s = store(deps, actor("ramesh.p")),
    ledger = () => all("SELECT source,quantity_milli FROM plan_quantity_progress WHERE activity_id=? ORDER BY rowid", work().id);
  // The steel of the demo waits for its RFI (ERP-103). Without that rule it counts:
  // 7.500 of 15.600 MT.
  assert.deepEqual([work().progress_bp, ledger()], [0, []]);
  putSettings(deps, { actor: actor("ramesh.p"), body: { key: "qa.opt.measure_needs_rfi", projectId: "LVR-A", value: false, reason: "For this test" } });
  countCleared({ projectId: "LVR-A" }, actor("ramya.d"), deps);
  assert.deepEqual([work().progress_bp, ledger()], [4808, [["DAILY", 2500], ["DAILY", 2500], ["DAILY", 2500]]]);
  const { id } = save("raju.b", lake([steel({ photoIds: [photo("raju.b")] })]));
  send("raju.b", id);
  act("kiran.j", id);
  assert.equal(work().progress_bp, 4808);
  act("ramesh.p", id);
  assert.equal(work().progress_bp, Math.round((10040 * 10000) / 15600));
  const { id: rowId } = one("SELECT id FROM site_daily_measures WHERE sheet_id=?", id);
  assert.equal(takeQuantity(s, { projectId: "LVR-A", activityId: work().id, day: "2026-12-18", source: "DAILY", sourceId: rowId, quantityMilli: 2540, unit: "MT" }), false);
  assert.equal(ledger().length, 4);
  // Work that Planning had at 60 % keeps it as its opening. Never above the whole.
  const pier = activity("NH44-B.04.001-P7");
  db.prepare("UPDATE plan_activities SET progress_bp=6000 WHERE id=?").run(pier.id);
  const take = (quantityMilli, unit = "m³") =>
    takeQuantity(s, { projectId: "NH44-B", activityId: pier.id, day: "2026-12-18", source: "DAILY", sourceId: key(), quantityMilli, unit });
  take(19200);
  assert.equal(activity("NH44-B.04.001-P7").progress_bp, 7000);
  take(500, "MT");
  assert.equal(activity("NH44-B.04.001-P7").progress_bp, 7000);
  take(192000);
  assert.equal(activity("NH44-B.04.001-P7").progress_bp, 10000);
  assert.deepEqual(all("SELECT source,quantity_milli FROM plan_quantity_progress WHERE activity_id=? AND unit='m³' ORDER BY rowid", pier.id), [["OPENING", 115200], ["DAILY", 19200], ["DAILY", 192000]]);
}));
test("the progress of the work desk writes one row for the day, and asks for the reason only when the sheet goes", undone(() => {
  const g = siteScope(deps, actor("raju.b"), "LVR-A", "site.desk.view", "ff.site.p1903"),
    item = one("SELECT * FROM site_work_items WHERE reference='WI-0101'"),
    post = (actualMilli, note) => writeActual(g, item, { actualMilli, note, photoIds: [photo("raju.b")] }, key());
  assert.equal(post(2500).written, true);
  assert.equal(post(3000).written, true);
  const { id } = sheet("DMS-0063"),
    rows = db.prepare("SELECT * FROM site_daily_measures WHERE sheet_id=? AND deleted_at IS NULL").all(id);
  assert.deepEqual(rows.map((r) => [r.quantity_milli, r.planned_qty, JSON.parse(r.proof_files).length, JSON.parse(r.checks_json).words]), [[3000, 2540, 2, ["ABOVE_PLAN"]]]);
  fails(() => send("raju.b", id), 422, "Give a reason: more than 10 % above the plan");
}));
test("the elements of the drawing go with the row, and only those of its work", undone(() => {
  const item = one("SELECT * FROM site_work_items WHERE reference='WI-0102'"),
    [[c1], [c2]] = all("SELECT id FROM engg_elements WHERE code IN ('C1','C2') ORDER BY code"),
    // The demo item names no activity, so the row does.
    from = (elements) => lake([{ workItemId: item.id, activityId: activity("LVR-A.03.004-TB-S12").id, unit: "m²", quantityMilli: 24000, elements }]),
    { rows } = save("raju.b", from([c2, c1, c1]));
  assert.deepEqual(rows[0].elements.map((e) => [e.code, e.drawingNo, e.revision]).sort(), [["C1", "LVR-STR-TB-208", "B"], ["C2", "LVR-STR-TB-208", "B"]]);
  fails(() => save("raju.b", { ...from(["nothing"]), version: 1 }), 422, "Check the elements");
}));
test("an open NCR on the activity and the place shows on the row", async () => {
  const ncr = one("SELECT * FROM qa_ncrs WHERE status NOT IN ('CLOSED','CONCESSION_APPROVED') AND activity_id IS NOT NULL AND project_id='NH44-B'"),
    words = async () =>
      (await (await as("venkat.s"))("site/measures?projectId=NH44-B&date=2026-12-17&activityId=" + ncr.activity_id)).rows.map((r) => [r.words.includes("NCR"), r.ncrs.map((n) => n.reference)]);
  // The NCR is on pile P8-3, the row on the whole pier: every word of the row is in it.
  assert.deepEqual(await words(), [[true, [ncr.reference]], [true, [ncr.reference]], ].slice(0, (await words()).length));
  db.prepare("UPDATE qa_ncrs SET location='Pier P9' WHERE id=?").run(ncr.id);
  assert.ok((await words()).every(([under]) => !under));
  db.prepare("UPDATE qa_ncrs SET location=? WHERE id=?").run(ncr.location, ncr.id);
});
test("the totals by day, activity, place and subcontractor, with the week and the month", async () => {
  const pm = await as("ramesh.p"),
    by = (name) => pm("site/measures/summary?projectId=LVR-A&from=2026-12-15&to=2026-12-17&by=" + name),
    brief = (x) => x.rows.map((r) => [r.label, r.unit, r.doneMilli, r.plannedMilli, r.shareBp]);
  assert.deepEqual(brief(await by("day")), [
    ["2026-12-17", "MT", 2500, 2540, 9843],
    ["2026-12-17", "m²", 96000, 120000, 8000],
    ["2026-12-16", "MT", 2500, 2540, 9843],
    ["2026-12-15", "MT", 2500, 2540, 9843],
  ]);
  assert.deepEqual(brief(await by("subcontractor")), [["Bhavani Constructions", "MT", 7500, 7620, 9843], [null, "m²", 96000, 120000, 8000]]);
  assert.deepEqual(brief(await by("location")).map((r) => r[0]), ["Tower B, columns level 12", "Tower B, slab 14"]);
  assert.equal((await by("activity")).rows.length, 2);
  const { week, month, day } = await by("day");
  assert.deepEqual([week.from, month.from, day.units.length], ["2026-12-14", "2026-12-01", 2]);
  assert.deepEqual(week.units.find((u) => u.unit === "MT").doneMilli, 7500);
  await pm("site/measures/summary?projectId=LVR-A&by=moon", "GET", undefined, 422);
  await pm("site/measures/summary?projectId=LVR-A&from=2026-12-18&to=2026-12-01", "GET", undefined, 422);
});
test("the form offers the planned work of the day with what is left, and the work of the schedule", async () => {
  const raju = await as("raju.b"),
    form = await raju("site/measures/form?projectId=LVR-A&date=2026-12-18"),
    slab = form.plan.find((x) => x.workNo === "WI-0101");
  assert.deepEqual([form.oldest, form.minPhotos, form.overPlanPct], ["2026-12-15", 1, 10]);
  assert.deepEqual([slab.plannedMilli, slab.unit, slab.orderNo, slab.itemNo, slab.missing], [2540, "MT", "WOP-0001", 1, null]);
  assert.deepEqual(slab.room, { word: "BEYOND_ORDER", before: 1612000, limit: 2140000, most: 2140000 });
  const work = await raju("site/measures/work?projectId=LVR-A&q=slab%2014"),
    [tmt] = work.filter((x) => x.activityCode === "LVR-A.04.002-TB-S14");
  assert.deepEqual([tmt.unit, tmt.orders.map((o) => o.orderNo + "/" + o.itemNo)], ["MT", ["WOP-0001/1"]]);
  assert.ok(work.every((x) => /slab 14/i.test(x.activity)));
});
test("rights: no right, another project, a stranger's sheet, and a repeated request", async () => {
  const raju = await as("raju.b"),
    qs = await as("pavan.r"),
    stores = await as("naresh.p");
  for (const path of ["site/measures", "site/measures/summary", "site/measures/day", "site/measures/book"]) {
    await raju(path + "?projectId=LVR-A");
    await raju(path + "?projectId=NH44-B", "GET", undefined, 403);
    await stores(path, "GET", undefined, 403);
  }
  await qs("site/measures/form?projectId=LVR-A", "GET", undefined, 403);
  await qs("site/measures/form", "GET", undefined, 403);
  await stores("site/measure-sheets/none", "GET", undefined, 403);
  await qs("site/measures/work?projectId=LVR-A", "GET", undefined, 403);
  await qs("site/measure-sheets", "POST", lake([concrete()]), 403);
  await raju("site/measure-sheets/" + sheet("DMS-0062").id, "GET", undefined, 404);
  await raju("site/measure-sheets/none", "GET", undefined, 404);
  // The Quantity Surveyor reads the sheet and gets no buttons, and nobody reads money here.
  const seen = await qs("site/measure-sheets/" + sheet("DMS-0061").id);
  assert.deepEqual([seen.canEdit, seen.canSend, seen.maker, seen.rows.length], [false, false, "Raju B", 2]);
  assert.equal(JSON.stringify(seen).includes("aise"), false);
  // One request twice makes one sheet, and the sheet is changed and sent over the same doors.
  const k = key(),
    body = lake([concrete({ photoIds: [photo("raju.b")] })]),
    made = await raju("site/measure-sheets", "POST", body, 201, k);
  assert.equal((await raju("site/measure-sheets", "POST", body, 201, k)).id, made.id);
  assert.equal(one("SELECT count(*) n FROM site_daily_measure_sheets WHERE day='2026-12-18'").n, 1);
  assert.deepEqual([made.canEdit, made.canSend, made.notReady, Object.keys(made.photos).length], [true, true, null, 1]);
  const changed = await raju("site/measure-sheets/" + made.id, "PUT", { version: made.version, rows: [{ ...body.rows[0], id: made.rows[0].id, quantityMilli: 12000 }] });
  assert.deepEqual([changed.rows[0].id, changed.rows[0].doneMilli], [made.rows[0].id, 12000]);
  await raju("site/measure-sheets/" + made.id, "PUT", { version: made.version, rows: [] }, 409);
  assert.equal((await raju("site/measure-sheets/" + made.id + "/send", "POST", {})).state, "SUBMITTED");
  await raju("site/measure-sheets/" + made.id + "/send", "POST", {}, 409);
  const { sheets, projects } = await raju("site/measures/day?projectId=LVR-A&date=2026-12-18");
  assert.deepEqual([sheets.map((x) => [x.reference, x.state, x.entries]), projects[0].canStart], [[["DMS-0063", "SUBMITTED", 1]], false]);
  // It would stand in the way of the scenario below.
  db.prepare("UPDATE site_daily_measures SET deleted_at='x' WHERE sheet_id=?").run(made.id);
  db.prepare("UPDATE site_daily_measure_sheets SET deleted_at='x' WHERE id=?").run(made.id);
});
test("the measurement book: the word of the daily match for JMS-0001 to 0003, slab 14 not measured yet, and the memo", async () => {
  const memo = (project) =>
    all("SELECT amount_paise FROM core_posting_queue WHERE event_name='site.post.work_done_accrual' AND project_id=? ORDER BY rowid", project).flat();
  seedDashboard({ db, config: base.config });
  assert.ok(seedMeasuredDays(db, base.config) > 0);
  assert.equal(seedMeasuredDays(db, base.config), 0);
  now("2026-12-18T14:00:00Z");
  const se = await as("kiran.j"),
    match = async (who, reference) =>
      (await (await as(who))("ctr/measurements/" + one("SELECT id FROM ctr_measurements WHERE reference=?", reference).id + "/daily-match")).map((l) => [l.total, l.status]);
  assert.deepEqual(await match("kiran.j", "JMS-0001"), [[25400, "Same"], [398500, "Same"]]);
  assert.deepEqual(await match("mounika.s", "JMS-0002"), [[182000, "Same"], [22000, "Same"], [214000, "Same"]]);
  assert.deepEqual(await match("mounika.s", "JMS-0003"), [[96000, "Same"], [31000, "Same"]]);
  const { rows } = await se("site/measures/book?projectId=LVR-A&from=2026-12-01&to=2026-12-18");
  assert.deepEqual(
    rows.map((r) => [r.reference, r.orderNo, r.itemNo, r.dailyMilli, r.bookMilli, r.unit, r.word]),
    [
      ["JMS-0001", "WOP-0001", 1, 25400, 25400, "MT", "Same"],
      ["JMS-0001", "WOP-0001", 2, 398500, 398500, "m³", "Same"],
      [null, "WOP-0001", 1, 7500, null, "MT", "Not measured yet"],
    ],
  );
  // The supervisor does not read the measurement book: no panel, and no figure of it.
  assert.equal((await (await as("raju.b"))("site/measures/book?projectId=LVR-A&from=2026-12-01&to=2026-12-18")).rows, null);
  // The bill of JMS-0001 is not approved yet: its work waits as a memo at the rates of the order, and the bill takes it back once.
  const slabs = memo("LVR-A");
  assert.equal(slabs.reduce((a, b) => a + b, 0), Math.round(32.9 * 620000) + Math.round(398.5 * 42000));
  const bill = one("SELECT * FROM ctr_bills WHERE reference='SRA-0001'"),
    post = () =>
      emit(deps, actor("lakshmi.v"), "ctr.post.bill_approved", {
        projectId: bill.project_id, docNo: bill.reference, docType: "CTR_SUB_BILL", docId: bill.id, docOn: bill.billed_on, amountPaise: bill.gross_paise, postingDate: "2026-12-18",
        wbsCode: null, budgetLineId: null, costCode: null, subcontractorId: null, workOrderId: bill.work_order_id, gst: 0, tds: 0,
      });
  db.prepare("UPDATE ctr_bills SET state='APPROVED' WHERE id=?").run(bill.id);
  post();
  post();
  // Slab 14 is on no bill: 7.500 MT stay.
  assert.equal(memo("LVR-A").reduce((a, b) => a + b, 0), 7.5 * 620000);
  // JMS-0002 was billed before its days were approved here: no memo for it.
  assert.deepEqual(memo("NH44-B").length, 2);
});
test("progress is recorded once: a joint measurement made from daily rows asks Planning for nothing", () => {
  const s = store(deps, actor("ramesh.p")),
    g = () => context(deps, actor("ramesh.p"), "JMS-0001");
  assert.equal(bringsProgress(g()), false);
  s.save("ctr_options", { key: "ctr.jms.progress_source", project_id: "LVR-A", value: '"JMS"', reason: "Trial month" });
  assert.equal(bringsProgress(g()), false);
  // Without the daily rows of one of its lines it does.
  db.prepare("UPDATE site_daily_measures SET location='elsewhere' WHERE unit='m³'").run();
  assert.equal(bringsProgress(g()), true);
});
// The last test: it puts its own reader in the place of that of Quality.
test("a row behind an open hold point is measured, and counts once after the inspection", undone(() => {
  const work = () => activity("LVR-A.04.002-TB-S14").progress_bp,
    before = work(),
    approvedMilli = () =>
      getSummary(deps, { actor: actor("ramesh.p"), query: { projectId: "LVR-A", from: "2026-12-18", to: "2026-12-18" } }).day.units[0].approvedMilli,
    decided = () => emit(deps, actor("ramya.d"), "qa.rfi.decided", { projectId: "LVR-A", docId: key(), docNo: "RFI-9", result: "APPROVED", pointType: "HOLD", holdLifted: true, ncrId: null, elements: [], cleared: [], final: true });
  let open = true;
  const drop = registerWorkHold((_g, rows) => new Map(open ? rows.map((r) => [r.id, { word: "Waiting for RFI", reason: "Steel of slab 14", reference: null, requestId: null }]) : []));
  try {
    const { id } = save("raju.b", lake([steel({ photoIds: [photo("raju.b")] })]));
    send("raju.b", id);
    act("kiran.j", id);
    act("ramesh.p", id);
    const { id: rowId } = one("SELECT id FROM site_daily_measures WHERE sheet_id=?", id),
      taken = () => one("SELECT count(*) n FROM plan_quantity_progress WHERE source='DAILY' AND source_id=?", rowId).n;
    assert.deepEqual([row(rowId).state, JSON.parse(row(rowId).checks_json).waits, taken(), work()], ["APPROVED", 1, 0, before]);
    assert.equal(approvedMilli(), 0);
    // Another inspection of the project changes nothing for it.
    decided();
    assert.equal(taken(), 0);
    open = false;
    // The 7.500 MT of the demo waited too.
    decided();
    decided();
    assert.deepEqual([JSON.parse(row(rowId).checks_json).waits, taken(), work()], [undefined, 1, Math.round((10040 * 10000) / 15600)]);
    assert.equal(approvedMilli(), 2540);
  } finally {
    drop();
  }
}));
