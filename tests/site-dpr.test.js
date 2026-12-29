// The daily progress report (ERP-097): filled from the records of a day, no figure
// typed over its record, the approval, the paper, the text to share and the rights.
import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteReports } from "../seeds/demo/siteDay.js";
import { seedSiteDprRows } from "../seeds/demo/siteDpr.js";
import { siteDesk } from "../seeds/demo/site.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { saveLabour, sendLabour } from "../src/server/modules/site/labour.js";
import { saveSheet, sendSheet } from "../src/server/modules/site/measures.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { sitePageBuilt } from "../src/shared/sitePages.js";
import { labourSums, workSums } from "../src/shared/siteDpr.js";
const deps = withSite(withEngg({ ...base, clock })),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  flow = (who, type, id) => workflow(deps).protocol(actor(who), { docType: type, docId: id }),
  act = (who, type, id, body = { action: "approve" }) =>
    workflow(deps).transition(actor(who), flow(who, type, id).taskId, "act", body, key());
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const said = [],
  real = globalThis.fetch;
globalThis.fetch = async (...a) => {
  const res = await real(...a),
    json = await res.clone().json().catch(() => null);
  if (json?.error) said.push(json.error);
  return res;
};
test.after(() => (globalThis.fetch = real));
// A refused call writes nothing. Its answer is what it says.
async function refused(who, path, method, body, status) {
  const call = await as(who),
    before = one("SELECT count(*) n FROM core_audit").n;
  await call(path, method, body, status);
  assert.equal(one("SELECT count(*) n FROM core_audit").n, before, "a refused call wrote something");
  return said.at(-1);
}
const demo = (reference) => one("SELECT * FROM site_dprs WHERE reference=?", reference),
  events = (name, id) =>
    all("SELECT payload FROM wf_outbox WHERE event=? ORDER BY rowid", name)
      .map((r) => JSON.parse(r.payload))
      .filter((p) => p.docId === id);
test.before(() => {
  now("2026-12-18T06:30:00Z");
  assert.equal(seedSiteReports(db, base.config), true);
  assert.equal(seedSiteReports(db, base.config), false);
  assert.throws(() => seedSiteDprRows(db, { ...base.config, demo: false }), /disabled/);
});

test("the demo of 17 Dec: every figure is the one of its record, and one report waits", async () => {
  const cm = await as("ramya.d"),
    d = await cm("site/dprs/" + demo("DPR-0006").id);
  assert.deepEqual(
    d.work.map((r) => [r.location, r.doneMilli, r.plannedMilli, r.unit, r.word, r.source.ref]).sort(),
    [
      ["Tower B, columns level 12", 96000, 120000, "m²", "Behind", "DMS-0061"],
      ["Tower B, slab 14", 2500, 2540, "MT", "Behind", "DMS-0061"],
    ],
  );
  assert.deepEqual(
    d.labourSums.map((x) => [x.firm ?? x.category, x.people, x.promised, x.word, x.short]),
    [
      ["STAFF", 9, null, null, null],
      ["OWN_GANG", 14, null, null, null],
      ["Bhavani Constructions", 58, 80, "Short", { missing: 22, bp: 2750 }],
    ],
  );
  assert.deepEqual(d.hindrances.map((h) => [h.source.ref, h.open, h.days]), [["HND-0008", true, 8]]);
  assert.deepEqual([d.state, d.weather, d.temperatureC, d.contractDay, d.maker], ["APPROVED", "CLEAR", 29, 657, "Kiran J"]);
  // What is left of the columns is a plan for the next day and no work done.
  assert.deepEqual(d.next.find((n) => n.source.ref === "WI-0102").plannedMilli, 24000);
  assert.deepEqual(d.supervisors.map((n) => [n.source.ref, n.by, n.section]), [["DPR-0005", "Raju B", "WORK"]]);
  // Four photos stand on the sheet and on the work items. Each is there once.
  assert.equal(d.photos.length, 4);
  assert.ok(d.photos.every((p) => p.takenAt && p.lat && p.lng && p.source.ref === "DMS-0061"));
  assert.deepEqual([d.pending, d.moved], [[], { changed: [], later: [] }]);
  // NH-44 waits with its Construction Manager, and its measurement with the PM.
  const b = await (await as("srikanth.m"))("site/dprs/" + demo("DPR-0007").id);
  assert.equal(b.state, "SUBMITTED");
  assert.deepEqual(flow("srikanth.m", "SITE_DPR", b.id).waitingWith.names, ["Srikanth M"]);
  assert.deepEqual(b.pending.map((p) => [p.ref, p.state, p.counted, p.with]), [["DMS-0062", "SUBMITTED", true, ["Venkat S"]]]);
  assert.deepEqual(b.equipment.map((m) => [m.source.ref, m.workingMilli, m.idleMilli, m.breakdownMilli]), [["LOG-0012", 6000, 1000, 1000]]);
  // A request that failed and the one after it are two lines; the NCR is a third.
  assert.deepEqual(
    b.quality.map((q) => [q.source.ref, q.result, q.ncr]),
    [["RFI-0214", "APPROVED", false], ["RFI-0215", "REJECTED", false], ["RFI-0216", "APPROVED", false], ["NCR-0022", null, true]],
  );
});

