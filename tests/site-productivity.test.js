// Productivity against the norms (ERP-394): the output from the approved papers, the
// norm of the rate analysis, the cost of the gap, the reminder after three days, the
// machine hours, the concrete by place and the rights.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { seedSiteProductivityRows } from "../seeds/demo/siteProductivity.js";
import { siteDesk } from "../seeds/demo/site.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { normBook } from "../src/server/modules/est/norms.js";
import { concreteSupply } from "../src/server/modules/rmc/siteSupply.js";
import { withSite } from "../src/server/modules/site/index.js";
import { saveLabour, sendLabour } from "../src/server/modules/site/labour.js";
import { saveSheet, sendSheet } from "../src/server/modules/site/measures.js";
import { dailyRows, lowWorks } from "../src/server/modules/site/productivity.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { unitKey } from "../src/shared/siteProductivity.js";
const lake = "LVR-A",
  today = "2026-12-18",
  deps = withSite(withEngg({ ...base, clock })),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  act = (who, type, id) => {
    const flow = workflow(deps);
    flow.transition(
      actor(who),
      flow.protocol(actor(who), { docType: type, docId: id }).taskId,
      "act",
      { action: "approve" },
      key(),
    );
  },
  activity = (code) => one("SELECT * FROM plan_activities WHERE code=? AND deleted_at IS NULL", code),
  scope = (who = "ramesh.p", projectId = lake) => ({
    deps,
    actor: actor(who),
    s: store(deps, actor(who)),
    projectId,
    day: today,
  });
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
async function refused(who, path, method, body, status) {
  const call = await as(who),
    before = one("SELECT count(*) n FROM core_audit").n;
  await call(path, method, body, status);
  assert.equal(one("SELECT count(*) n FROM core_audit").n, before, "a refused call wrote something");
}
let shuttering, bending, photo;
// A sheet of 18 Dec that is measured and approved.
function measure(rows, siteId) {
  const { id } = saveSheet(
    deps,
    { actor: actor("raju.b"), body: { projectId: lake, day: today, siteId, rows: rows.map((r) => ({ photoIds: [photo()], ...r })) } },
    key(),
  );
  sendSheet(deps, { actor: actor("raju.b"), params: { id } }, key());
  act("kiran.j", "SITE_DAILY_MEASURES", id);
  act("ramesh.p", "SITE_DAILY_MEASURES", id);
  return id;
}
function labour(lines, siteId, approve = true) {
  const { id } = saveLabour(
    deps,
    { actor: actor("kiran.j"), body: { projectId: lake, day: today, siteId, lines: lines.map(([trade, headcount, split, otHoursMilli]) => ({ category: "OWN_GANG", trade, headcount, foreman: "Mallesh T", ...(otHoursMilli && { otHoursMilli }), split: split.map(([to, manDaysMilli]) => ({ ...to, manDaysMilli })) })) } },
    key(),
  );
  sendLabour(deps, { actor: actor("kiran.j"), params: { id } }, key());
  if (approve) act("ramya.d", "SITE_DAILY_LABOUR", id);
  return id;
}
test.before(() => {
  advance(Date.parse(today + "T06:30:00Z") - clock());
  assert.ok(seedSiteLabourRows(db, base.config) > 0);
  assert.ok(seedSiteProductivityRows(db, base.config) > 0);
  assert.equal(seedSiteProductivityRows(db, base.config), 0);
  assert.throws(() => seedSiteProductivityRows(db, { ...base.config, demo: false }), /disabled/);
  shuttering = activity(lake + ".03.004-BC-SH");
  bending = activity(lake + ".04.002-BC-BB");
  const desk = siteDesk(db, base.config);
  let n = 0;
  photo = () => desk.photo("raju.b", lake, "productivity-" + ++n, today + " 11:00");
});

