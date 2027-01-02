// ERP-123: incidents and near misses: the two-minute report also without signal, who is told,
// the stop of the place that only the Safety Manager lifts, the papers that a state asks for
// as data, the cost once, the back-charge, and the safety figures of one place.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { advance } from "./helpers/auth.js";
import { activePermit, all, ask, bridge, call, deps, fails, gates, item, key, lake, later, now, one, permit, photos, spot, start, undone, worker } from "./helpers/permits.js";
import { seedHseRows } from "../seeds/demo/hse.js";
import { addAction, askBackcharge, classify, decideBackcharge, decideClosure, finishAction, getIncident, investigate, liftStop, reportIncident, sendClosure } from "../src/server/modules/hse/incidents.js";
import { incidentForm, incidentStats, listIncidents } from "../src/server/modules/hse/incidentPage.js";
import { getRules, saveHours, saveRule } from "../src/server/modules/hse/incidentRules.js";
import { manHours, ratesOf, safeHours } from "../src/server/modules/hse/kpi.js";
import { getGate } from "../src/server/modules/hse/permitGate.js";
import { issuePermit, resumePermit } from "../src/server/modules/hse/permits.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { suggestTopic } from "../src/server/modules/hse/talks.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { incidentView } from "../src/shared/hse.js";
test.before(start);
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const edge = "Tower B, slab 14",
  inc = (reference) => one("SELECT * FROM hse_incidents WHERE reference=?", reference),
  report = (who, more = {}, k = key()) => call(reportIncident, who, { projectId: lake, type: "NEAR_MISS", happenedAt: later(-0.2), words: "A bar rolled to the edge", location: edge, ...more }, undefined, k),
  // One step on the version that stands now.
  step = (fn, who, id, more = {}) => call(fn, who, { version: one("SELECT version FROM hse_incidents WHERE id=?", id).version, ...more }, { id }),
  told = (id) => all("SELECT u.login FROM ui_work_items w JOIN iam_users u ON u.id=w.user_id WHERE w.id LIKE 'hse-incident:'||?||':%' AND w.completed_at IS NULL ORDER BY 1", id).flat(),
  scope = (project) => hseScope(deps, actor("naveen.t"), project, incidentView, "ff.hse.p2109");

test("the demo of 18 Dec: four incidents, their actions, lessons and cost, and a second run adds nothing", () => {
  assert.equal(seedHseRows(db, { mode: "test", demo: true }), 0);
  const list = call(listIncidents, "naveen.t", { projectId: "all" });
  assert.deepEqual(
    list.rows.map((x) => [x.reference, x.projectId, x.kindWord, x.stateWord]),
    [
      ["INC-0063", lake, "Near miss", "Being investigated"],
      ["INC-0062", bridge, "Near miss", "Reported, to classify"],
      ["INC-0061", lake, "First aid", "Closed"],
      ["INC-0059", lake, "Near miss", "Closed"],
    ],
  );
  assert.deepEqual(list.counts, { month: 4, investigating: 1, overdue: 0, near: 3, lessons: 2, all: 4 });
  assert.deepEqual(call(listIncidents, "naveen.t", { projectId: "all", list: "near", q: "hydra" }).rows.map((x) => x.reference), ["INC-0062", "INC-0059"]);
  const cut = call(getIncident, "naveen.t", {}, { id: inc("INC-0061").id });
  assert.deepEqual([cut.costPaise, cut.postedPaise, cut.workers.map((w) => w.code), cut.whys.length, cut.actions[0].words], [45000, 45000, ["BHV-W-087"], 3, "Cut-resistant gloves added to the kit of the bar benders"]);
  assert.deepEqual(call(getIncident, "anil.r", {}, { id: inc("INC-0063").id }).actions.map((a) => [a.words, a.kind, a.dueOn]), [["Toe boards along the whole slab 14 edge", "PREVENTIVE", "2026-12-20"], ["Debris chute at Tower B", "PREVENTIVE", "2026-12-20"]]);
  // The name of a hurt worker is for those who hold the medicals; the cost for those who see costs.
  const seen = call(getIncident, "raju.b", {}, { id: inc("INC-0061").id });
  assert.deepEqual([seen.workers[0].name, seen.costPaise, seen.hasCost], [undefined, undefined, true]);
  assert.ok(workRows(deps, actor("raju.b"), lake).some((r) => r.title.startsWith("INC-0063 · Toe boards") && r.detail.startsWith("Action after an incident")));
});

