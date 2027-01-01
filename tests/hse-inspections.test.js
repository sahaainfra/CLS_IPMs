import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk } from "../seeds/demo/hse.js";
import { scaffoldRows } from "../seeds/demo/hseChecks.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { checklistSettings, decideChange, listSchedules, requestChange, saveSchedule } from "../src/server/modules/hse/checklistSettings.js";
import { listEquipment, listLifting, listScaffolds, removeScaffold, renewEquipment, saveEquipment, saveScaffold, scaffoldFaults } from "../src/server/modules/hse/checks.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { getInspection, inspectEquipment, inspectionForm, inspectionsDue, inspectScaffold, listInspections, observationForm, saveInspection, scheduledSafety } from "../src/server/modules/hse/inspections.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { checkPermit, getPermit, issuePermit, requestPermit } from "../src/server/modules/hse/permits.js";
import { hseRoutes } from "../src/server/modules/hse/routes.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { actionDone, closeObservation, getObservation, listObservations, raiseObservation } from "../src/server/modules/hse/violations.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
import { nextDue } from "../src/shared/hseChecks.js";
const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  tc2 = "CLS:LVR-A:machine:TC-2",
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  scaffold = (tag) => one("SELECT * FROM hse_scaffolds WHERE tag=?", tag),
  tool = (tag) => one("SELECT * FROM hse_equipment WHERE tag=?", tag),
  seen = (reference) => one("SELECT * FROM hse_observations WHERE reference=?", reference),
  order = (reference) => one("SELECT id FROM ctr_work_orders WHERE reference=?", reference).id,
  fails = (fn, status, message) => {
    let error;
    db.exec("SAVEPOINT f");
    try {
      fn();
    } catch (e) {
      error = e;
    }
    db.exec("ROLLBACK TO f; RELEASE f");
    assert.ok(error, "refused");
    assert.deepEqual([error.status, message ? error.message : ""], [status, message ?? ""]);
  },
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  undone = (fn) => {
    const before = clock();
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
      advance(before - clock());
    }
  };
let desk,
  shot = 0;