test("the demo of Block C: shuttering at 78 % of its norm and bar bending at 104 %", async () => {
  const pm = await as("ramesh.p"),
    d = await pm("site/productivity?projectId=" + lake);
  assert.deepEqual([d.from, d.to, d.groupBy], ["2026-12-14", today, "activity"]);
  const [low, high] = d.rows;
  assert.deepEqual(
    [low.activity, low.unit, low.doneMilli, low.spentMilli, low.outputMilli, low.normOutputMilli, low.labourBp],
    ["Shuttering, first floor · Block C", "m²", 280800, 30000, 9360, 12000, 7800],
  );
  assert.deepEqual(low.trend.map((x) => [x.at, x.bp]), [["2026-12-14", 7750], ["2026-12-15", 7900], ["2026-12-16", 7750]]);
  assert.deepEqual(
    [high.activity, high.doneMilli, high.spentMilli, high.labourBp, high.machineMilli, high.machineBp],
    ["Bar bending, first floor · Block C", 3120, 24000, 10400, 6000, 10500],
  );
  // 280.8 m² need 23.4 days; 30 were spent. 6.6 days at the mean of ₹900 and ₹650.
  assert.equal(low.costPaise, Math.round(6.6 * 77500));
  // Less than the norm allows is a saving.
  assert.ok(high.costPaise < 0);
  // Work that waits for its inspection is named and not counted.
  const waits = d.rows.find((r) => r.activity.startsWith("TMT in slab 14"));
  assert.deepEqual([waits.bp, waits.doneMilli, waits.words], [null, null, [{ word: "WAITS", rows: 3 }]]);
  assert.deepEqual([d.worst.foreman, d.best.foreman], ["Mallesh T", "Srisailam V"]);
  assert.deepEqual(d.low.map((a) => [a.activity, a.limitPct]), [[low.activity, 80]]);
  // Labour of a paper on work that nobody measured that day is told apart.
  assert.ok(d.loose.some((x) => x.note === "Slab 14 TMT" && x.trade === "Bar bender"));
  // The tile: the lowest first, and no more than five.
  const tile = await pm("site/productivity/lowest?projectId=all");
  assert.deepEqual(tile.rows.map((r) => r.bp), [7800, 10400]);
});

test("output per labour day from the daily labour, the trades and the correction of a paper", async () => {
  // Ten people on the sheet say nothing once the labour paper names the work.
  measure([
    { activityId: shuttering.id, location: "Block C, slab", quantityMilli: 96000, unit: "m²", crew: 10, foreman: "Mallesh T" },
  ]);
  const row = () => dailyRows(scope(), today, today).rows.find((r) => r.activityId === shuttering.id && !r.siteId);
  assert.deepEqual([row().labourSource, row().spentMilli], ["CREW", 10000]);
  const paper = labour([
    ["Carpenter", 4, [[{ activityId: shuttering.id }, 4000]], 8000],
    ["Helper", 6, [[{ wbsCode: shuttering.wbs_code }, 4000], [{ wbsCode: bending.wbs_code }, 2000]]],
  ], undefined, false);
  assert.equal(row().labourSource, "CREW", "a paper that waits is not counted");
  act("ramya.d", "SITE_DAILY_LABOUR", paper);
  const r = row();
  assert.deepEqual(r.labour, [{ trade: "Carpenter", milli: 4000 }, { trade: "Helper", milli: 4000 }]);
  assert.deepEqual([r.labourSource, r.spentMilli, r.otMilli, r.earnedMicro], ["PAPER", 8000, 8000, 8000000]);
  const d = await (await as("ramesh.p"))(`site/productivity?projectId=${lake}&from=${today}&to=${today}&activityId=${shuttering.id}`);
  assert.deepEqual([d.rows.length, d.rows[0].outputMilli, d.rows[0].labourBp, d.rows[0].costPaise], [1, 12000, 10000, 0]);
  const byDay = await (await as("ramesh.p"))(`site/productivity?projectId=${lake}&from=${today}&groupBy=day&activityId=${shuttering.id}`),
    sheet = one("SELECT h.reference r FROM site_daily_measure_sheets h WHERE h.day=? AND h.state='APPROVED' AND h.site_id IS NULL AND h.project_id=?", today, lake).r;
  assert.deepEqual(byDay.rows[0].sources, [sheet, one("SELECT reference r FROM site_daily_labour WHERE id=?", paper).r]);
  // A correction of the paper changes the figure, and the older paper leaves it.
  db.prepare("UPDATE site_daily_labour SET reversed_at=? WHERE id=?").run(new Date(clock()).toISOString(), paper);
  assert.equal(row().labourSource, "CREW");
  db.prepare("UPDATE site_daily_labour SET reversed_at=NULL WHERE id=?").run(paper);
  // Another day or another gang shows nothing of it.
  const pm = await as("ramesh.p"),
    earlier = await pm(`site/productivity?projectId=${lake}&from=2026-12-15&to=2026-12-15&groupBy=gang`);
  assert.deepEqual(earlier.rows.filter((x) => x.bp !== null).map((x) => [x.foreman, x.doneMilli]), [["Mallesh T", 94800], ["Srisailam V", 1030]]);
  // A gang without a foreman has its own days, not those of the whole firm.
  assert.equal((await pm(`site/productivity?projectId=${lake}&from=2026-12-14&gang=NONE`)).rows.some((x) => x.activityId === shuttering.id), false);
  // The steps of the grouping.
  for (const [by, n] of [["day", 4], ["month", 1], ["subcontractor", 2], ["project", 1]])
    assert.equal((await pm(`site/productivity?projectId=${lake}&from=2026-12-14&groupBy=${by}`)).rows.filter((x) => x.projectId === lake).length >= n, true, by);
  await pm(`site/productivity?projectId=${lake}&groupBy=colour`, "GET", undefined, 422);
  await pm(`site/productivity?projectId=${lake}&from=2026-12-18&to=2026-12-01`, "GET", undefined, 422);
  await pm(`site/productivity?projectId=${lake}&from=2024-01-01`, "GET", undefined, 422);
});