test("the two-minute report without signal: photo, place, people and the work there, and a replay adds nothing", async () => {
  undone(() => {
    const [photo] = photos("naresh.p", lake, 1),
      body = { type: "INJURY", people: "bhv-w-101, visitor of the client", photoIds: [photo], place: spot[lake], firstAid: "Cleaned and dressed", offline: { madeAt: later(-1) }, happenedAt: later(-1.2) },
      k = key(),
      // Naresh P of the stores holds no other right of Safety than to report.
      x = report("naresh.p", body, k),
      row = inc(x.reference);
    assert.deepEqual([x.kind, x.state, x.offline, x.metres, x.permit, x.workItem, x.people], ["FIRST_AID", "REPORTED", true, 0, "PTW-0311", "WI-0101", "visitor of the client"]);
    assert.deepEqual([x.workers.map((w) => w.code), x.party, row.made_at], [["BHV-W-101"], "Bhavani Constructions", later(-1)]);
    assert.equal(one("SELECT count(*) n FROM core_record_files WHERE entity_type='hse_incidents' AND entity_id=?", x.id).n, 1);
    fails(() => call(getIncident, "naresh.p", {}, { id: x.id }), 403);
    // Near misses and first aid go to the Safety Engineer and the Construction Manager.
    assert.deepEqual([x.told, told(x.id)], [["Anil R", "Rafi K", "Ramya D"], ["anil.r", "rafi.k", "ramya.d"]]);
    fails(() => report("naresh.p", { type: "NEAR_MISS", kind: "LTI" }), 422, "Choose what happened");
    fails(() => report("naresh.p", { happenedAt: later(1) }), 422, "Check the time");
    fails(() => report("naresh.p", { projectId: bridge }), 403);
    // Who takes it up ends the alerts.
    step(classify, "anil.r", x.id);
    assert.deepEqual(told(x.id), []);
  });
  const raju = await as("raju.b"),
    k = key(),
    body = { projectId: lake, type: "NEAR_MISS", happenedAt: later(-0.1), words: "Sent twice", location: edge },
    before = one("SELECT count(*) n FROM hse_incidents").n,
    a = await raju("hse/incidents", "POST", body, 201, k),
    b = await raju("hse/incidents", "POST", body, 201, k);
  assert.deepEqual([a.id, one("SELECT count(*) n FROM hse_incidents").n - before], [b.id, 1]);
  const lakshmi = await as("lakshmi.v");
  await lakshmi("hse/incidents", "POST", body, 403);
  await lakshmi("hse/incidents/stats", "GET", undefined, 403);
  // It is a topic for the toolbox talk of the next morning.
  undone(() => {
    now("2026-12-19T02:00:00Z");
    assert.ok(call(suggestTopic, "anil.r", { projectId: lake }).rows.some((r) => r.source === "INCIDENT" && r.reference === a.reference));
  });
});