test("two works in one unit are never added up, and a repeated row counts for its own work", () => {
  const row = (workOrderItemId, doneMilli, plannedMilli = null) => ({ workOrderItemId, unit: "m", work: workOrderItemId, doneMilli, plannedMilli });
  assert.deepEqual(
    workSums([row("boring", 36000), row("rock", 12000), row("boring", 4000, 5000)]).map((x) => [x.work, x.doneMilli, x.plannedMilli, x.shareBp]),
    [["boring", 40000, 5000, 8000], ["rock", 12000, null, null]],
  );
  assert.deepEqual(labourSums([]), []);
});

let id;
const bars = (d) => d.labour.find((l) => l.trade === "Bar bender");
test("a day fills itself: complete parts, what is missing and with whom it is", async () => {
  const kiran = await as("kiran.j");
  // Nothing of 18 Dec is entered but the plan, the hindrance and a request of Quality.
  const first = await kiran("site/dprs/prefill?siteId=&date=2026-12-18", "POST", { projectId: "LVR-A" }, 201);
  id = first.id;
  assert.deepEqual([first.reference, first.state, first.scope, first.work, first.labour], ["DPR-0008", "DRAFT", "SITE", [], []]);
  assert.deepEqual(first.pending.map((p) => [p.section, p.state, p.label]), [["WORK", "MISSING", "Daily measurement"], ["LABOUR", "MISSING", "Daily labour"]]);
  assert.deepEqual(first.quality.map((q) => [q.source.ref, q.requested, q.result]), [["RFI-0144", true, null]]);
  // Filling again makes no second report.
  assert.equal((await kiran("site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-18" }, 201)).id, id);
  // The labour: a draft is told and not counted, a sent one counts.
  const maker = actor("kiran.j"),
    lines = [{ category: "OWN_GANG", trade: "Bar bender", headcount: 5, split: [{ wbsCode: "LVR-A.04.002", manDaysMilli: 5000 }] }],
    paper = saveLabour(deps, { actor: maker, body: { projectId: "LVR-A", day: "2026-12-18", lines } }, key());
  let d = await kiran("site/dprs/" + id);
  assert.deepEqual(d.labour, []);
  assert.deepEqual(d.pending.filter((p) => p.section === "LABOUR").map((p) => [p.ref, p.state, p.counted, p.with]), [[paper.reference, "DRAFT", false, ["Kiran J"]]]);
  sendLabour(deps, { actor: maker, params: { id: paper.id } }, key());
  d = await kiran("site/dprs/" + id);
  // One of our staff punched in today; the paper has the line by itself.
  assert.deepEqual(d.labour.map((l) => [l.trade, l.headcount, l.source.ref]), [["Staff", 1, paper.reference], ["Bar bender", 5, paper.reference]]);
  assert.deepEqual(d.pending.filter((p) => p.section === "LABOUR").map((p) => [p.state, p.counted, p.with]), [["SUBMITTED", true, ["Ramya D"]]]);
  // The measurement of the supervisor.
  const raju = actor("raju.b"),
    desk = siteDesk(db, base.config);
  const item = one("SELECT id FROM site_work_items WHERE reference='WI-0102'").id;
  desk.at("2026-12-18 11:30");
  const shot = desk.photo("raju.b", "LVR-A", "dpr-test", "2026-12-18 11:20"),
    sheet = saveSheet(
      deps,
      {
        actor: raju,
        body: {
          projectId: "LVR-A",
          day: "2026-12-18",
          rows: [{ workItemId: item, activityId: desk.activity("LVR-A.03.004-TB-S12"), location: "Tower B, columns level 12", quantityMilli: 20000, unit: "m²", photoIds: [shot] }],
        },
      },
      key(),
    );
  sendSheet(deps, { actor: raju, params: { id: sheet.id } }, key());
  d = await kiran("site/dprs/" + id);
  assert.deepEqual(d.work.map((r) => [r.doneMilli, r.unit]), [[20000, "m²"]]);
  assert.deepEqual(d.photos.map((p) => p.id), [shot]);
  // A photo of the hindrance counts on the day on which it was taken.
  const stop = one("SELECT id FROM site_hindrances WHERE reference='HND-0008'").id;
  for (const [name, time] of [["today", "2026-12-18 11:25"], ["before", "2026-12-17 15:00"]]) {
    const file_id = desk.photo("kiran.j", "LVR-A", "dpr-hindrance-" + name, time);
    s.save("core_record_files", { entity_type: "site_hindrances", entity_id: stop, file_id, kind: "PROGRESS", caption: "", request_key: name, fingerprint: name });
  }
  // So does one that stands on a work item only.
  const extra = desk.photo("raju.b", "LVR-A", "dpr-item", "2026-12-18 11:28");
  s.save("site_work_item_events", { project_id: "LVR-A", item_id: item, sequence: 90, action: "comment", to_state: "ASSIGNED", actor_id: raju.userId, holder_id: raju.userId, photo_ids_json: JSON.stringify([extra]), at: "2026-12-18T05:58:00.000Z" });
  d = await kiran("site/dprs/" + id);
  assert.deepEqual(d.photos.map((p) => [p.source.ref, p.source.path, p.takenAt.slice(0, 16)]), [
    ["DMS-0063", "/site/measure", "2026-12-18T05:50"],
    ["WI-0102", "/site/desk", "2026-12-18T05:58"],
    // Its page comes with ERP-096.
    ["HND-0008", sitePageBuilt("/site/hindrances") ? "/site/hindrances" : null, "2026-12-18T05:55"],
  ]);
  // Material of the work front: taken over or not, and what came in.
  const store1 = one("SELECT id FROM inv_stores WHERE project_id='LVR-A' LIMIT 1").id,
    cement = one("SELECT id,name FROM mdm_items WHERE company_id='CLS' ORDER BY id LIMIT 1"),
    old = one("SELECT id FROM proj_stores WHERE project_id='LVR-A' LIMIT 1").id,
    slip = (reference, kind, more) => {
      const slipId = s.save("inv_issue_slips", { project_id: "LVR-A", reference, store_id: store1, kind, day: "2026-12-18", state: "POSTED", receiver_name: "Yellaiah K", wbs_code: "LVR-A.03.004", ...more });
      s.save("inv_issues", { project_id: "LVR-A", store_id: old, item_id: cement.id, day: "2026-12-18", quantity_milli: 12000, unit: "nos", slip_id: slipId });
      return slipId;
    };
  slip("ISS-T1", "WBS", { acknowledged_at: "2026-12-18T05:00:00.000Z", acknowledged_name: "Yellaiah K" });
  slip("ISS-T2", "WBS", {});
  // Diesel for a machine is not of the work front.
  slip("ISS-T3", "MACHINE", { acknowledged_at: "2026-12-18T05:00:00.000Z", acknowledged_name: "Harish M" });
  const grn = s.save("inv_grns", { project_id: "LVR-A", reference: "GRN-T1", store_id: store1, received_on: "2026-12-18", state: "POSTED", supplier_name: "Sample Traders" });
  s.save("inv_grn_lines", { project_id: "LVR-A", grn_id: grn, item_id: cement.id, unit: "nos", delivered_milli: 50000, accepted_milli: 48000, rejected_milli: 2000 });
  // The machine log of the other project stays there.
  d = await kiran("site/dprs/" + id);
  assert.deepEqual(d.materials.map((m) => [m.direction, m.source.ref, m.quantityMilli, m.party]), [["RECEIVED", "GRN-T1", 48000, "Sample Traders"], ["ISSUED", "ISS-T1", 12000, "Yellaiah K"]]);
  assert.deepEqual(d.pending.filter((p) => p.section === "MATERIAL").map((p) => [p.ref, p.state, p.with]), [["ISS-T2", "NOT_RECEIVED", ["Yellaiah K"]]]);
  assert.deepEqual(d.equipment, []);
  const crane = one("SELECT id FROM plant_machines WHERE project_id='LVR-A' LIMIT 1").id,
    log = s.save("plant_entries", { project_id: "LVR-A", kind: "logs", number: "LOG-T1", day: "2026-12-18", note: "Slab casting", machine_id: crane, shift: "Day", opening_milli: 1000, closing_milli: 6500, available_milli: 8000 });
  db.prepare("INSERT INTO plant_shift_details(id,company_id,created_at,created_by,updated_at,updated_by,operator,working_milli,idle_milli,idle_reason,breakdown_milli,diesel_milli,idle_diesel_milli) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run(log, "CLS", "2026-12-18", "seed", "2026-12-18", "seed", "Harish M", 5500, 500, "Awaiting crew", 0, 0, 0);
  assert.deepEqual((await kiran("site/dprs/" + id)).equipment.map((m) => [m.source.ref, m.workingMilli, m.idleMilli, m.idleReason]), [["LOG-T1", 5500, 500, "Awaiting crew"]]);
});