const photo = (who, project) => desk.photo(who, project, "hsi-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " ")),
  settings = (type, more = {}, who = "anil.r") => call(checklistSettings, who, { projectId: lake, type, ...more }),
  change = (more, who = "anil.r", k = key()) =>
    call(requestChange, who, { projectId: lake, type: "DAILY_WALK", action: "ADD", line: { text: "Ramp is dry" }, reason: "For this test", ...more }, undefined, k),
  approve = (id, who = "naveen.t", action = "approve") => call(decideChange, who, { action, ...(action === "return" && { comment: "Not at this site" }) }, { id }),
  option = (name, value) => call(putSettings, "ramesh.p", { key: name, projectId: lake, value, reason: "For this test" }),
  form = (who = "anil.r", projectId = lake) => call(inspectionForm, who, { projectId }),
  walkList = () => form().schedules.find((x) => x.code === "DAILY_WALK"),
  // Every line with Yes, and what is given for some of them.
  rowsOf = (list, more = {}) =>
    list.lines.map((l) => ({
      key: l.key,
      answer: "YES",
      ...(l.kind === "VALUE" && { valueMilli: 20000 }),
      ...(l.kind === "PHOTO" && { photoIds: [photo("anil.r", lake)] }),
      ...more[l.key],
    })),
  walk = (rows, more = {}, k = key()) => {
    const list = walkList();
    return call(saveInspection, "anil.r", { projectId: lake, type: "DAILY_WALK", listVersion: list.version, place: spot[lake], rows: rows ?? rowsOf(list), ...more }, undefined, k);
  },
  height = (tags, from = later(3), to = later(8)) =>
    call(requestPermit, "raju.b", { projectId: lake, type: "WAH", workItemId: one("SELECT id FROM site_work_items WHERE reference='WI-0101'").id, scaffoldTags: tags, from, to, workerIds: [one("SELECT id FROM hse_workers WHERE code='BHV-W-101'").id] });
test.before(() => {
  now("2026-12-18T05:10:00Z");
  desk = hseDesk(db, { mode: "test", demo: true });
});

test("the demo of 18 Dec 2026: tags, the line that waits, equipment and observations", () => {
  const tags = call(listScaffolds, "anil.r", { projectId: lake }).rows.map((x) => [x.tag, x.green, x.greenUntil]);
  assert.deepEqual(tags, [
    ["SCF-L-01", true, "2026-12-21"], ["SCF-L-02", true, "2026-12-21"], ["SCF-L-03", true, "2026-12-22"],
    ["SCF-L-04", false, "2026-12-17"], ["SCF-L-05", true, "2026-12-23"], ["SCF-L-06", true, "2026-12-23"],
  ]);
  const d = settings("DAILY_WALK");
  assert.deepEqual([d.version, d.lines.length, d.lines.filter((l) => l.locked).map((l) => l.key), d.lines.filter((l) => l.source === "OWN").map((l) => [l.text, l.addedBy])], [
    4, 14, ["EDGE", "FIRE", "DB"], [["Rebar ends capped", "Anil R"], ["Wind at the top slab", "Anil R"], ["Photo of the slab edge", "Anil R"]],
  ]);
  assert.deepEqual(d.waiting.map((x) => [x.text, x.by, x.with, x.canDecide]), [["Debris chute closed at the end of shift", "Anil R", ["Naveen T"], false]]);
  assert.equal(settings("DAILY_WALK", {}, "naveen.t").waiting[0].canDecide, true);
  assert.deepEqual([d.versions.length, d.versions[0].version, d.versions[0].by, d.versions[0].askedBy], [3, 4, "Naveen T", "Anil R"]);
  // My approvals opens the page at the list of the change.
  assert.equal(call(checklistSettings, "naveen.t", { projectId: lake, change: d.waiting[0].id }).type, "DAILY_WALK");
  assert.deepEqual(call(listEquipment, "farhan.s", { projectId: bridge }).rows.map((x) => [x.tag, x.expiresOn, x.over]), [["FE-N-06", "2027-04-30", false], ["FE-N-07", "2026-11-30", true]]);
  assert.equal(seen("OBS-0453").equipment_id, tool("FE-N-07").id);
  assert.deepEqual(["OBS-0451", "OBS-0447"].map((r) => [seen(r).rule_code, seen(r).instance_no]), [["R-02", 1], ["R-01", 2]]);
  const sixth = walkList().lines[5];
  assert.deepEqual([sixth.text, sixth.facts], ["Scaffold tag green and in date", [{ tag: "SCF-L-04", location: "Tower B, east lift shaft", why: "The inspection was due on 17 Dec 2026" }]]);
});

test("a locked line stays on, an own line needs the Safety Manager and counts for new inspections only", () => {
  undone(() => {
    for (const [type, lineKey] of [["DAILY_WALK", "EDGE"], ["DAILY_WALK", "FIRE"], ["WAH", "HARNESS"], ["LFT", "CRANE"], ["CSE", "GAS"], ["ELE", "LOCK"]])
      fails(() => change({ type, action: "OFF", lineKey, line: undefined }), 422, "This line is locked and stays");
    fails(() => change({ reason: "" }), 422, "Give a reason");
    fails(() => change({ line: { text: "Safety nets in place" } }), 409, "This line is there already");
    fails(() => change({ line: { text: "debris chute closed at the end of shift" } }), 409, "This change waits for approval already");
    fails(() => change({ line: { text: "Level", kind: "VALUE", unit: "m" } }), 422, "Give the limit of the value");
    fails(() => change({ offline: { madeAt: later(0) } }), 409);
    fails(() => change({}, "raju.b"), 403);
    fails(() => change({}, "naveen.t"), 403);
    const { id, lineKey } = change(),
      before = walkList(),
      startedAt = later(0);
    assert.deepEqual([before.version, before.lines.length], [4, 14]);
    fails(() => approve(id, "anil.r"), 403);
    advance(60000);
    approve(id);
    advance(60000);
    const after = walkList();
    assert.deepEqual([after.version, after.lines.at(-1).key], [5, lineKey]);
    // The one that had begun keeps its lines.
    const old = walk(rowsOf(before), { listVersion: 4, startedAt });
    assert.deepEqual([old.listVersion, old.answers.length], [4, 14]);
    fails(() => walk(rowsOf(before), { listVersion: 4 }), 409, "The check lines have changed. Look at the new lines.");
    fails(() => walk(rowsOf(before)), 422, "Answer every line");
    assert.equal(walk().answers.length, 15);
    // Without signal the phone could not know of the change.
    assert.equal(walk(rowsOf(before), { listVersion: 4, offline: { madeAt: later(0) } }).listVersion, 4);
    // Off with a reason, and on again: each a version of its own.
    approve(change({ action: "OFF", lineKey: "WATER", line: undefined }).id);
    assert.equal(walkList().lines.some((l) => l.key === "WATER"), false);
    fails(() => change({ action: "OFF", lineKey: "WATER", line: undefined }), 422, "Choose a line of this checklist");
    approve(change({ action: "ON", lineKey: "WATER", line: undefined }).id);
    assert.equal(walkList().version, 7);
    // Sent back with the reason, which the person who asked can read.
    const no = change({ line: { text: "Music off" } });
    approve(no.id, "naveen.t", "return");
    assert.deepEqual(settings("DAILY_WALK").refused.map((x) => [x.text, x.sentBack]), [["Music off", "Not at this site"]]);
    assert.equal(walkList().version, 7);
    option("hse.opt.inspection_lines_custom", false);
    fails(() => change(), 409, "Own lines of safety checks are switched off");
    assert.equal(walkList().lines.length, 11);
  });
});

test("the last line of a list stays on, and a company standard needs the Project Director", () => {
  undone(() => {
    const off = (lineKey) => change({ type: "GEN", action: "OFF", lineKey, line: undefined });
    approve(off("PLACE").id);
    fails(() => off("PPE"), 422, "The last line of a list stays on");
    const { id } = change({ type: "GEN", line: { text: "Name board of the contractor" }, company: true }),
      lines = (projectId) => call(checklistSettings, "naveen.t", { projectId, type: "GEN" }).lines.filter((l) => !l.off).map((l) => [l.text, l.source]);
    approve(id);
    assert.equal(lines(bridge).length, 2);
    assert.deepEqual(settings("GEN").waiting.find((x) => x.id === id).with, ["Mahesh R"]);
    fails(() => approve(id, "ramesh.p"), 403);
    assert.ok(call(checklistSettings, "mahesh.r", { projectId: lake, change: id }).waiting.find((x) => x.id === id).canDecide);
    approve(id, "mahesh.r");
    assert.deepEqual([lines(bridge).at(-1), lines(lake).at(-1)], [["Name board of the contractor", "COMPANY"], ["Name board of the contractor", "COMPANY"]]);
    // Each project counts its own versions.
    assert.deepEqual([settings("GEN").version, call(checklistSettings, "naveen.t", { projectId: bridge, type: "GEN" }).version], [3, 2]);
  });
});

test("a No on a stop line refuses the permit, a value outside its limit is a No", () => {
  undone(() => {
    approve(change({ type: "WAH", line: { text: "Wind at the slab", kind: "VALUE", unit: "km/h", most: 40000, stop: true } }).id);
    const p = height(["SCF-L-01"]),
      wind = p.lines.at(-1),
      go = (milli, more = {}) =>
        call(issuePermit, "anil.r", {
          version: one("SELECT version FROM hse_permits WHERE id=?", p.id).version,
          place: spot[lake],
          photoIds: [photo("anil.r", lake), photo("anil.r", lake)],
          answers: { ...Object.fromEntries(p.lines.map((l) => [l.key, true])), [wind.key]: milli === null ? undefined : { valueMilli: milli }, ...more },
        }, { id: p.id });
    fails(() => go(null), 422, "Answer every line of the checklist first");
    fails(() => go(41000), 422, "A line that must be in place is not: Wind at the slab");
    fails(() => go(20000, { EDGE: false }), 422, "A line that must be in place is not: Edge protection in place");
    go(20000);
    const issued = call(getPermit, "anil.r", {}, { id: p.id });
    assert.deepEqual([issued.answers[wind.key], issued.lineValues], [true, { [wind.key]: 20000 }]);
  });
});

test("a scaffold is green to its next inspection and red after it, and a red tag refuses work at height", () => {
  undone(() => {
    const { id } = scaffold("SCF-L-04"),
      faults = (tag) => call(checkPermit, "anil.r", {}, { id: height([tag]).id }).faults,
      go = (rows = scaffoldRows(), more = {}) => call(inspectScaffold, "anil.r", { place: spot[lake], rows, ...more }, { id });
    fails(() => height(["SCF-L-04"]), 422, "Scaffold SCF-L-04 has a red tag");
    // Entered without signal at 10:30: the tag is green for seven days from that day.
    const done = go(undefined, { offline: { madeAt: later(-0.2) } });
    assert.deepEqual([done.passed, done.offline, done.tag], [true, true, "SCF-L-04"]);
    assert.equal(scaffold("SCF-L-04").green_until, "2026-12-25");
    assert.deepEqual(faults("SCF-L-04"), []);
    now("2026-12-25T05:00:00Z");
    assert.equal(call(listScaffolds, "raju.b", { projectId: lake }).rows[3].green, true);
    now("2026-12-26T05:00:00Z");
    assert.deepEqual([call(listScaffolds, "raju.b", { projectId: lake }).rows[3].why], ["The inspection was due on 25 Dec 2026"]);
    const red = () => scaffoldFaults(hseScope(deps, actor("anil.r"), lake, "hse.inspection.view", "ff.hse.p2107"), ["SCF-L-04"]);
    assert.deepEqual(red(), ["Scaffold SCF-L-04 has a red tag"]);
    // An entry that comes late never covers the newer one.
    go(scaffoldRows().map((r) => (r.key === "TIES" ? { ...r, answer: "NO" } : r)));
    go(undefined, { offline: { madeAt: later(-5) } });
    assert.equal(call(listScaffolds, "raju.b", { projectId: lake }).rows[3].why, "The last inspection did not pass");
    call(removeScaffold, "anil.r", {}, { id });
    fails(() => go(), 409, "This scaffold is taken down");
    assert.deepEqual(red(), ["Scaffold SCF-L-04 has a red tag"]);
  });
  undone(() => {
    const made = call(saveScaffold, "anil.r", { projectId: lake, tag: "SCF-L-07", location: "Tower A, roof", kind: "Steel, double" });
    assert.deepEqual([made.green, made.why], [false, "Not inspected yet"]);
    fails(() => call(saveScaffold, "anil.r", { projectId: lake, tag: "SCF-L-07", location: "Roof", kind: "Steel, double" }), 409, "This tag is there already");
    fails(() => call(saveScaffold, "raju.b", { projectId: lake, tag: "SCF-L-08", location: "Roof", kind: "Steel, double" }), 403);
  });
});

test("the papers of a crane: load test, inspection and licence refuse a lift when they are over", () => {
  undone(() => {
    const lift = () => call(checkPermit, "ramya.d", {}, { id: one("SELECT id FROM hse_permits WHERE reference='PTW-0312'").id }).faults,
      papers = () => call(listLifting, "anil.r", { projectId: lake }).rows.find((x) => x.tag === "TC-2").papers.map((p) => p.alert);
    assert.deepEqual([lift(), papers()], [[], [null, null, null]]);
    db.prepare("UPDATE plant_documents SET valid_to='2026-12-10' WHERE machine_id=? AND type='THIRD_PARTY_INSPECTION'").run(tc2);
    assert.deepEqual(lift(), ["TC-2: the third-party inspection ended on 10 Dec 2026"]);
    db.prepare("UPDATE plant_profiles SET licence_end='2026-12-17' WHERE machine_id=?").run(tc2);
    assert.deepEqual([lift().at(-1), papers()], ["TC-2: the licence of the operator ended on 17 Dec 2026", [null, "OVER", "OVER"]]);
    const work = () => workRows(deps, actor("anil.r"), lake).find((r) => r.id === tc2)?.detail;
    assert.equal(work(), "Its time is over · Papers of cranes");
    option("hse.opt.lifting_certificates", false);
    assert.deepEqual([lift(), work()], [[], undefined]);
  });
});

test("an inspection line by line, and the observation that a No raises in the same step", () => {
  undone(() => {
    const list = walkList(),
      krishna = order("WOP-0002"),
      bhavani = order("WOP-0001"),
      no = (key, more = {}) => rowsOf(list, { [key]: { answer: "NO", ...more } }),
      shotId = photo("anil.r", lake),
      before = one("SELECT count(*) n FROM hse_observations").n,
      k = key(),
      send = () =>
        walk(no("EDGE", {
          note: "Two metres open at grid F",
          photoIds: [shotId],
          observation: { severity: "CRITICAL", finding: "Edge protection at every open edge: two metres open", location: "Tower B, slab 14", workOrderId: bhavani, ruleCode: "R-04", persons: 2, wbsCode: lake + ".04.002", actionNeeded: "Stop work and close the edge", dueAt: later(1) },
        }), { startedAt: later(-0.3) }, k),
      done = send(),
      o = done.answers[0].observation;
    assert.deepEqual([done.passed, done.noes, done.lines], [false, 1, 14]);
    assert.equal(o.reference, "OBS-0454");
    const page = call(getObservation, "anil.r", {}, { id: o.id });
    assert.deepEqual(
      [page.kind, page.severity, page.party, page.workOrder, page.ruleCode, page.instanceNo, page.persons, page.actionNeeded, page.wbsCode, page.dueAt, page.inspectionId, page.pictures.map((x) => x.id)],
      ["UNSAFE_CONDITION", "CRITICAL", "Bhavani Constructions", "WOP-0001", "R-04", 2, 2, "Stop work and close the edge", lake + ".04.002", later(1), done.id, [shotId]],
    );
    assert.equal(one("SELECT count(*) n FROM hse_observations").n, before + 1);
    fails(() => walk(no("EDGE", { observation: { severity: "HIGH", workOrderId: krishna } })), 422);
    fails(() => walk(rowsOf(list, { EDGE: { observation: { severity: "HIGH" } } })), 422, "Only a No raises an observation");
    fails(() => walk(rowsOf(list, { WIND: { valueMilli: null } })), 422, "Enter the value");
    fails(() => walk(rowsOf(list, { SLAB: { photoIds: [] } })), 422, "Add a photo");
    fails(() => walk(list.lines.map((l) => ({ key: l.key, answer: "NA" }))), 422, "Answer at least one line with Yes or No");
    fails(() => walk(undefined, { place: { lat: 17.5, lng: 78.48 } }), 422);
    fails(() => walk(undefined, { type: "NOTHING" }), 422, "Choose the inspection");
    assert.deepEqual(walk(rowsOf(list, { WIND: { valueMilli: 42000 }, NETS: { answer: "NA" } })).answers.filter((a) => a.answer !== "YES").map((a) => [a.key, a.answer]), [["NETS", "NA"], ["WIND", "NO"]]);
    assert.equal(one("SELECT count(*) n FROM hse_observations").n, before + 1);
  });
});

test("the same inspection that is sent twice is saved once, over the routes", async () => {
  const anil = await login("anil.r"),
    { schedules } = await anil("hse/inspections/form?projectId=" + bridge, "GET", undefined, 403).then(() => anil("hse/inspections/form?projectId=" + lake)),
    list = schedules.find((x) => x.code === "ELECTRICAL_WEEK"),
    body = { projectId: lake, type: "ELECTRICAL_WEEK", listVersion: list.version, place: spot[lake], rows: rowsOf(list) },
    count = () => one("SELECT count(*) n FROM hse_inspections").n,
    before = count(),
    k = key();
  const [a, b] = [await anil("hse/inspections", "POST", body, 201, k), await anil("hse/inspections", "POST", body, 201, k)];
  assert.deepEqual([a.id === b.id, count()], [true, before + 1]);
  assert.equal((await anil("hse/inspections/" + a.id)).answers.length, 4);
  // Who may not: reads are for the site, entries for the Safety Engineer.
  const raju = await login("raju.b"),
    naresh = await login("naresh.p");
  await raju("hse/inspections", "POST", body, 403);
  await raju("hse/checklist-changes", "POST", { projectId: lake, type: "WAH", action: "OFF", lineKey: "ACCESS", reason: "No" }, 403);
  for (const path of ["checklist-settings", "scaffolds", "equipment", "inspections", "inspection-schedules", "lifting-machines"]) {
    await raju("hse/" + path + "?projectId=" + lake);
    await raju("hse/" + path + "?projectId=" + bridge, "GET", undefined, 403);
    await naresh("hse/" + path + "?projectId=" + lake, "GET", undefined, 403);
  }
  await anil("hse/scaffolds/" + scaffold("SCF-N-01").id + "/inspect", "POST", { rows: scaffoldRows() }, 404);
  await anil("hse/equipment/" + tool("FE-N-06").id + "/renew", "POST", { expiresOn: "2028-01-01" }, 404);
  await raju("hse/observations", "POST", { projectId: bridge, kind: "UNSAFE_ACT" }, 403);
  await anil("hse/checklist-changes", "POST", { projectId: lake, type: "DAILY_WALK", action: "OFF", lineKey: "EDGE", reason: "No edge here" }, 422);
  assert.ok(hseRoutes.length > 60);
});

test("the instance counts within its days, the SLA escalates, and another person closes", () => {
  undone(() => {
    const bhavani = order("WOP-0001"),
      raise = (more = {}) => call(raiseObservation, "raju.b", { projectId: lake, kind: "UNSAFE_ACT", severity: "HIGH", finding: "No helmet", location: "Tower B, slab 14", place: spot[lake], workOrderId: bhavani, ruleCode: "R-01", persons: 1, ...more }),
      broken = () => call(observationForm, "raju.b", { projectId: lake }).parties.find((p) => p.reference === "WOP-0001").broken["R-01"] ?? 0;
    // What the form says before it is saved is what the server writes.
    assert.deepEqual([broken(), raise().instanceNo, broken(), raise().instanceNo], [0, 1, 1, 2]);
    option("hse.opt.warning_stages", { on: true, days: 2 });
    advance(3 * 86400000);
    assert.deepEqual([broken(), raise().instanceNo], [0, 1]);
  });
  undone(() => {
    const o = call(raiseObservation, "raju.b", { projectId: lake, kind: "UNSAFE_CONDITION", severity: "HIGH", finding: "Loose plank", location: "Ramp", place: spot[lake] }),
      mine = (who) => workRows(deps, actor(who), lake).find((r) => r.id === o.id)?.detail.split(" · ")[0];
    assert.deepEqual([mine("anil.r"), mine("ramya.d"), mine("raju.b")], [undefined, undefined, "Waiting for action"]);
    advance(25 * 3600000);
    assert.deepEqual([mine("anil.r"), mine("ramya.d")], ["Overdue", undefined]);
    advance(24 * 3600000);
    assert.equal(mine("ramya.d"), "Overdue");
    const list = call(listObservations, "anil.r", { projectId: lake, list: "overdue" });
    assert.deepEqual([list.rows.map((x) => [x.reference, x.escalated]), list.counts.overdue], [[[o.reference, true]], 1]);
    const version = () => one("SELECT version FROM hse_observations WHERE id=?", o.id).version;
    call(actionDone, "anil.r", { version: version(), words: "Plank fixed", photoIds: [photo("anil.r", lake)] }, { id: o.id });
    assert.equal(call(getObservation, "anil.r", {}, { id: o.id }).can.close, false);
    fails(() => call(closeObservation, "anil.r", { version: version() }, { id: o.id }), 403, "Another person verifies the action");
    assert.equal(call(closeObservation, "naveen.t", { version: version() }, { id: o.id }).state, "CLOSED");
    assert.equal(call(getObservation, "anil.r", {}, { id: o.id }).actionPictures.length, 1);
  });
  const lists = (list, q) => call(listObservations, "farhan.s", { projectId: bridge, list, ...(q && { q }) }).rows.map((x) => x.reference);
  assert.deepEqual([lists("open"), lists("closed"), lists("closed", "pier p8"), lists("closed", "nothing")], [["OBS-0453", "OBS-0446"], ["OBS-0447", "OBS-0438"], ["OBS-0447", "OBS-0438"], []]);
  fails(() => lists("other"), 422, "Choose a list");
});

test("equipment that is over raises one observation against the party of its place", () => {
  undone(() => {
    now("2026-12-27T04:00:00Z");
    const about = (tag) => db.prepare("SELECT * FROM hse_observations WHERE equipment_id=? ORDER BY day").all(tool(tag).id);
    scheduledSafety(deps);
    const [x] = about("FE-L-11");
    assert.deepEqual([x.finding, x.location, x.severity, x.responsible_type, x.created_by], ["FE-L-11: its time ended on 26 Dec 2026", "Tower B, level 6", "HIGH", "OURS", "scheduler"]);
    // FE-N-07 has its observation already, and a second look raises nothing.
    assert.equal(about("FE-N-07").length, 1);
    advance(86400000);
    scheduledSafety(deps);
    assert.equal(about("FE-L-11").length, 1);
    assert.equal(call(getObservation, "anil.r", {}, { id: x.id }).equipment, "FE-L-11");
  });
  undone(() => {
    const firm = one("SELECT subcontractor_id id FROM ctr_work_orders WHERE reference='WOP-0001'").id,
      made = call(saveEquipment, "anil.r", { projectId: lake, tag: "FA-L-01", kind: "FIRST_AID_BOX", location: "Site office", subcontractorId: firm, expiresOn: "2026-12-19" });
    assert.deepEqual([made.party, made.checkDue, made.over], ["Bhavani Constructions", "2027-01-18", false]);
    advance(2 * 86400000);
    const rows = [{ key: "PLACE", answer: "YES" }, { key: "FULL", answer: "YES" }],
      done = call(inspectEquipment, "anil.r", { place: spot[lake], rows }, { id: made.id });
    assert.equal(done.title, "Monthly check of first-aid boxes, eye wash and spill kits");
    assert.deepEqual(db.prepare("SELECT responsible_type,subcontractor_id FROM hse_observations WHERE equipment_id=?").all(made.id).map(Object.values), [["SUBCONTRACTOR", firm]]);
    fails(() => call(renewEquipment, "anil.r", { expiresOn: "2026-12-19" }, { id: made.id }), 422);
    assert.equal(call(renewEquipment, "anil.r", { expiresOn: "2027-12-19" }, { id: made.id }).over, false);
  });
});

test("what is due by its days, and the types that the Safety Manager keeps", () => {
  assert.deepEqual([nextDue("2026-12-18", "DAY"), nextDue("2026-12-28", "WEEK"), nextDue("2027-01-31", "MONTH"), nextDue("2026-11-30", "MONTH"), nextDue("2026-12-10", "WEEK", 5)], ["2026-12-19", "2027-01-04", "2027-02-28", "2026-12-30", "2026-12-15"]);
  undone(() => {
    db.prepare("DELETE FROM hse_inspections WHERE project_id=? AND done_at>'2026-12-18T05:00:00Z'").run(lake);
    const g = hseScope(deps, actor("anil.r"), lake, "hse.inspection.view", "ff.hse.p2107"),
      due = () => inspectionsDue(g).filter((x) => x.now).map((x) => [x.tag ?? x.title, x.due]);
    assert.deepEqual(due(), [["SCF-L-04", "2026-12-17"], ["Daily site walk", "2026-12-18"]]);
    walk();
    assert.deepEqual(due(), [["SCF-L-04", "2026-12-17"]]);
    const page = call(listInspections, "raju.b", { projectId: lake, type: "DAILY_WALK" });
    assert.deepEqual([page.total, page.rows[0].title, page.can.inspect], [3, "Daily site walk", false]);
    assert.equal(call(getInspection, "raju.b", {}, { id: page.rows[0].id }).answers.length, 14);
    const add = (more, who = "naveen.t") => call(saveSchedule, who, { title: "Camp round", every: "WEEK", subject: "SITE", lines: [{ text: "Kitchen clean" }, { text: "Water tank covered", stop: true }], ...more });
    fails(() => add({}, "anil.r"), 403);
    fails(() => add({ lines: [] }), 422, "Check the lines");
    fails(() => add({ title: "daily site walk" }), 409, "This inspection is there already");
    const made = add({ projectId: lake });
    assert.deepEqual([due().map((x) => x[0]), call(listSchedules, "farhan.s", { projectId: bridge }).rows.some((x) => x.id === made.id)], [["SCF-L-04", "Camp round"], false]);
    call(saveSchedule, "naveen.t", { projectId: lake, title: "Camp round", every: "MONTH", inUse: false, version: 1 }, { id: made.id });
    assert.deepEqual(due().map((x) => x[0]), ["SCF-L-04"]);
  });
});

test("the migration goes back and comes again with the rows that were there", () => {
  const folder = mkdtempSync(join(tmpdir(), "hsi-"));
  try {
    const path = join(folder, "copy.db");
    db.prepare("VACUUM INTO ?").run(path);
    const copy = openDatabase(path),
      count = () => ["hse_observations", "hse_inspections", "hse_checklist_changes"].map((t) => copy.prepare(`SELECT count(*) n FROM ${t}`).get().n),
      step = () => copy.prepare("SELECT revision FROM wf_definitions WHERE chain='HSE_CHECKLIST_CHANGE' AND active=1").get().revision,
      before = count();
    assert.equal(step(), 2);
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_hse_checks'").get()) migrateDown(copy);
    assert.equal(copy.prepare("SELECT 1 FROM sqlite_master WHERE name='hse_inspection_schedules'").get(), undefined);
    assert.deepEqual([count(), step()], [before, 1]);
    migrateUp(copy);
    assert.deepEqual([count(), step()], [before, 2]);
    copy.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});