test("who is told follows from how bad it is, and a worse word tells more people", () => {
  undone(() => {
    const logins = (kind, type = "INJURY") => told(report("raju.b", { type, kind }).id);
    assert.deepEqual(logins("NEAR_MISS", "NEAR_MISS"), ["anil.r", "rafi.k", "ramya.d"]);
    assert.deepEqual(logins("DAMAGE", "DAMAGE"), ["anil.r", "rafi.k", "ramya.d"]);
    assert.deepEqual(logins("MEDICAL"), ["anil.r", "naveen.t", "rafi.k", "ramesh.p", "ramya.d"]);
    assert.deepEqual(logins("DANGEROUS", "FIRE"), ["anil.r", "naveen.t", "rafi.k", "ramesh.p", "ramya.d"]);
    const first = report("raju.b", { type: "INJURY" }),
      few = told(first.id);
    step(classify, "anil.r", first.id, { kind: "LTI" });
    const more = told(first.id);
    assert.ok(more.length > few.length && ["mahesh.r", "naveen.t", "ramesh.p"].every((who) => more.includes(who)), more.join());
    assert.ok(one("SELECT count(*) n FROM ui_work_items w JOIN iam_assignments a ON a.user_id=w.user_id AND a.role_code='DIR' WHERE w.id LIKE 'hse-incident:'||?||':%'", first.id).n > 0, "the director");
  });
});

test("a lost-time injury stops the place: permits, requests and the gate, until the Safety Manager lifts it", () => {
  undone(() => {
    const wi = item("WI-0101").id,
      gate = () => call(getGate, "raju.b", { projectId: lake, workItemId: wi }),
      waiting = ask("raju.b", { workItemId: wi, from: later(20), to: later(26), workerIds: [worker("BHV-W-101")] }),
      words = (ref) => `Work stands still here after ${ref}. The Safety Manager lifts the stop`;
    assert.equal(gate().pass, true);
    const x = report("kiran.j", { type: "INJURY", kind: "LTI", location: "Tower B · Slab 14", words: "Fall from the edge" }),
      stop = words(x.reference);
    assert.deepEqual([x.stopped, x.permitsStopped.map((p) => p.reference), permit("PTW-0311").state], [true, ["PTW-0311"], "SUSPENDED"]);
    assert.deepEqual([gate().pass, gate().words], [false, stop]);
    const before = gates("REQUEST");
    fails(() => ask("raju.b", { type: "WAH", title: "Edge rail", location: edge, wbsCode: lake + ".04.002", activityId: item("WI-0101").activity_id, from: later(30), to: later(34), workerIds: [worker("BHV-W-101")] }), 422, stop);
    assert.equal(gates("REQUEST") - before, 1);
    // The one that waited is not issued either.
    const p = one("SELECT * FROM hse_permits WHERE id=?", waiting.id);
    fails(() => call(issuePermit, "anil.r", { version: p.version, place: spot[lake], answers: Object.fromEntries(JSON.parse(p.lines_json).map((l) => [l.key, true])), photoIds: photos("anil.r", lake, 2) }, { id: p.id }), 409, stop);
    step(classify, "anil.r", x.id);
    // A milder word opens nothing.
    fails(() => step(classify, "anil.r", x.id, { kind: "NEAR_MISS" }), 409, "The Safety Manager lifts the stop first");
    fails(() => step(liftStop, "naveen.t", x.id, { note: "Seen" }), 422, "Write the cause first");
    step(investigate, "anil.r", x.id, { cause: "Rail taken off and not put back", lostDays: 4 });
    fails(() => step(liftStop, "anil.r", x.id, { note: "Seen" }), 403);
    fails(() => step(liftStop, "naveen.t", x.id, { note: "Seen", offline: { madeAt: later(-1) } }), 409);
    fails(() => step(sendClosure, "anil.r", x.id), 422, "The Safety Manager lifts the stop first");
    const done = step(liftStop, "naveen.t", x.id, { note: "Rail back in place, seen at the edge" });
    assert.deepEqual([done.stopped, done.liftedBy, told(x.id)], [false, "Naveen T", []]);
    // The permit itself needs its fresh checks before the gate passes.
    assert.equal(gate().pass, false);
    call(resumePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 2) }, { id: permit("PTW-0311").id });
    assert.equal(gate().pass, true);
  });
});