test("the maker writes words only: a figure that differs from its record is refused", async () => {
  const kiran = await as("kiran.j"),
    d = await kiran("site/dprs/" + id),
    row = d.work[0],
    put = (more, status) => refused("kiran.j", "site/dprs/" + id, "PUT", { version: d.version, ...more }, status);
  assert.equal((await put({ work: [{ sourceId: row.sourceId, doneMilli: 21000 }] }, 422)).message, `The figure stands in ${row.source.ref}. Change it there.`);
  await put({ work: [{ sourceId: "none", doneMilli: 1 }] }, 422);
  await put({ labour: [{ sourceId: d.labour[0].sourceId, headcount: 6 }] }, 422);
  await put({ materials: [{ sourceId: d.materials[0].sourceId, quantityMilli: 1 }] }, 422);
  await put({ equipment: [{ sourceId: d.equipment[0].sourceId, workingMilli: null }] }, 422);
  await put({ remarks: { WORK: "x".repeat(1001) } }, 422);
  await put({ remarks: { OTHER: "words" } }, 422);
  await put({ weather: "SNOW" }, 422);
  await put({ temperatureC: 29.5 }, 422);
  // The same figures beside the words are fine.
  const saved = await kiran("site/dprs/" + id, "PUT", {
    version: d.version,
    work: [{ sourceId: row.sourceId, doneMilli: 20000 }],
    weather: "LIGHT_RAIN",
    temperatureC: 26,
    remarks: { WORK: "Rain from 3 to 4 pm.", GENERAL: "Visit of the client." },
  });
  assert.deepEqual([saved.weather, saved.temperatureC, saved.remarks], ["LIGHT_RAIN", 26, { WORK: "Rain from 3 to 4 pm.", GENERAL: "Visit of the client." }]);
  // An empty remark goes.
  const less = await kiran("site/dprs/" + id, "PUT", { version: saved.version, remarks: { GENERAL: "" } });
  assert.deepEqual(less.remarks, { WORK: "Rain from 3 to 4 pm." });
  // The phone held an older version: both are there to pick from.
  const both = await refused("kiran.j", "site/dprs/" + id, "PUT", { version: d.version, remarks: { WORK: "Older words" } }, 409);
  assert.equal(both.details.conflict.current.remarks.WORK, "Rain from 3 to 4 pm.");
  assert.equal(both.details.conflict.sent.remarks.WORK, "Older words");
  // The same for a new report of the phone over the one that is there.
  assert.ok((await refused("kiran.j", "site/dprs", "POST", { projectId: "LVR-A", day: "2026-12-18", remarks: { WORK: "From the phone" } }, 409)).details.conflict);
});

