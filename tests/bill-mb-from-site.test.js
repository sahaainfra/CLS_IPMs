// ERP-133: the client's measurement book from the measurements of the site. The demo
// stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedClientBook, seedElectricalDays } from "../seeds/demo/clientBook.js";
import { siteDesk } from "../seeds/demo/site.js";
import { saveBill } from "../src/server/modules/bill/bills.js";
import { getEligibility, getEntry, listEntries } from "../src/server/modules/bill/bookPages.js";
import { listChecks, recordCheck } from "../src/server/modules/bill/clientChecks.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { saveEntry, submitEntry } from "../src/server/modules/bill/measurements.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { fromSite, getSiteRows, withdrawEntry } from "../src/server/modules/bill/siteBook.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { putSettings as qaSettings } from "../src/server/modules/qa/options.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { store } from "../src/server/modules/updates/store.js";
import { transaction } from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { clientCheckRecord } from "../src/shared/billBook.js";
import { measureType } from "../src/shared/bill.js";
const deps = withHse(withQa(withBill(withCtr(withSite(withEngg({ ...base, clock })))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  dec = "2026-12",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  call = (fn, who, body = {}, params = {}, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  // What a test changes is undone.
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
  site = (who = "pavan.r", projectId = lake, period = dec) => call(getSiteRows, who, { projectId, period }),
  groupOf = (code, place, period) => site("pavan.r", lake, period).rows.find((r) => r.itemCode === code && (!place || r.place === place)),
  entry = (id, who = "pavan.r") => call(getEntry, who, {}, { id }),
  gate = (x, name) => x.gates.find((g) => g.gate === name),
  // Without the option "Measure only after the RFI" the gate of the bill still holds.
  early = () => call(qaSettings, "ramesh.p", { key: "qa.opt.measure_needs_rfi", projectId: lake, value: false, reason: "For this test" }),
  approve = (id, people = ["kiran.j", "harish.n"]) => {
    for (const p of people) {
      const flow = workflow(deps), { taskId } = flow.protocol(actor(p), { docType: measureType, docId: id });
      flow.transition(actor(p), taskId, "act", { action: "approve" }, key());
    }
  };
let desk, shot = 0;
const photo = (who, project) => desk.photo(who, project, "book-" + ++shot, "2026-12-18 09:00");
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
  desk = siteDesk(db, base.config, withBill);
  desk.at("2026-12-18 10:40");
  assert.ok(seedElectricalDays(db, base.config) > 0);
  assert.equal(seedElectricalDays(db, base.config), 0);
  assert.equal(seedClientBook(db, base.config), 0);
});

test("the demo: two stages held by their NCRs, and what the client checked", () => {
  const list = call(getEligibility, "mounika.s", { projectId: bridge, period: dec }).rows,
    p8 = list.find((r) => r.itemCode === "01-P-P8") ?? call(listEntries, "mounika.s", { projectId: bridge, period: dec }).rows.find((r) => r.itemCode === "01-P-P8"),
    p6 = call(listEntries, "mounika.s", { projectId: bridge, period: dec }).rows.find((r) => r.itemCode === "02-P-P6");
  assert.deepEqual(
    [p8.word, gate(p8, "NCR").no, gate(p8, "NCR").reason, gate(p8, "NCR").state, p8.quantityMilli, p8.amountPaise],
    ["HELD", "NCR-0022", "Pier P8, pile P8-3", "Closure being checked", 100000, 1548000000],
  );
  assert.deepEqual([p6.word, gate(p6, "NCR").no, gate(p6, "NCR").reason, gate(p6, "NCR").state], ["HELD", "NCR-0020", "Pier P6, shaft", "Not closed yet"]);
  // Pile cap P7 is poured today: planned for December and not achieved.
  assert.deepEqual(site("mounika.s", bridge).stages.filter((x) => !x.achievedBp).map((x) => x.code), ["01-C-P7"]);
  // Slab 13 of RA-19: three lines, the steel with the inspection of beam B15.
  const slab = call(listEntries, "pavan.r", { projectId: lake, period: dec, q: "slab 13" }).rows;
  assert.deepEqual([slab.length, slab.every((r) => r.word === "ELIGIBLE"), slab.reduce((n, r) => n + r.amountPaise, 0)], [3, true, 599015000]);
  const steel = gate(slab.find((r) => r.itemCode === "C-2.05"), "RFI");
  assert.deepEqual([steel.word, steel.no], ["ELIGIBLE", "RFI-0137"]);
  const nov = call(listChecks, "pavan.r", { projectId: lake, period: "2026-11" });
  assert.deepEqual(
    nov.rows.map((r) => [r.itemCode, r.quantityMilli, r.checks[0].checkedMilli, r.checks[0].differenceMilli, r.checks[0].reason, r.checks[0].name, r.checks[0].level, r.checks[0].checkedOn, r.bill]),
    [
      ["E-1.03", 4800000, 4800000, 0, null, "Arvind S", "PMC_QS", "2026-12-12", "LVR-A/RA-18"],
      ["E-2.01", 18000000, 17640000, 360000, "Two risers not wired yet", "Arvind S", "PMC_QS", "2026-12-12", "LVR-A/RA-18"],
    ],
  );
  const stages = call(listChecks, "mounika.s", { projectId: bridge, period: "2026-11" });
  assert.deepEqual(stages.rows.map((r) => [r.itemCode, r.checks[0].name, r.checks[0].checkedOn]), [
    ["01-C-P6", "Sanjay M", "2026-12-14"],
    ["02-C-P4", "Sanjay M", "2026-12-14"],
    ["02-C-P5", "Sanjay M", "2026-12-14"],
  ]);
  // No contract of the demo states a share, so nothing is judged.
  assert.ok(nov.shares.every((x) => x.word === "NO_RULE"));
});

test("one entry for a BOQ line, a place and a drawing, over HTTP", async () => {
  const pavan = await as("pavan.r"), raju = await as("raju.b"), mounika = await as("mounika.s"), kiran = await as("kiran.j"),
    page = await pavan("bill/mb-entries/from-site?projectId=LVR-A&period=2026-12"),
    electrical = page.rows.filter((r) => r.place === "Tower A, floors 7 and 8");
  assert.deepEqual(
    electrical.map((r) => [r.itemCode, r.quantityMilli, r.ratePaise, r.amountPaise, r.rowIds.length, r.photoIds.length, r.parties, r.stop]),
    [
      ["E-1.03", 3200000, 18500, 59200000, 3, 3, ["Our gang"], null],
      ["E-2.01", 6400000, 3250, 20800000, 4, 4, ["Our gang"], null],
    ],
  );
  assert.ok(electrical.every((r) => r.drawings.some((d) => d.drawingNo === "LVR-MEP-TB-610")));
  // Slab 14 of Bhavani: three days at one place. Its last hold point is not cleared.
  const steel = page.rows.find((r) => r.itemCode === "LVR-A.04.002");
  assert.deepEqual([steel.quantityMilli, steel.amountPaise, steel.parties, steel.rowIds.length, steel.stop], [7500, 54360000, ["Bhavani Constructions"], 3, "Waiting for RFI"]);
  // Lakeview measures only after the RFI: such work makes no entry yet.
  fails(() => call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds }), 422, "Waiting for RFI: LVR-A.04.002");
  // The shuttering of the columns stands in m² at the site and in m³ in the contract.
  assert.equal(page.rows.find((r) => r.unit === "m²").stop, "The site measured in another unit than the contract");
  await raju("bill/mb-entries/from-site?projectId=LVR-A", "GET", undefined, 403);
  await mounika("bill/mb-entries/from-site?projectId=LVR-A", "GET", undefined, 403);
  await kiran("bill/mb-entries/from-site", "POST", { projectId: lake, rowIds: electrical[0].rowIds }, 403);
  const body = { projectId: lake, rowIds: electrical.flatMap((r) => r.rowIds) },
    k = key(),
    made = await pavan("bill/mb-entries/from-site", "POST", body, 201, k);
  assert.equal(made.entries.length, 2);
  // The answer that got lost on the way is given again, and nothing is made twice.
  assert.deepEqual(await pavan("bill/mb-entries/from-site", "POST", body, 201, k), made);
  const wire = await pavan("bill/mb-entries/" + made.entries[1].id);
  assert.deepEqual(
    [wire.reference, wire.source, wire.quantityMilli, wire.sourcesMilli, wire.amountPaise, wire.measuredOn, wire.place, wire.state],
    [made.entries[1].reference, "SITE", 6400000, 6400000, 20800000, "2026-12-12", "Tower A, floors 7 and 8", "DRAFT"],
  );
  assert.equal(wire.sources.reduce((n, r) => n + r.quantityMilli, 0), wire.quantityMilli);
  assert.deepEqual(wire.sources.map((r) => [r.day, r.sheetNo, r.party]), [
    ["2026-12-04", "DMS-0071", "Our gang"],
    ["2026-12-08", "DMS-0072", "Our gang"],
    ["2026-12-10", "DMS-0073", "Our gang"],
    ["2026-12-12", "DMS-0074", "Our gang"],
  ]);
  assert.ok(wire.drawings.some((d) => d.drawingNo === "LVR-MEP-TB-610"));
  assert.equal(wire.word, "ELIGIBLE");
  // Used once: the rows are gone from the list, and named again they are refused.
  assert.equal((await pavan("bill/mb-entries/from-site?projectId=LVR-A&period=2026-12")).rows.some((r) => r.place === wire.place), false);
  await pavan("bill/mb-entries/from-site", "POST", body, 409);
  fails(() => call(fromSite, "pavan.r", body), 409, "Already in MB entry " + made.entries[0].reference);
  await raju("bill/mb-entries/" + made.entries[0].id, "GET", undefined, 403);
  await mounika("bill/mb-entries/" + made.entries[0].id, "GET", undefined, 403);
  // The quantity is not typed again, the page of the paper book is.
  await pavan("bill/mb-entries/" + wire.id, "PUT", { version: wire.version, quantityMilli: 6500000 }, 422);
  const booked = await pavan("bill/mb-entries/" + wire.id, "PUT", { version: wire.version, book: "MB-12", pageNo: 41, lineNo: 3 });
  assert.deepEqual([booked.quantityMilli, booked.version], [6400000, wire.version + 1]);
  // Submitted, checked by the Site Engineer and approved by the Billing Manager.
  for (const e of made.entries) {
    await pavan("bill/mb-entries/" + e.id + "/submit", "POST", {});
    approve(e.id);
  }
  const list = await pavan("bill/mb-entries?projectId=LVR-A&period=2026-12&q=tower a"),
    total = await pavan("bill/mb-entries/eligibility?projectId=LVR-A&period=2026-12");
  assert.deepEqual(list.rows.map((r) => [r.itemCode, r.state, r.word]).sort(), [["E-1.03", "APPROVED", "ELIGIBLE"], ["E-2.01", "APPROVED", "ELIGIBLE"]]);
  // The lines come to their total, in whole paise.
  assert.equal(total.eligiblePaise, 80000000);
  assert.equal(total.rows.filter((r) => r.word === "ELIGIBLE").reduce((n, r) => n + r.amountPaise, 0), total.eligiblePaise);
  // What is approved goes into a bill at the same figure.
  inside(() => {
    const draft = one("SELECT * FROM bill_bills WHERE reference='LVR-A/RA-19' AND deleted_at IS NULL"),
      bill = saveBill(deps, { actor: actor("pavan.r"), params: { id: draft.id }, body: { projectId: lake, version: draft.version, periodFrom: "2026-12-01", periodTo: "2026-12-31", mbEntryIds: made.entries.map((e) => e.id) } });
    assert.deepEqual([bill.grossPaise, bill.heldPaise], [80000000, 0]);
    assert.equal(call(getEligibility, "pavan.r", { projectId: lake, period: dec }).rows.some((r) => r.id === wire.id), false);
  });
});