test("labour on a WBS code with two measured works is not divided by the page", () => {
  const site = one("SELECT id FROM proj_sites WHERE project_id=?", lake).id,
    other = s.save("plan_activities", (() => {
      const { id: _i, version: _v, company_id: _c, created_at: _a, updated_at: _b, created_by: _d, updated_by: _e, ...row } = shuttering;
      return { ...row, code: lake + ".03.004-BC-S2", title: "Shuttering, second floor · Block C" };
    })());
  measure([
    { activityId: shuttering.id, location: "Block C, beams", quantityMilli: 60000, unit: "m²", foreman: "Mallesh T" },
    { activityId: other, location: "Block C, second floor", quantityMilli: 24000, unit: "m²", foreman: "Mallesh T" },
  ], site);
  labour([["Carpenter", 7, [[{ wbsCode: shuttering.wbs_code }, 7000]]]], site);
  const rows = dailyRows(scope(), today, today).rows.filter((r) => r.siteId === site);
  assert.deepEqual(rows.map((r) => [r.word, r.spentMilli, r.costs]), [["UNDIVIDED", 0, {}], ["UNDIVIDED", 0, {}]]);
  // The sheet of the whole project keeps its own labour.
  assert.equal(dailyRows(scope(), today, today).rows.find((r) => r.activityId === shuttering.id && !r.siteId).spentMilli, 8000);
});