test("sent, returned and approved: the rows keep their ids and the progress module hears of them", async () => {
  const kiran = await as("kiran.j"),
    cm = await as("ramya.d"),
    open = await kiran("site/dprs/" + id);
  // A figure that moved between the look and the press.
  await refused("kiran.j", "site/dprs/" + id + "/send", "POST", { digest: "0".repeat(20) }, 409);
  const sent = await kiran("site/dprs/" + id + "/send", "POST", { digest: open.digest });
  assert.equal(sent.state, "SUBMITTED");
  const [out] = events("site.dpr.submitted", id);
  assert.deepEqual(out.items.map((x) => [x.quantityMilli, x.unit, x.measureId]), [[20000, "m²", open.work[0].sourceId]]);
  assert.deepEqual(out.rowIds, sent.work.map((r) => r.id));
  assert.deepEqual(flow("ramya.d", "SITE_DPR", id).waitingWith.names, ["Ramya D"]);
  await refused("kiran.j", "site/dprs/" + id, "PUT", { version: sent.version, remarks: {} }, 409);
  // The labour of the day comes back and is changed. The report no longer agrees.
  const paper = open.labour[0].source.id;
  act("ramya.d", "SITE_DAILY_LABOUR", paper, { action: "return", comment: "Count again" });
  const seen = await cm("site/dprs/" + id);
  assert.deepEqual(seen.moved.changed.map((x) => x.ref), [open.labour[0].source.ref]);
  // The history of the report stays as it was sent.
  assert.equal(bars(seen).headcount, 5);
  assert.throws(() => act("ramya.d", "SITE_DPR", id), (e) => e.status === 409 && /Send it back/.test(e.message));
  act("ramya.d", "SITE_DPR", id, { action: "return", comment: "The labour changed" });
  assert.equal(events("site.dpr.returned", id).length, 1);
  const labour = one("SELECT version FROM site_daily_labour WHERE id=?", paper);
  saveLabour(
    deps,
    {
      actor: actor("kiran.j"),
      params: { id: paper },
      body: { version: labour.version, lines: [{ category: "OWN_GANG", trade: "Bar bender", headcount: 7, split: [{ wbsCode: "LVR-A.04.002", manDaysMilli: 7000 }] }], send: true },
    },
    key(),
  );
  const back = await kiran("site/dprs/" + id);
  assert.deepEqual([back.state, back.sentBack, bars(back).headcount], ["DRAFT", "The labour changed", 7]);
  const again = await kiran("site/dprs/" + id, "PUT", { version: back.version, send: true, digest: back.digest });
  assert.deepEqual(again.work.map((r) => r.id), sent.work.map((r) => r.id));
  // A record that comes later is told and stops nobody.
  s.save("plant_entries", { project_id: "LVR-A", kind: "logs", number: "LOG-T2", day: "2026-12-18", note: "Late log", machine_id: one("SELECT id FROM plant_machines WHERE project_id='LVR-A' LIMIT 1").id, shift: "Night", opening_milli: 0, closing_milli: 2000, available_milli: 8000 });
  // Work and labour that still wait are named, and the report waits for them.
  const sheet = again.work[0].source;
  assert.throws(() => act("ramya.d", "SITE_DPR", id), (e) => e.status === 409 && e.message === `Not approved yet: ${sheet.ref}, ${again.labour[0].source.ref}. The report is approved after them.`);
  act("ramya.d", "SITE_DAILY_LABOUR", paper);
  act("kiran.j", "SITE_DAILY_MEASURES", sheet.id);
  act("ramesh.p", "SITE_DAILY_MEASURES", sheet.id);
  act("ramya.d", "SITE_DPR", id);
  const done = await cm("site/dprs/" + id);
  assert.deepEqual([done.state, done.moved.changed, done.moved.later.map((x) => x.ref)], ["APPROVED", [], ["LOG-T2"]]);
  assert.deepEqual(events("site.dpr.approved", id).map((e) => e.rowIds), [done.work.map((r) => r.id)]);
  assert.equal(one("SELECT count(*) n FROM site_dpr_work WHERE dpr_id=? AND deleted_at IS NULL", id).n, 1);
  // Before and after in the lists.
  const list = await cm("site/dprs?projectId=LVR-A");
  assert.deepEqual([list.counts.check, list.rows[0].reference, list.rows[0].state], [0, "DPR-0008", "APPROVED"]);
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-18" }, 409);
});