test("a draft that is taken back frees the rows, and only its maker takes it", () => {
  inside(() => {
    early();
    const steel = groupOf("LVR-A.04.002"),
      [{ id }] = call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds }).entries,
      { version } = entry(id);
    assert.equal(groupOf("LVR-A.04.002"), undefined);
    fails(() => call(withdrawEntry, "pavan.r", { version: version - 1 }, { id }), 409);
    assert.equal(call(withdrawEntry, "pavan.r", { version }, { id }).state, "WITHDRAWN");
    assert.equal(groupOf("LVR-A.04.002").quantityMilli, 7500);
    call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds });
    fails(() => call(fromSite, "pavan.r", { projectId: lake, rowIds: [steel.rowIds[0], steel.rowIds[0]] }), 409);
    // Rows of another project, and rows that wait for their approval.
    const waiting = one("SELECT id FROM site_daily_measures WHERE project_id=?", bridge).id;
    fails(() => call(fromSite, "pavan.r", { projectId: lake, rowIds: [waiting] }), 422, "Only approved measurements of this project can be used");
    fails(() => call(fromSite, "mounika.s", { projectId: bridge, rowIds: [waiting] }), 422);
  });
});

test("the period ends with its last day", () => {
  inside(() => {
    const row = one("SELECT * FROM site_daily_measures WHERE location='Tower B, slab 14' ORDER BY day LIMIT 1");
    s.save("site_daily_measures", { day: "2026-11-30" }, row);
    const [nov, both] = [groupOf("LVR-A.04.002", undefined, "2026-11"), groupOf("LVR-A.04.002")];
    assert.deepEqual([nov.quantityMilli, both.quantityMilli], [2500, 5000]);
    assert.deepEqual([nov.amountPaise + both.amountPaise, nov.to, both.from], [54360000, "2026-11-30", "2026-12-16"]);
  });
  fails(() => call(getSiteRows, "pavan.r", { projectId: lake, period: "2026-13" }), 422, "Check the period");
});