test("the norm comes from the released rate analysis and its revision of the day", async () => {
  const book = normBook(s, lake),
    concrete = { wbsCode: lake + ".03.004", unit: "cum", day: today },
    { norm, source } = book.norm(concrete);
  // The estimate itself names this one: 0.100 mason and 0.800 beldar for one m³.
  assert.deepEqual([norm.code, source, norm.labourMicro, norm.machineMicro], ["RA-0231", "ESTIMATE", 900000, 40000]);
  assert.deepEqual(norm.machineOther, ["Needle vibrator"]);
  assert.equal(book.norm({ ...concrete, unit: "kg" }).word, "NO_NORM");
  assert.deepEqual(["Sq.m", "m2", "CUM", "MT", "Days"].map(unitKey), ["m²", "m²", "m³", "mt", "day"]);
  const pm = await as("ramesh.p"),
    list = await pm("site/productivity/norms?projectId=" + lake),
    work = list.rows.find((r) => r.unit === "m²");
  assert.deepEqual([work.source, work.norm.basisMilli, work.norm.labourMicro], ["CHOSEN", 12000, 1000000]);
  const path = "site/productivity/norms",
    body = { projectId: lake, wbsCode: work.wbsCode, unit: "m²", code: work.chosen.code, version: work.chosen.version };
  await refused("kiran.j", path, "PUT", body, 403);
  await refused("venkat.s", path, "PUT", body, 403);
  await refused("ramesh.p", path, "PUT", { ...body, code: "RA-0231" }, 422);
  await refused("ramesh.p", path, "PUT", { ...body, code: "RA-9999" }, 422);
  await refused("ramesh.p", path, "PUT", { ...body, unit: "kg" }, 422);
  await refused("ramesh.p", path, "PUT", { ...body, version: 7 }, 409);
  // Without its norm the work says so, and no figure is guessed.
  const empty = await pm(path, "PUT", { ...body, code: null });
  assert.deepEqual([empty.norm, empty.word, empty.chosen], [null, "NO_NORM", null]);
  const bare = (await pm("site/productivity?projectId=" + lake)).rows.find((r) => r.activityId === shuttering.id);
  assert.deepEqual([bare.bp, bare.costPaise, bare.outputMilli > 0], [null, null, true]);
  const k = key(),
    again = { ...body, version: 0 };
  await pm(path, "PUT", again, 200, k);
  await pm(path, "PUT", again, 200, k);
  assert.equal(one("SELECT count(*) n FROM site_productivity_norms WHERE wbs_code=? AND deleted_at IS NULL", work.wbsCode).n, 1);
  // A newer revision counts from the day of its rates on; the work before keeps the older.
  const old = one("SELECT * FROM est_documents WHERE source_code=? AND kind='ANALYSIS'", work.chosen.code),
    { id: _i, version: _v, company_id: _c, created_at: _a, updated_at: _b, created_by: _d, updated_by: _e, ...fields } = old,
    next = s.save("est_documents", { ...fields, doc_no: old.doc_no + "-R2", revision: 2, basis_day: today });
  s.save("est_resources", { project_id: lake, analysis_id: next, label: "Carpenter", unit: "day", quantity_milli: 2000, waste_pct_milli: 0, rate_paise: 90000, amount_paise: 180000, resource_type: "LABOUR" });
  const at = (day) => normBook(s, lake).norm({ wbsCode: work.wbsCode, unit: "m²", day, chosen: old.source_code }).norm;
  assert.deepEqual([at("2026-12-17").revision, at(today).revision, at(today).labourMicro], [1, 2, 2000000]);
  s.save("est_documents", { state: "WITHDRAWN" }, s.find("est_documents", next));
});

test("the hours of a machine on the works of its day", async () => {
  const raju = await as("raju.b"),
    read = async () => (await raju(`site/productivity/machines?projectId=${lake}&from=2026-12-16&to=2026-12-16`)).rows[0],
    log = await read(),
    path = "site/productivity/machines/" + log.id,
    known = log.parts.map((p) => p.id + ":" + p.version),
    part = (a, hoursMilli) => ({ activityId: a.id, hoursMilli });
  assert.deepEqual([log.workingMilli, log.givenMilli, log.parts.map((p) => p.activityId)], [6000, 6000, [bending.id]]);
  await refused("raju.b", path, "PUT", { known, parts: [part(bending, 6001)] }, 422);
  await refused("raju.b", path, "PUT", { known, parts: [part(bending, 1000), part(bending, 1000)] }, 422);
  await refused("raju.b", path, "PUT", { known, parts: [part(bending, 0)] }, 422);
  await refused("raju.b", path, "PUT", { known, parts: [part(activity("NH44-B.03.002-P8"), 1000)] }, 422);
  await refused("raju.b", path, "PUT", { known, parts: [part(activity(lake + ".03.004-TB-S10"), 1000)] }, 422);
  await refused("raju.b", path, "PUT", { known: [], parts: [part(bending, 1000)] }, 409);
  await refused("ramya.d", path, "PUT", { known, parts: [] }, 403);
  await refused("gopal.k", path, "PUT", { known, parts: [] }, 404);
  const k = key(),
    body = { known, parts: [part(bending, 4000), part(shuttering, 2000)] },
    done = await raju(path, "PUT", body, 200, k);
  assert.deepEqual(done, await raju(path, "PUT", body, 200, k));
  const rows = dailyRows(scope(), "2026-12-16", "2026-12-16").rows,
    of = (a) => rows.find((r) => r.activityId === a.id);
  // 1.050 MT allow 6.300 hours. The norm of the shuttering names no machine.
  assert.deepEqual([of(bending).machineMilli, of(bending).machineEarnedMicro], [4000, 6300000]);
  assert.deepEqual([of(shuttering).machineMilli, of(shuttering).machineEarnedMicro], [2000, null]);
  // Two gangs on one work share the machine: it counts once for the work, and for no
  // single gang, neither in its group nor on its own days, nor in its cost.
  const own = one("SELECT id FROM site_daily_measures WHERE activity_id=? AND day='2026-12-16' AND deleted_at IS NULL", bending.id).id,
    { id: _i, version: _v, company_id: _c, created_at: _a, updated_at: _b, created_by: _d, updated_by: _e, ...fields } = s.find("site_daily_measures", own),
    second = s.save("site_daily_measures", { ...fields, foreman_name: "Another gang", quantity_milli: 150, crew: 1 }),
    pm = await as("ramesh.p"),
    ask = (more) => pm(`site/productivity?projectId=${lake}&from=2026-12-16&to=2026-12-16&activityId=${bending.id}${more}`),
    work = await ask("");
  assert.deepEqual([work.rows[0].machineMilli, work.rows[0].doneMilli, work.rows[0].machineOutputMilli], [4000, 1200, 300]);
  const gangs = await ask("&groupBy=gang");
  assert.deepEqual(gangs.rows.map((r) => r.machineMilli), [0, 0]);
  for (const g of gangs.rows) {
    const days = await ask("&groupBy=day&gang=" + encodeURIComponent(g.foreman));
    assert.deepEqual([days.rows[0].machineMilli, days.total.machineMilli], [0, 0]);
    assert.equal(days.rows[0].costPaise, g.costPaise);
  }
  assert.notEqual(work.total.costPaise, gangs.rows.reduce((n, r) => n + r.costPaise, 0));
  db.prepare("UPDATE site_daily_measures SET deleted_at=? WHERE id=?").run(new Date(clock()).toISOString(), second);
  // Hours go away with an empty list.
  const none = await raju(path, "PUT", { known: done.parts.map((p) => p.id + ":" + p.version), parts: [] });
  assert.equal(none.givenMilli, 0);
  assert.equal(one("SELECT count(*) n FROM site_productivity_machines WHERE entry_id=? AND deleted_at IS NULL", log.id).n, 0);
});