test("the part of a supervisor holds the own entries and goes to the Site Engineer", async () => {
  const raju = await as("raju.b"),
    d = await raju("site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-18" }, 201);
  assert.deepEqual([d.scope, d.work.length, d.labour, d.materials, d.next], ["SUPERVISOR", 1, [], [], []]);
  await refused("raju.b", "site/dprs/" + d.id, "PUT", { version: d.version, remarks: { MACHINES: "no" } }, 422);
  await raju("site/dprs/" + d.id, "PUT", { version: d.version, remarks: { WORK: "Shuttering waits for props." }, send: true });
  assert.ok(flow("kiran.j", "SITE_DPR", d.id).waitingWith.names.includes("Kiran J"));
  assert.deepEqual(events("site.dpr.submitted", d.id)[0].items, []);
  act("kiran.j", "SITE_DPR", d.id);
  assert.equal(demo(d.reference).state, "APPROVED");
});

test("another project, a role without the right, a foreign id and a day out of the limit", async () => {
  await refused("ramya.d", "site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-18" }, 403);
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "NH44-B", date: "2026-12-18" }, 403);
  await refused("kiran.j", "site/dprs/" + demo("DPR-0007").id, "GET", undefined, 404);
  await refused("kiran.j", "site/dprs/" + demo("DPR-0007").id + "/print-a4", "GET", undefined, 404);
  await refused("kiran.j", "site/dprs?projectId=NH44-B", "GET", undefined, 403);
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-19" }, 422);
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-10" }, 422);
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "LVR-A" }, 422);
  // The storekeeper has no Site work home.
  const keeper = one("SELECT u.login FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE a.role_code='SK' AND a.project_id='LVR-A' AND a.deleted_at IS NULL AND u.deleted_at IS NULL LIMIT 1").login;
  await refused(keeper, "site/dprs", "GET", undefined, 403);
  await refused(keeper, "site/dprs/" + id, "GET", undefined, 403);
  await refused(keeper, "site/dprs/compliance", "GET", undefined, 403);
  // A site has its own report or the project has one, never both: the work would
  // count twice in the progress.
  const site = one("SELECT id FROM proj_sites WHERE project_id='LVR-A' LIMIT 1").id;
  await refused("kiran.j", "site/dprs/prefill", "POST", { projectId: "LVR-A", date: "2026-12-18", siteId: site }, 409);
});