test("an inspection that is not approved holds the line, and so does an NCR", () => {
  inside(() => {
    early();
    const steel = groupOf("LVR-A.04.002"),
      rfi = gate(steel, "RFI");
    // Slab 14: the staging is cleared (RFI-0142), the reinforcement is not asked yet.
    assert.deepEqual([rfi.word, rfi.state], ["HELD", "Not asked yet"]);
    const [{ id }] = call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds }).entries;
    assert.deepEqual([entry(id).word, gate(entry(id), "NCR").word], ["HELD", "ELIGIBLE"]);
    s.save("qa_planned_points", { state: "WAIVED" }, s.find("qa_planned_points", rfi.id));
    for (const p of db.prepare("SELECT * FROM qa_planned_points WHERE location='Tower B, slab 14' AND point_type='HOLD' AND state='PLANNED'").all())
      s.save("qa_planned_points", { state: "WAIVED" }, p);
    const free = gate(entry(id), "RFI");
    assert.deepEqual([free.word, free.no], ["ELIGIBLE", "RFI-0142"]);
    // An NCR without an activity counts by its WBS code and its place.
    s.save("qa_ncrs", { location: "Tower B, slab 14", wbs_code: "LVR-A.04.002", activity_id: null }, one("SELECT * FROM qa_ncrs WHERE reference='NCR-0019'"));
    assert.deepEqual([gate(entry(id), "NCR").no, entry(id).word], ["NCR-0019", "HELD"]);
    // The option that only shows it does not hold.
    call(putSettings, "ramesh.p", { key: "bill.opt.ncr_gate", projectId: lake, value: false, reason: "For this test" });
    assert.equal(gate(entry(id), "NCR").word, "NOT_NEEDED");
  });
});