test("the forms and days of a state are data of the Safety Manager, and nothing stands in the code", () => {
  undone(() => {
    assert.equal(call(getRules, "naveen.t", { projectId: "all" }).rules.length, 0);
    const rule = { state: "TS", form: "Notice of an accident", law: "To be confirmed by the legal adviser", goesTo: "Labour office", kinds: ["MEDICAL", "LTI"], withinDays: 2 };
    fails(() => call(saveRule, "anil.r", rule), 403);
    fails(() => call(saveRule, "naveen.t", { ...rule, state: "XX" }), 422, "Choose the state");
    const saved = call(saveRule, "naveen.t", rule);
    call(saveRule, "naveen.t", { ...rule, state: "AP", form: "Another state" });
    const x = report("raju.b", { type: "INJURY", kind: "MEDICAL" }),
      taken = step(classify, "anil.r", x.id);
    assert.deepEqual(taken.statutory.map((p) => [p.form, p.dueOn, p.sentOn, p.late]), [["Notice of an accident", "2026-12-20", null, false]]);
    // Taken up again it stands there once; a first aid asks for nothing.
    assert.equal(step(classify, "anil.r", x.id).statutory.length, 1);
    assert.equal(step(classify, "anil.r", report("raju.b", { type: "INJURY" }).id).statutory.length, 0);
    const [file] = photos("anil.r", lake, 1),
      sent = step(investigate, "anil.r", x.id, { statutory: [{ ...taken.statutory[0], sentOn: "2026-12-18", ackNo: "LO/77", fileId: file }], insuranceClaim: "CLM-9", insurer: "Demo insurer", insurancePaise: 1200000 });
    assert.deepEqual([sent.statutory[0].ruleId, sent.statutory[0].ackNo, !!sent.statutory[0].file, sent.insuranceClaim, sent.insurancePaise], [saved.id, "LO/77", true, "CLM-9", undefined]);
    assert.equal(call(getIncident, "naveen.t", {}, { id: x.id }).insurancePaise, 1200000);
    // Saved once more the file stays, and no claim stands in the books.
    assert.equal(!!step(investigate, "anil.r", x.id, { statutory: sent.statutory.map(({ file: _, late: __, ...p }) => p) }).statutory[0].file, true);
    assert.equal(one("SELECT count(*) n FROM core_posting_queue WHERE doc_id=?", x.id).n, 0);
    call(saveRule, "naveen.t", { version: saved.version, remove: true }, { id: saved.id });
    assert.equal(call(getRules, "naveen.t", { projectId: "all" }).rules.length, 1);
  });
});

test("the investigation with five whys, times and statements; the closure waits for its actions, and the cost posts once", () => {
  undone(() => {
    const x = report("raju.b", { type: "INJURY", kind: "MEDICAL" }),
      look = (more) => step(investigate, "anil.r", x.id, more);
    fails(() => look({ cause: "Too early" }), 409, "Take up this incident first");
    step(classify, "anil.r", x.id);
    fails(() => look({ whys: ["1", "2", "3", "4", "5", "6"] }), 422, "Write five whys at most");
    const d = look({
      whys: ["He slipped", "The deck was wet"],
      timeline: [{ at: later(-0.1), words: "First aid given" }, { at: later(-0.2), words: "He fell" }],
      statements: [{ who: "Raju B", words: "The deck was washed at nine" }],
      cause: "Wet deck",
      lesson: "Dry the deck before work",
      costs: { MEDICAL: 250000, COMPENSATION: 50000 },
      wbsCode: lake + ".04.002",
    });
    assert.deepEqual([d.timeline.map((t) => t.words), d.whys.length, d.statements[0].who], [["He fell", "First aid given"], 2, "Raju B"]);
    const add = (more) => call(addAction, "anil.r", { words: "Mats at the stair", ownerId: "CLS:raju.b", dueOn: "2026-12-19", ...more }, { id: x.id }).actions;
    fails(() => add({ kind: "OTHER" }), 422, "Choose the kind of action");
    add({ kind: "PREVENTIVE" });
    fails(() => step(sendClosure, "anil.r", x.id), 422, "Every action must be done first");
    undone(() => {
      now("2026-12-20T05:00:00Z");
      assert.deepEqual([call(listIncidents, "anil.r", { projectId: lake, list: "overdue" }).rows.map((r) => r.id), call(getIncident, "anil.r", {}, { id: x.id }).actions[0].late], [[x.id], true]);
    });
    call(finishAction, "raju.b", { note: "Laid at both stairs" }, { id: call(getIncident, "raju.b", {}, { id: x.id }).actions[0].id });
    const sent = call(sendClosure, "anil.r", {}, { id: x.id });
    assert.deepEqual(sent.waitingWith, ["Naveen T"]);
    const posted = () => all("SELECT event_name,amount_paise,wbs_code FROM core_posting_queue WHERE doc_id=?", x.id);
    call(decideClosure, "naveen.t", { action: "approve" }, { id: x.id });
    assert.deepEqual(posted(), []);
    const end = call(decideClosure, "ramesh.p", { action: "approve" }, { id: x.id });
    assert.deepEqual([end.state, end.postedPaise, posted()], ["CLOSED", 300000, [["hse.post.incident_cost", 300000, lake + ".04.002"]]]);
    fails(() => call(decideClosure, "ramesh.p", { action: "approve" }, { id: x.id }), 409);
    assert.equal(posted().length, 1);
  });
});