test("below the limit for three days: My day of the Construction Manager and the Project Manager", async () => {
  // The work of 18 Dec reached its norm, so the reminder is over.
  assert.deepEqual(lowWorks(scope()), []);
  const sheets = db.prepare("SELECT DISTINCT sheet_id id FROM site_daily_measures WHERE activity_id=? AND day=?").all(shuttering.id, today);
  for (const { id } of sheets) db.prepare("UPDATE site_daily_measure_sheets SET state='DRAFT' WHERE id=?").run(id);
  const section = async (who) =>
    (await (await as(who))("ui/my-day?projectId=" + lake)).sections?.find((x) => x.code === "siteProductivity" || x.title === "Productivity below the norm");
  for (const who of ["ramya.d", "ramesh.p"]) {
    const found = await section(who);
    assert.equal(found?.rows.length, 1, who);
    assert.match(found.rows[0].detail, /77\.5 %/);
  }
  assert.equal(await section("kiran.j"), undefined);
  // Two days are not three, and a limit below the output reminds nobody.
  assert.equal(lowWorks({ ...scope(), day: "2026-12-15" }).length, 0);
  assert.equal(lowWorks({ ...scope(), day: "2026-12-30" }).length, 0, "older than a week");
  const pm = await as("ramesh.p");
  await pm("site/settings", "PUT", { projectId: lake, key: "site.prod.alert_pct", value: 75, reason: "A trial of one day" });
  assert.equal(await section("ramya.d"), undefined);
  await pm("site/settings", "PUT", { projectId: lake, key: "site.prod.alert_pct", value: 80, reason: "The trial is over" });
  for (const { id } of sheets) db.prepare("UPDATE site_daily_measure_sheets SET state='APPROVED' WHERE id=?").run(id);
});