test("the drawing in force, and the quantity of the contract", () => {
  inside(() => {
    early();
    const steel = groupOf("LVR-A.04.002"),
      [{ id }] = call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds }).entries,
      drawing = gate(entry(id), "DRAWING"),
      ref = entry(id).drawings.find((d) => d.drawingNo === "LVR-STR-TB-112"),
      old = s.find("engg_drawing_revisions", ref.revisionId);
    assert.deepEqual([drawing.word, ref.revision], ["ELIGIBLE", "C"]);
    assert.deepEqual(gate(entry(id), "LIMIT"), { gate: "LIMIT", word: "ELIGIBLE", reason: "7.500 of 2,140.000 MT" });
    // The contract allows 25 % more. What goes past that is held.
    const boq = one("SELECT b.* FROM proj_boq_lines b JOIN bill_mb_entries e ON e.boq_line_id=b.id WHERE e.id=?", id);
    s.save("proj_boq_lines", { quantity_milli: 6000 }, boq);
    assert.equal(gate(entry(id), "LIMIT").word, "ELIGIBLE");
    s.save("proj_boq_lines", { quantity_milli: 5999 }, s.find("proj_boq_lines", boq.id));
    assert.deepEqual([gate(entry(id), "LIMIT").word, gate(entry(id), "LIMIT").reason], ["HELD", "7.500 of 5.999 MT in the contract"]);
    // A revision that was taken back holds the line too.
    db.exec("SAVEPOINT taken_back");
    db.prepare("UPDATE engg_drawing_revisions SET state='WITHDRAWN',withdrawn_at=?,withdrawn_reason='Wrong bars' WHERE id=?").run(new Date(clock()).toISOString(), old.id);
    assert.deepEqual([gate(entry(id), "DRAWING").word, gate(entry(id), "DRAWING").reason], ["HELD", "Withdrawn"]);
    db.exec("ROLLBACK TO taken_back; RELEASE taken_back");
    // A new revision after the measurement: the line waits until somebody looked.
    const { id: _, revision, ...same } = old, next = key(),
      copy = { ...same, id: next, revision: "D", sequence: old.sequence + 1 };
    db.prepare("UPDATE engg_drawing_revisions SET superseded_at=? WHERE id=?").run(new Date(clock()).toISOString(), old.id);
    db.prepare(`INSERT INTO engg_drawing_revisions(${Object.keys(copy)}) VALUES(${Object.keys(copy).map(() => "?")})`).run(...Object.values(copy));
    db.prepare("UPDATE engg_drawing_revisions SET superseded_by_id=? WHERE id=?").run(next, old.id);
    db.prepare("UPDATE engg_drawings SET current_revision_id=? WHERE id=?").run(next, old.drawing_id);
    assert.deepEqual([gate(entry(id), "DRAWING").word, gate(entry(id), "DRAWING").no, gate(entry(id), "DRAWING").reason], ["HELD", "LVR-STR-TB-112 Rev C", "Superseded by Rev D"]);
    // An entry made now names Rev D, and is held all the same: the site measured on Rev C.
    call(withdrawEntry, "pavan.r", { version: entry(id).version }, { id });
    const [again] = call(fromSite, "pavan.r", { projectId: lake, rowIds: steel.rowIds }).entries;
    assert.equal(entry(again.id).drawings.find((d) => d.drawingNo === "LVR-STR-TB-112").revision, "D");
    assert.equal(gate(entry(again.id), "DRAWING").word, "HELD");
  });
});