test("charged back to the party: a clause, the decision of the Project Manager, and one draft debit note", () => {
  undone(() => {
    const x = report("raju.b", { type: "DAMAGE" }),
      back = (more = {}) => step(askBackcharge, "anil.r", x.id, { amountPaise: 80000, clause: "Clause 14 of the work order", ...more });
    step(classify, "anil.r", x.id);
    step(investigate, "anil.r", x.id, { cause: "Load let go", costs: { DAMAGE: 90000 }, wbsCode: lake + ".04.002" });
    fails(() => back({ amountPaise: 95000 }), 422, "Not more than the cost of the incident");
    fails(() => back({ clause: "" }), 422, "Name the clause of the contract");
    assert.equal(back().back.word, "Waiting for the Project Manager");
    fails(() => step(sendClosure, "anil.r", x.id), 422, "The Project Manager decides on the back-charge first");
    fails(() => step(investigate, "anil.r", x.id, { costs: { DAMAGE: 10000 } }), 409, "The cost is not lower than what is charged back");
    fails(() => step(decideBackcharge, "anil.r", x.id, { action: "approve" }), 403);
    fails(() => step(decideBackcharge, "ramesh.p", x.id, { action: "reject" }), 422, "Give a reason");
    undone(() => assert.equal(step(decideBackcharge, "ramesh.p", x.id, { action: "reject", comment: "Our own sling" }).back.state, "REFUSED"));
    const d = step(decideBackcharge, "ramesh.p", x.id, { action: "approve" }),
      notes = all("SELECT reference,state,amount_paise,kind FROM ctr_debit_notes WHERE source_type='INCIDENT' AND source_id=?", x.id);
    assert.deepEqual([d.back.state, notes.length, notes[0].slice(1), d.back.debitNote], ["APPROVED", 1, ["DRAFT", 80000, "OTHER"], notes[0][0]]);
    fails(() => step(decideBackcharge, "ramesh.p", x.id, { action: "approve" }), 409);
  });
});