test("concrete by place: every cubic metre stands once", async () => {
  const pm = await as("ramesh.p"),
    path = `site/productivity/concrete?projectId=${lake}`,
    before = await pm(path),
    raft = before.rows.find((r) => r.number === "CRQ-0002");
  assert.deepEqual([raft.demandMilli, raft.receivedMilli, raft.onWayMilli, raft.toComeMilli], [186000, 0, 14000, 172000]);
  // A request without an approval is no demand.
  assert.equal(before.total.demandMilli, 186000);
  assert.ok(before.total.notApprovedMilli > 0);
  const loads = db.prepare("SELECT id FROM rmc_tickets WHERE pour_id=? ORDER BY number").all(raft.id),
    set = (id, fields) => db.prepare(`UPDATE rmc_tickets SET ${Object.keys(fields).map((k) => k + "=?")} WHERE id=?`).run(...Object.values(fields), id),
    was = loads.map(({ id }) => one("SELECT state,accepted_milli,rejected_milli,returned_milli FROM rmc_tickets WHERE id=?", id));
  // 7 m³: 6 accepted, 1 refused, of which 0.8 went back. Another load is refused whole.
  set(loads[0].id, { state: "RECEIVED", accepted_milli: 6000, rejected_milli: 1000, returned_milli: 800 });
  set(loads[1].id, { state: "REJECTED", accepted_milli: 0, rejected_milli: 7000, returned_milli: 7000 });
  const row = () => concreteSupply(s, lake, { from: "2026-12-14", to: "2026-12-27" }).find((r) => r.id === raft.id),
    now = row();
  assert.deepEqual([now.receivedMilli, now.backMilli], [6000, 8000]);
  assert.equal(now.receivedMilli + now.onWayMilli + now.toComeMilli, 186000, "the part that went back is still to come, once");
  db.prepare("UPDATE rmc_pours SET production_state='CLOSED' WHERE id=?").run(raft.id);
  assert.deepEqual([row().toComeMilli, row().notTakenMilli], [0, 180000 - now.onWayMilli]);
  db.prepare("UPDATE rmc_pours SET production_state='IN_PROGRESS' WHERE id=?").run(raft.id);
  loads.forEach(({ id }, i) => set(id, was[i]));
  // The place and the days narrow the rows, and nothing of the choice before stays.
  const one_ = await pm(path + "&place=" + encodeURIComponent("Raft · Block A"));
  assert.deepEqual([one_.rows.map((r) => r.number), one_.total.notApprovedMilli, one_.places.length], [["CRQ-0002"], 0, before.places.length]);
  const other = await pm(path + "&from=2026-12-19&to=2026-12-20");
  assert.equal(other.rows.some((r) => r.number === "CRQ-0002"), false);
  assert.equal(other.total.demandMilli, 0);
  await pm("site/productivity/concrete?projectId=NH44-B", "GET", undefined, 403);
});

test("rights, money, files and the option", async () => {
  const pm = await as("ramesh.p"),
    se = await as("kiran.j");
  // The Site Engineer sees the output and no money.
  const seen = await se("site/productivity?projectId=" + lake);
  assert.equal(seen.money, false);
  assert.ok(seen.rows.every((r) => r.costPaise === null));
  assert.equal(seen.rows[0].activityId, (await pm("site/productivity?projectId=" + lake)).rows[0].activityId);
  for (const path of ["", "/lowest", "/norms", "/machines", "/concrete", "/reports/output?format=pdf"]) {
    await refused("sridhar.v", "site/productivity" + path, "GET", undefined, 403);
    await refused("gopal.k", `site/productivity${path}${path.includes("?") ? "&" : "?"}projectId=${lake}`, "GET", undefined, 403);
  }
  for (const part of ["output", "norms", "machines", "concrete"]) {
    const q = `site/productivity/reports/${part}?projectId=${lake}&from=2026-12-14&to=2026-12-18`;
    assert.equal((await pm(q + "&format=xlsx")).subarray(0, 2).toString(), "PK");
    assert.equal((await pm(q + "&format=pdf")).subarray(0, 4).toString(), "%PDF");
  }
  await pm("site/productivity/reports/other?format=pdf", "GET", undefined, 404);
  await pm("site/productivity/reports/output?format=doc", "GET", undefined, 422);
  // Switched off: the page, the tile, the reminder and the menu row are gone.
  const menu = async () => JSON.stringify(await pm("ui/navigation?projectId=" + lake)).includes("/site/productivity");
  assert.equal(await menu(), true);
  await pm("site/settings", "PUT", { projectId: lake, key: "site.opt.productivity", value: false, reason: "A trial of one day" });
  assert.equal(await menu(), false);
  for (const path of ["", "/lowest", "/norms", "/machines", "/concrete"])
    await pm(`site/productivity${path}?projectId=${lake}`, "GET", undefined, 404);
  await pm("site/settings", "PUT", { projectId: lake, key: "site.opt.productivity", value: true, reason: "The trial is over" });
});