test("work that Safety stopped and that was measured without the permit is held", () => {
  inside(() => {
    early();
    const steel = groupOf("LVR-A.04.002"),
      row = s.find("site_daily_measures", steel.rowIds[0]);
    assert.equal(gate(steel, "PERMIT").word, "NOT_NEEDED");
    s.save("hse_gate_log", { project_id: lake, at: "2026-12-15T04:00:00.000Z", day: "2026-12-15", gate: "WORK", permit_type: "HOT", work_item_id: row.work_item_id, location: row.location, reason: "No permit" });
    assert.equal(gate(groupOf("LVR-A.04.002"), "PERMIT").word, "HELD");
  });
});

test("the client's check: level, difference, reason, sheet, and the share", async () => {
  const pavan = await as("pavan.r"), kiran = await as("kiran.j"), mounika = await as("mounika.s"),
    { rows } = call(listEntries, "pavan.r", { projectId: lake, period: dec, q: "Tower A" }),
    wire = rows.find((r) => r.itemCode === "E-2.01"),
    conduit = rows.find((r) => r.itemCode === "E-1.03"),
    path = "bill/mb-entries/" + wire.id + "/check",
    body = { level: "JE", name: "Suresh T", firm: "Lakeview Developers", checkedOn: "2026-12-17", checkedMilli: 6040000 };
  assert.ok(clientCheckRecord);
  await kiran(path, "POST", body, 403);
  await mounika(path, "POST", body, 403);
  await pavan(path, "POST", { ...body, photoIds: [photo("pavan.r", lake)] }, 422);
  await pavan(path, "POST", { ...body, reason: "Two risers not wired yet" }, 422);
  await pavan(path, "POST", { ...body, reason: "Two risers not wired yet", photoIds: [photo("pavan.r", lake)], checkedOn: "2026-12-01" }, 422);
  // Written at the site without signal. The phone sends it twice, it counts once.
  const offline = { madeAt: new Date(clock() - 3600000).toISOString() },
    note = { ...body, reason: "Two risers not wired yet", photoIds: [photo("pavan.r", lake)], offline },
    k = key(),
    first = await pavan(path, "POST", note, 200, k);
  assert.deepEqual(await pavan(path, "POST", note, 200, k), first);
  assert.deepEqual([first.check.level, first.check.differenceMilli, first.check.enteredOffline, first.check.reason], ["JE", 360000, true, "Two risers not wired yet"]);
  assert.equal(one("SELECT count(*) n FROM bill_mb_checks WHERE entry_id=?", wire.id).n, 1);
  await pavan(path, "POST", note, 409);
  // A correction by the person who recorded it, and a second level beside the first.
  const right = await pavan(path, "POST", { ...body, version: first.check.version, checkedMilli: 6400000 });
  assert.deepEqual([right.check.differenceMilli, right.check.reason, !!right.check.sheet], [0, null, true]);
  await pavan(path, "POST", { ...body, level: "AE", photoIds: [photo("pavan.r", lake)], checkedMilli: 6400000, checkedOn: "2026-12-18" });
  assert.deepEqual(entry(wire.id).checks.map((c) => c.level), ["JE", "AE"]);
  // A decision never comes from the queue of a phone.
  fails(() => call(submitEntry, "pavan.r", { offline }, { id: conduit.id }), 409, "Decisions are made online, as per the protocol");
  // 2,08,000 of 8,00,000 is 26 %.
  inside(() => {
    const share = () => call(listChecks, "pavan.r", { projectId: lake, period: dec }).shares.map((x) => [x.level, x.needBp, x.shareBp, x.word]),
      all = one("SELECT sum(quantity_milli*rate_paise/1000) n FROM bill_mb_entries WHERE project_id=? AND state='APPROVED' AND measured_on LIKE '2026-12%' AND source='EARLIER'", lake).n;
    for (const e of db.prepare("SELECT * FROM bill_mb_entries WHERE project_id=? AND source='EARLIER' AND measured_on LIKE '2026-12%'").all(lake)) s.save("bill_mb_entries", { measured_on: "2026-11-29" }, e);
    assert.ok(all > 0);
    call(putSettings, "ramesh.p", { key: "bill.opt.client_check_pct", projectId: lake, value: { JE: 26, AE: 27, EE: 0 }, reason: "For this test" });
    assert.deepEqual(share().slice(0, 4), [["JE", 2600, 2600, "ON_PLAN"], ["AE", 2700, 2600, "SHORT"], ["EE", 0, 0, "NO_RULE"], ["PMC_QS", null, 0, "NO_RULE"]]);
  });
});