test("the figures: man-hours of the muster and of the daily labour, each day once, rates, near misses and safe man-hours", () => {
  undone(() => {
    const paper = (project, day, headcount, ot) => {
        const id = key(), base = [project, "2026-12-18", "test", "2026-12-18", "test"];
        db.prepare("INSERT INTO site_daily_labour(id,company_id,project_id,created_at,created_by,updated_at,updated_by,reference,day,state) VALUES(?,(SELECT company_id FROM proj_projects LIMIT 1),?,?,?,?,?,?,?,'APPROVED')").run(id, ...base, "DL-T-" + day, day);
        db.prepare("INSERT INTO site_daily_labour_lines(id,company_id,project_id,created_at,created_by,updated_at,updated_by,labour_id,position,category,trade,headcount,man_days_milli,ot_hours_milli) VALUES(?,(SELECT company_id FROM proj_projects LIMIT 1),?,?,?,?,?,?,1,'OWN_GANG','Mason',?,?,?)").run(key(), ...base, id, headcount, headcount * 1000, ot);
      },
      g = scope(lake),
      hours = (from, to) => manHours(g, from, to),
      had = hours("2026-12-01", "2026-12-18").milli,
      free = one("SELECT count(*) n FROM site_daily_labour WHERE project_id=? AND day IN ('2026-11-29','2026-12-13')", lake).n;
    assert.equal(free, 0);
    paper(lake, "2026-12-13", 10, 4000);
    assert.equal(hours("2026-12-01", "2026-12-18").milli - had, 84000);
    // A day of the muster does not count twice, and a muster that is only partly inside is told.
    paper(lake, "2026-11-29", 10, 0);
    assert.deepEqual(hours("2026-11-01", "2026-11-30"), { milli: 0, partly: true });
    assert.equal(hours("2026-08-01", "2026-11-30").milli, 373560000);
    assert.deepEqual(safeHours(g), { milli: 373560000 + had + 84000, since: "2026-08-02" });
    fails(() => call(saveHours, "naveen.t", { projectId: lake, from: "2026-11-30", to: "2026-12-02", hoursMilli: 1000, source: "Muster" }), 409, "These days are entered already");
    fails(() => call(saveHours, "anil.r", { projectId: lake, from: "2026-07-01", to: "2026-07-31", hoursMilli: 1000, source: "Muster" }), 403);
    const s = call(incidentStats, "naveen.t", { projectId: "all" }),
      site = (code) => s.sites.find((x) => x.code === code);
    assert.deepEqual([lake, bridge].map((c) => [site(c).month.lost, site(c).month.firstAid, site(c).month.near]), [[0, 1, 2 + one("SELECT count(*) n FROM hse_incidents WHERE words='Sent twice'").n], [0, 0, 1]]);
    assert.deepEqual([s.all.ltifr, s.all.trir, s.all.injuries], [0, 0, 1]);
    // One lost-time injury of five days: the count of the safe hours begins again after it.
    const x = report("kiran.j", { type: "INJURY", kind: "LTI" });
    step(classify, "anil.r", x.id);
    step(investigate, "anil.r", x.id, { lostDays: 5 });
    const after = call(incidentStats, "naveen.t", { projectId: lake });
    assert.deepEqual([after.sites[0].safeHours, after.sites[0].since], [0, "2026-12-18"]);
    // 1 for a million hours, 1 for 200,000 hours and 5 days for a million hours, in hundredths.
    assert.deepEqual(ratesOf([{ hours: 400000000, lost: 1, recordable: 1, lostDays: 5, near: 2, injuries: 1 }]), { hours: 400000000, ltifr: 250, trir: 50, severity: 1250, near: 2, injuries: 1 });
    assert.equal(ratesOf([{ hours: 0, lost: 1, recordable: 1, lostDays: 0, near: 0, injuries: 1 }]).ltifr, null);
  });
});

test("the form of the phone, and a report stays in its own project", async () => {
  const form = call(incidentForm, "raju.b", { projectId: lake });
  assert.ok(form.places.includes(edge) && form.parties.some((p) => p.reference === "WOP-0001"));
  const kiran = await as("kiran.j");
  await kiran("hse/incidents/" + inc("INC-0062").id, "GET", undefined, 404);
  await kiran("hse/incidents?projectId=" + bridge, "GET", undefined, 403);
  await kiran("hse/incidents/" + inc("INC-0063").id + "/investigation", "POST", { version: 1 }, 403);
  await kiran("hse/incidents/" + inc("INC-0063").id + "/lift", "POST", { version: 1 }, 403);
  const all2 = await kiran("hse/incidents?projectId=all");
  assert.ok(all2.rows.every((r) => r.projectId === lake));
});