test("a person without the right to Quality reads the report without it", async () => {
  const { getDpr } = await import("../src/server/modules/site/dprPages.js"),
    read = (code) => getDpr(deps, { actor: { ...actor("srikanth.m"), roles: [{ code, projectId: "NH44-B" }] }, params: { id: demo("DPR-0007").id } });
  // The Planning Engineer reads the report and has no right to Quality.
  const plan = read("PLAN");
  assert.deepEqual([plan.qualityOpen, plan.quality, plan.work.length], [false, [], 3]);
  // The supervisor sees the inspections and not the NCR.
  assert.deepEqual(read("SUPERVISOR").quality.map((q) => q.source.ref), ["RFI-0214", "RFI-0215", "RFI-0216"]);
});

test("the option off: the report takes nothing and keeps the words", async () => {
  const pm = await as("ramesh.p");
  await pm("site/settings", "PUT", { projectId: "LVR-A", key: "site.opt.dpr_from_entries", value: false, reason: "Test of the option" });
  const before = await as("kiran.j");
  now("2026-12-19T06:30:00Z");
  // The session ran out overnight: an entry of the phone is told so and keeps waiting.
  await before("site/dprs", "POST", { projectId: "LVR-A", day: "2026-12-19" }, 401);
  people.clear();
  const kiran = await as("kiran.j"),
    d = await kiran("site/dprs", "POST", { projectId: "LVR-A", day: "2026-12-19", remarks: { GENERAL: "No work today." } }, 201);
  assert.deepEqual([d.fillsItself, d.work, d.hindrances, d.remarks], [false, [], [], { GENERAL: "No work today." }]);
  await (await as("ramesh.p"))("site/settings", "PUT", { projectId: "LVR-A", key: "site.opt.dpr_from_entries", value: true, reason: "Test of the option" });
  assert.equal((await kiran("site/dprs/" + d.id)).hindrances.length, 1);
});

test("an empty day needs words, and a report of the phone that is sent twice is there once", async () => {
  const gopal = await as("gopal.k"),
    body = { projectId: "NH44-B", day: "2026-12-19", weather: "HEAVY_RAIN", remarks: { GENERAL: "No work, the river rose." }, send: true, offline: { madeAt: "2026-12-19T06:00:00.000Z" } },
    empty = await gopal("site/dprs/prefill", "POST", { projectId: "NH44-B", date: "2026-12-18" }, 201);
  await refused("gopal.k", "site/dprs/" + empty.id + "/send", "POST", {}, 422);
  const made = await gopal("site/dprs", "POST", body, 201, "phone-entry-1"),
    replay = await gopal("site/dprs", "POST", body, 201, "phone-entry-1");
  assert.equal(made.id, replay.id);
  assert.deepEqual([made.state, made.offline], ["SUBMITTED", true]);
  assert.equal(all("SELECT id FROM site_dprs WHERE project_id='NH44-B' AND day='2026-12-19' AND deleted_at IS NULL").length, 1);
});