test("a stage has one record, up to what is achieved", () => {
  inside(() => {
    const stage = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code='01-C-P7'", bridge),
      body = { projectId: bridge, stageId: stage.id, template: "QTY", quantityMilli: 60000, place: "Pier P7, pile cap", measuredOn: "2026-12-18" };
    fails(() => call(saveEntry, "mounika.s", body), 422, "Only what is achieved is recorded");
    s.save("proj_payment_stages", { achieved_bp: 6000, achieved_on: "2026-12-18" }, stage);
    const { id } = call(saveEntry, "mounika.s", { ...body, photoIds: [photo("mounika.s", bridge)] });
    fails(() => call(saveEntry, "mounika.s", { ...body, quantityMilli: 1000 }), 409, "This stage has its record already");
    const x = entry(id, "mounika.s");
    assert.deepEqual([x.quantityMilli, x.unit, x.stage, x.amountPaise], [60000, "%", true, Math.round(stage.amount_paise * 0.6)]);
  });
});

test("the migration goes back and comes again", () => {
  inside(() => {
    const sql = (way) => readFileSync(`migrations/20270102213300_bill_site_book.${way}.sql`, "utf8"),
      n = () => one("SELECT count(*) n FROM bill_mb_entries").n,
      before = n();
    db.exec(sql("down"));
    assert.equal(n(), before);
    db.exec(sql("up"));
    assert.equal(call(listEntries, "pavan.r", { projectId: lake, period: dec }).rows.length > 0, true);
  });
});