test("the paper has every section, the photos with time and place, and the sign-off", async () => {
  const cm = await as("srikanth.m"),
    path = "site/dprs/" + demo("DPR-0007").id + "/print-a4",
    paper = await cm(path + "?view=pages"),
    words = paper.pages.flatMap((p) => p.ops.filter((o) => o.t === "text").map((o) => o.s)).join(" ");
  assert.equal(paper.faults, 0);
  for (const w of [
    "DAILY PROGRESS REPORT", "NH-44 Bridge Package", "17 Dec 2026", "Clear, 29 °C", "Day 551 of 930, 379 days left",
    "Work done against planned", "36.000 m", "3.100 MT", "NH44-STR-PC-08", "DMS-0062: waits for approval (Venkat S)",
    "Labour", "Krishna Piling", "Short 8.33 %", "Material", "Machines", "Piling rig", "LOG-0012", "Hindrances", "No hindrance.",
    "Quality", "RFI-0215", "Rejected", "Next day", "Photos", "15.83000, 78.05000", "Drawing references",
    "Generated by", "Gopal K", "Approved by", "Construction Manager", "Waiting for approval", "Authorised by", "Venkat S",
    "CLS/SIT/F-01",
  ])
    assert.ok(words.includes(w), w);
  // Not approved, so it says so. The approved one does not.
  const mark = (x) => x.pages[0].marks.map((m) => m.s).join();
  assert.ok(mark(paper).includes("NOT APPROVED"));
  const approved = await (await as("ramya.d"))("site/dprs/" + demo("DPR-0006").id + "/print-a4?view=pages"),
    text = approved.pages.flatMap((p) => p.ops.filter((o) => o.t === "text").map((o) => o.s)).join(" ");
  assert.ok(!mark(approved) && text.includes("Ramya D") && text.includes("18 Dec 2026, 9:30"));
  assert.ok((await PDFDocument.load(await cm(path))).getPageCount() >= 2);
});

test("the text to share, the days that are not in, and the month", async () => {
  const cm = await as("ramya.d"),
    { title, text } = await cm("site/dprs/" + demo("DPR-0006").id + "/share-text");
  assert.equal(title, "DPR-0006 · 17 Dec 2026");
  for (const w of ["Lakeview Residency", "2.500 / 2.540 MT", "96.000 / 120.000 m²", "Our staff: 9", "Bhavani Constructions: 58 / 80 (Short 27.50 %)", "HND-0008"])
    assert.ok(text.includes(w), w);
  assert.ok((await (await as("srikanth.m"))("site/dprs/" + demo("DPR-0007").id + "/share-text")).text.includes("Not approved yet"));
  now("2026-12-22T06:30:00Z");
  people.clear();
  // 19 Dec is a draft, 21 Dec has none. 20 Dec was a Sunday.
  const list = await (await as("kiran.j"))("site/dprs?projectId=LVR-A"),
    due = list.due.map((x) => [x.day, x.late, x.reference]);
  assert.deepEqual(due, [["2026-12-19", true, "DPR-0010"], ["2026-12-21", true, null], ["2026-12-22", false, null]]);
  const day = await (await as("kiran.j"))("ui/my-day?projectId=LVR-A"),
    mine = day.sections.find((x) => x.code === "site-dpr");
  assert.deepEqual(mine.rows.map((r) => r.link), ["/site/dprs?project=LVR-A&id=" + demo("DPR-0010").id, "/site/dprs?project=LVR-A&q=2026-12-21"]);
  const month = await (await as("ramya.d"))("site/dprs/compliance?projectId=LVR-A&month=2026-12"),
    [p] = month.projects;
  assert.deepEqual(p.days.map((x) => [x.day, x.word]), [
    ["2026-12-15", "On time"], ["2026-12-16", "On time"], ["2026-12-17", "On time"], ["2026-12-18", "On time"], ["2026-12-19", "Not in"], ["2026-12-21", "Not in"],
  ]);
  assert.deepEqual([p.onTime, p.late, p.missing], [4, 0, 2]);
});
