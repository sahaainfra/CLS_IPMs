import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk, seedHseRows } from "../seeds/demo/hse.js";
import { seedHseBudget } from "../seeds/demo/hseMoney.js";
import { seedHsePenaltyRows } from "../seeds/demo/hsePenalties.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { withBudget, budgetScope } from "../src/server/modules/bud/service.js";
import { safetyBudget } from "../src/server/modules/hse/budget.js";
import { checklistSettings, decideChange, requestChange } from "../src/server/modules/hse/checklistSettings.js";
import { listScaffolds } from "../src/server/modules/hse/checks.js";
import { inspectScaffold } from "../src/server/modules/hse/inspections.js";
import { scaffoldRows } from "../seeds/demo/hseChecks.js";
import { closeFinding, decidePassOn, listClientPenalties, listInspections, recordInspection, replyFinding, saveClause } from "../src/server/modules/hse/client.js";
import { addAction, classify, decideClosure, finishAction, investigate, liftStop, reportIncident, sendClosure } from "../src/server/modules/hse/incidents.js";
import { optionOf, putSettings } from "../src/server/modules/hse/options.js";
import { gateLog, getGate } from "../src/server/modules/hse/permitGate.js";
import { addGasTest, authorisePermit, checkPermit, closePermit, decideExtension, extendPermit, getPermit, handBack, issuePermit, listPermits, refusePermit, requestPermit, resumePermit, suspendPermit } from "../src/server/modules/hse/permits.js";
import { decideRules, requestRules } from "../src/server/modules/hse/penaltyRules.js";
import { listPenalties } from "../src/server/modules/hse/penaltyMonth.js";
import { permitDraft } from "../src/server/modules/hse/permitWork.js";
import { saveRule } from "../src/server/modules/hse/permitTypes.js";
import { createHira, createJsa, decideHira, sendHira } from "../src/server/modules/hse/risk.js";
import { hseRoutes } from "../src/server/modules/hse/routes.js";
import { hseScope, nextNumber } from "../src/server/modules/hse/service.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { actionDone, closeObservation, decidePenalty, getObservation, proposePenalty, raiseObservation } from "../src/server/modules/hse/violations.js";
import { addCertificate, addInduction, addMedical, getWorker, saveWorker, setWorkerState } from "../src/server/modules/hse/workers.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { actOnItem } from "../src/server/modules/site/workItems.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { migrateDown, openDatabase } from "../src/server/platform/db/index.js";
import { alwaysOn, hseOptions } from "../src/shared/hse.js";
import { fits } from "../src/shared/optionKinds.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  tc2 = "CLS:LVR-A:machine:TC-2",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  permit = (reference) => one("SELECT * FROM hse_permits WHERE reference=?", reference),
  seen = (reference) => one("SELECT * FROM hse_observations WHERE reference=?", reference),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  worker = (code) => one("SELECT id FROM hse_workers WHERE code=?", code).id,
  gates = () => one("SELECT count(*) n FROM hse_gate_log").n,
  // A refused call leaves nothing behind but its row in the log, as over HTTP.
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
    error.afterRollback?.();
  },
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  // A test that changes the demo takes it back.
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
let desk, shot = 0;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "hse-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  crew = () => all("SELECT id FROM hse_workers WHERE code LIKE 'BHV-W-10%'").flat(),
  ask = (who, more = {}, k = key()) =>
    call(requestPermit, who, { projectId: lake, type: "GEN", title: "Cleaning of the ramp", location: "Ramp", from: later(3), to: later(7), workerIds: crew(), ...more }, undefined, k),
  issue = (who, id, more = {}) => {
    const p = one("SELECT * FROM hse_permits WHERE id=?", id);
    return call(issuePermit, who, {
      version: p.version,
      place: spot[p.project_id],
      answers: Object.fromEntries(JSON.parse(p.lines_json).map((l) => [l.key, true])),
      photoIds: photos(who, p.project_id, 2),
      ...more,
    }, { id });
  },
  option = (projectId, name, value) =>
    call(putSettings, projectId === lake ? "ramesh.p" : projectId ? "venkat.s" : "mahesh.r", { key: name, projectId, value, reason: "For this test" }),
  day = (who, project) =>
    Object.fromEntries(myDay(deps, actor(who), project).sections.filter((s) => s.code.startsWith("hse")).map((s) => [s.title, s.rows.map((r) => [r.title, r.detail, r.link])]));
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => {
  now("2026-12-18T05:10:00Z");
  desk = hseDesk(db, { mode: "test", demo: true });
});

test("the demo story on 18 Dec 2026", () => {
  assert.deepEqual(
    all("SELECT u.name,a.role_code,a.project_id FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id WHERE a.role_code IN ('HSEE','HSEMGR','CLIENTHSE') ORDER BY 1,3"),
    [
      ["Anil R", "HSEE", lake], ["Farhan S", "HSEE", bridge], ["Kavya P", "CLIENTHSE", bridge],
      ["Naveen T", "HSEMGR", lake], ["Naveen T", "HSEMGR", bridge],
      ["Rafi K", "HSEE", lake], ["Rafi K", "HSEE", bridge], ["Spectrum Safety", "CLIENTHSE", lake],
    ],
  );
  const list = (project) =>
    Object.fromEntries(call(listPermits, project === lake ? "ramesh.p" : "venkat.s", { projectId: project }).rows.map((p) => [p.reference, [p.stateWord, p.waitingWith.join()]]));
  assert.deepEqual(list(lake), {
    "PTW-0311": ["Active", ""],
    "PTW-0312": ["Waiting for authorisation", "Ramya D"],
    "PTW-0309": ["Closed", ""],
  });
  assert.deepEqual(list(bridge), {
    "PTW-0208": ["Active", ""],
    "PTW-0209": ["Refused", ""],
    "PTW-0210": ["Waiting to be issued", "Farhan S"],
    "PTW-0205": ["Expired, not closed", ""],
  });
  const slab = call(getPermit, "ramya.d", {}, { id: permit("PTW-0311").id });
  assert.deepEqual(
    [slab.workers.length, slab.refusedWorkers.map((w) => [w.code, w.reason]), slab.requestedBy, slab.issuedBy, slab.authorisedBy, slab.party],
    [22, ["BHV-W-114", "BHV-W-121"].map((c) => [c, "Height training ended on 12 Dec 2026"]), "Raju B", "Anil R", "Ramya D", "Bhavani Constructions"],
  );
  assert.equal(permit("PTW-0209").refused_reason, "Fire extinguisher at the cage yard expired 30 Nov; welding screen missing");
  // Work held for want of a permit: the welding of the cage alone.
  const held = (project) => all("SELECT DISTINCT i.reference FROM hse_gate_log l JOIN site_work_items i ON i.id=l.work_item_id WHERE l.gate='WORK' AND l.project_id=?", project).flat();
  assert.deepEqual([held(lake), held(bridge)], [[], ["WI-0207"]]);
  const page = (who, reference) => call(getObservation, who, {}, { id: seen(reference).id }),
    row = (who, reference) => { const o = page(who, reference); return [o.stateWord, o.late, o.lateDays, o.escalated, o.party, o.instanceNo]; };
  assert.deepEqual(
    [row("anil.r", "OBS-0451"), row("anil.r", "OBS-0452"), row("farhan.s", "OBS-0447"), row("farhan.s", "OBS-0453"), row("farhan.s", "OBS-0446")],
    [
      ["Closed", false, 0, false, "Bhavani Constructions", 1],
      ["Action done, to verify", false, 0, false, "Bhavani Constructions", 1],
      ["Closed", false, 0, false, "Krishna Piling", 2],
      ["Open", false, 0, false, "Krishna Piling", 1],
      ["Open", true, 1, true, null, null],
    ],
  );
  assert.deepEqual([page("anil.r", "OBS-0451").penalty.working.amountPaise, page("farhan.s", "OBS-0447").penalty.working.amountPaise], [1000000, 200000]);
  assert.equal(seen("OBS-0452").due_at, "2026-12-18T10:45:00.000Z");
  assert.deepEqual(
    all("SELECT reference,kind,state FROM hse_incidents ORDER BY 1"),
    [["INC-0059", "NEAR_MISS", "CLOSED"], ["INC-0061", "FIRST_AID", "CLOSED"], ["INC-0062", "NEAR_MISS", "REPORTED"], ["INC-0063", "NEAR_MISS", "INVESTIGATING"]],
  );
  const findings = (who, project) => call(listInspections, who, { projectId: project }).rows.map((i) => [i.reference, i.findings.length, i.open, i.findings.at(-1).dueOn]);
  assert.deepEqual([findings("naveen.t", lake), findings("naveen.t", bridge)], [[["CSI-0007", 4, 1, "2026-12-19"]], [["CSI-0009", 3, 1, "2026-12-20"]]]);
  const [csp] = call(listClientPenalties, "ramesh.p", { projectId: lake }).rows;
  assert.deepEqual([csp.reference, csp.amountPaise, csp.stateWord, csp.waitingWith, csp.party], ["CSP-0001", 1000000, "Accepted", ["Ramesh P"], "Bhavani Constructions"]);
  const tags = call(listScaffolds, "anil.r", { projectId: lake }).rows;
  assert.deepEqual([tags.filter((x) => x.green).length, tags.find((x) => !x.green).tag, tags.find((x) => !x.green).why], [5, "SCF-L-04", "The inspection was due on 17 Dec 2026"]);
  assert.deepEqual(all("SELECT reference,present_count,topic FROM hse_toolbox_talks ORDER BY 1"), [["TBT-0236", 58, "Working near excavations"], ["TBT-0418", 118, "Edge protection"]]);
  assert.deepEqual(all("SELECT code,risk FROM hse_permit_types ORDER BY 1").map(([c, r]) => c + r[0]).join(" "), "CSEH ELEH EXCH GENN HOTH LFTH WAHH");
  // A second run adds nothing.
  assert.equal(seedHseRows(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedHseRows(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});

test("numbers have four digits and count for the company", () => {
  undone(() => {
    db.exec("SAVEPOINT n");
    const at = (project, who, prefix, k = key()) => nextNumber(hseScope(deps, actor(who), project, "hse.observation.view", "ff.hse.p2101"), prefix, k),
      again = key();
    assert.deepEqual(
      [at(lake, "kiran.j", "PTW", again), at(bridge, "gopal.k", "PTW"), at(lake, "anil.r", "OBS"), at(bridge, "mahender.g", "INC"), at(lake, "anil.r", "HIRA"), at(lake, "raju.b", "JSA"), at(lake, "anil.r", "TBT"), at(lake, "naveen.t", "CSI"), at(lake, "naveen.t", "CSP")],
      ["PTW-0313", "PTW-0314", "OBS-0454", "INC-0064", "HIRA-0034", "JSA-0205", "TBT-0419", "CSI-0010", "CSP-0002"],
    );
    assert.equal(at(lake, "kiran.j", "PTW", again), "PTW-0313");
    fails(() => at(lake, "anil.r", "PTW"), 403);
    db.exec("RELEASE n");
  });
});

test("the options: thirty, with their first values, a value of a project, and who may change them", async () => {
  assert.equal(hseOptions.length, 30);
  for (const o of hseOptions) assert.ok(fits(o, o.standard), o.key);
  const s = { all: (sql, ...args) => db.prepare(sql).all(...args), c: "CLS" };
  // Penalties are off for a new company, and on for the demo company and both projects.
  assert.equal(hseOptions.find((o) => o.key === "hse.opt.penalties").standard, false);
  assert.deepEqual([lake, bridge].map((p) => optionOf(s, p, "hse.opt.penalties")), [true, true]);
  assert.equal(optionOf({ ...s, c: "NEW" }, lake, "hse.opt.penalties"), false);
  const pm = await as("ramesh.p"), se = await as("kiran.j"), pd = await as("mahesh.r"),
    body = { key: "hse.opt.permit_notice_hours", projectId: lake, value: 3, reason: "Two shifts a day" },
    refusedRows = () => one("SELECT count(*) n FROM core_audit WHERE entity='hse_options' AND json_extract(after_json,'$.event')='refused'").n,
    settings = await pm("hse/settings?projectId=" + lake);
  assert.deepEqual([settings.options.length, settings.always.length, settings.canChangeCompany], [30, alwaysOn.length, false]);
  const before = refusedRows();
  await se("hse/settings?projectId=" + lake, "GET", undefined, 403);
  await se("hse/settings", "PUT", body, 403);
  await pm("hse/settings", "PUT", { ...body, projectId: bridge }, 403);
  await pm("hse/settings", "PUT", { ...body, projectId: null }, 403);
  assert.equal(refusedRows() - before, 3);
  for (const [name, value] of [["hse.opt.high_risk_types", ["XYZ"]], ["hse.opt.scaffold_tags", { on: true, days: 0 }], ["hse.opt.portal_digest", { on: true, morning: "7", evening: "17:30" }], ["hse.opt.sub_prequal", { on: true, pass: 101 }]])
    await pm("hse/settings", "PUT", { key: name, projectId: lake, value, reason: "Wrong value" }, 422);
  await pm("hse/settings", "PUT", { ...body, reason: "no" }, 422);
  const saved = await pm("hse/settings", "PUT", body);
  assert.deepEqual([saved.changes[0].to, saved.changes[0].reason, saved.changes[0].by], [3, "Two shifts a day", "Ramesh P"]);
  assert.equal(optionOf(s, bridge, body.key), 2);
  await pm("hse/settings", "PUT", { ...body, value: null });
  assert.equal((await pd("hse/settings")).canChangeCompany, true);
});

test("a permit is asked, issued at the place, authorised, handed back and closed", () => {
  undone(() => {
    // The type is of high risk: HIRA and JSA first.
    fails(() => ask("raju.b", { type: "WAH", location: "Podium", wbsCode: lake + ".05" }), 422, "Approve the HIRA of this activity first");
    const draft = call(permitDraft, "raju.b", { projectId: lake, workItemId: item("WI-0101").id });
    assert.deepEqual([draft.types, draft.location, draft.workOrder, draft.hira, draft.jsa], [["WAH"], "Tower B, slab 14", "WOP-0001", "HIRA-0021", "JSA-0204"]);
    const wah = { type: "WAH", workItemId: item("WI-0101").id, scaffoldTags: ["SCF-L-01"], from: later(3), to: later(8) };
    fails(() => ask("raju.b", { ...wah, from: later(1) }), 422, "Give 2 hours of notice, or say why it is urgent");
    fails(() => ask("raju.b", { ...wah, to: later(20) }), 422, "A permit of this type runs 12 hours at most");
    fails(() => ask("raju.b", { ...wah, scaffoldTags: ["SCF-L-04"] }), 422, "Scaffold SCF-L-04 has a red tag");
    fails(() => ask("raju.b", { ...wah, workerIds: [worker("CLS-W-001")] }), 422, "Name only workers of this subcontractor");
    fails(() => ask("raju.b", { ...wah, workerIds: [worker("BHV-W-114")] }), 422, "BHV-W-114: Height training ended on 12 Dec 2026");
    fails(() => ask("raju.b", { ...wah, issuerId: "CLS:farhan.s" }), 422, "Choose a person of this project");
    fails(() => ask("anil.r", wah), 403);
    fails(() => ask("gopal.k", wah), 403);
    const p = ask("raju.b", { ...wah, issuerId: "CLS:anil.r", workerIds: [worker("BHV-W-101"), worker("BHV-W-121")] });
    assert.deepEqual([p.reference, p.stateWord, p.workers.length, p.refusedWorkers[0].code, p.waitingWith], ["PTW-0313", "Waiting to be issued", 1, "BHV-W-121", ["Anil R"]]);
    // Issued only on its page, by the person it is with, with every line and photo.
    const task = one("SELECT t.id FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id WHERE w.doc_id=? AND t.action IS NULL", p.id);
    fails(() => workflow(deps).transition(actor("anil.r"), task.id, "act", { action: "approve" }, key()), 409, "Issue this permit on its own page");
    fails(() => issue("rafi.k", p.id), 403, "This permit is with another Safety Engineer");
    fails(() => issue("anil.r", p.id, { place: undefined }), 422, "Switch on the location of the phone");
    fails(() => issue("anil.r", p.id, { place: { lat: 17.45, lng: 78.48 } }), 422, "You are 5.6 km from the site");
    fails(() => issue("anil.r", p.id, { answers: { HARNESS: true } }), 422, "Answer every line of the checklist first");
    fails(() => issue("anil.r", p.id, { answers: { HARNESS: true, EDGE: false, ACCESS: true, BELOW: true } }), 422, "A line that must be in place is not: Edge protection in place");
    fails(() => issue("anil.r", p.id, { photoIds: [] }), 422, "Add at least 2 photos");
    const issued = issue("anil.r", p.id);
    assert.deepEqual([issued.stateWord, issued.waitingWith, issued.issuedBy], ["Waiting for authorisation", ["Ramya D"], "Anil R"]);
    fails(() => call(authorisePermit, "srikanth.m", { version: issued.version }, { id: p.id }), 404);
    fails(() => call(authorisePermit, "ramesh.p", { version: issued.version }, { id: p.id }), 403);
    // A worker whose paper ends before the decision is taken off then.
    const ok = call(authorisePermit, "ramya.d", { version: issued.version }, { id: p.id });
    assert.deepEqual([ok.stateWord, ok.authorisedBy], ["Approved, not started", "Ramya D"]);
    now(later(4));
    assert.equal(call(getPermit, "raju.b", {}, { id: p.id }).stateWord, "Active");
    fails(() => call(closePermit, "anil.r", { place: spot[lake] }, { id: p.id }), 409, "The supervisor has not handed this permit back");
    fails(() => call(handBack, "raju.b", { safe: true }, { id: p.id }), 422, "Say that the place is safe and the workers are out");
    fails(() => call(handBack, "kiran.j", { safe: true, crewOut: true }, { id: p.id }), 403, "The supervisor of the permit hands it back");
    call(handBack, "raju.b", { safe: true, crewOut: true, photoIds: photos("raju.b", lake, 1) }, { id: p.id });
    fails(() => call(closePermit, "anil.r", { place: spot[lake] }, { id: p.id }), 422, "Add at least 2 photos");
    const closed = call(closePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 1) }, { id: p.id });
    assert.deepEqual([closed.state, closed.closePhotoIds.length], ["CLOSED", 2]);
  });
});

test("a permit without high risk needs no second decision, and the option decides which types have it", () => {
  undone(() => {
    const p = ask("raju.b");
    assert.equal(p.highRisk, false);
    assert.equal(issue("anil.r", p.id).stateWord, "Approved, not started");
    option(lake, "hse.opt.high_risk_types", ["WAH"]);
    option(lake, "hse.opt.lifting_certificates", false);
    const lift = ask("kiran.j", { type: "LFT", workItemId: item("WI-0102").id, location: "Tower B hoist", machineIds: [tc2], workerIds: [worker("CLS-W-001")] });
    assert.equal(lift.highRisk, false);
    assert.equal(issue("anil.r", lift.id).stateWord, "Approved, not started");
  });
});

test("the crane needs its load test and inspection, conflicts and old permits stop a new one", () => {
  undone(() => {
    const lift = { type: "LFT", workItemId: item("WI-0102").id, machineIds: [tc2], workerIds: [worker("CLS-W-001")] };
    fails(() => ask("kiran.j", { ...lift, machineIds: [] }), 422, "Name the crane");
    db.prepare("UPDATE plant_documents SET valid_to='2026-12-10' WHERE machine_id=? AND type='LOAD_TEST'").run(tc2);
    fails(() => ask("kiran.j", lift), 422, "TC-2: the load test ended on 10 Dec 2026");
    option(lake, "hse.opt.lifting_certificates", false);
    ask("kiran.j", lift);
  });
  undone(() => {
    // Hot work and a confined space at one place and time.
    const cage = { projectId: bridge, location: "Cage yard", activityId: item("WI-0207").activity_id, from: later(1), to: later(5), urgentReason: "Needed today" };
    call(addCertificate, "farhan.s", { kind: "CONFINED_SPACE", from: "2026-12-01", validTo: "2027-12-01" }, { id: worker("KRP-W-001") });
    fails(() => ask("gopal.k", { ...cage, type: "CSE", workerIds: [worker("KRP-W-001")] }), 422, "PTW-0210 is at the same place and time");
    ask("gopal.k", { ...cage, type: "CSE", location: "Bore pit P8", workerIds: [worker("KRP-W-001")] });
    // PTW-0205 was due back on 17 Dec, 20:00: its supervisor gets no new one there.
    const p6 = { projectId: bridge, location: "Pier P6", from: later(3), to: later(6), workerIds: [worker("CLS-W-221")] };
    fails(() => ask("mahender.g", p6), 422, "Hand back and close PTW-0205 first");
    ask("gopal.k", p6);
    call(handBack, "mahender.g", { safe: true, crewOut: true }, { id: permit("PTW-0205").id });
    fails(() => ask("mahender.g", p6), 422, "Hand back and close PTW-0205 first");
    call(closePermit, "farhan.s", { place: spot[bridge], photoIds: photos("farhan.s", bridge, 2) }, { id: permit("PTW-0205").id });
    ask("mahender.g", p6);
  });
});

test("a confined space needs a fresh gas test and the isolation, at every decision", () => {
  undone(() => {
    call(addCertificate, "farhan.s", { kind: "CONFINED_SPACE", from: "2026-12-01", validTo: "2027-12-01" }, { id: worker("KRP-W-001") });
    const p = ask("gopal.k", { projectId: bridge, type: "CSE", location: "Bore pit P8", activityId: item("WI-0207").activity_id, workerIds: [worker("KRP-W-001")] }),
      good = { o2: 20900, lel: 0, h2s: 0, co: 5000 },
      isolations = [{ point: "Pump panel", lock: "L-14" }];
    fails(() => issue("farhan.s", p.id), 409, "Enter the gas test");
    fails(() => issue("farhan.s", p.id, { gasTest: { ...good, o2: 19400 }, isolations }), 409, "The gas test is outside the limits");
    fails(() => issue("farhan.s", p.id, { gasTest: { ...good, at: later(-2) }, isolations }), 409, "The gas test is older than 60 minutes");
    fails(() => issue("farhan.s", p.id, { gasTest: { o2: 20900 }, isolations }), 422, "Enter every gas reading: LEL");
    fails(() => issue("farhan.s", p.id, { gasTest: good }), 409, "Enter the isolation with its lock number");
    const issued = issue("farhan.s", p.id, { gasTest: good, isolations });
    now(later(2));
    const approve = () => call(authorisePermit, "srikanth.m", { version: one("SELECT version FROM hse_permits WHERE id=?", p.id).version }, { id: issued.id });
    fails(approve, 409, "The gas test is older than 60 minutes");
    call(addGasTest, "farhan.s", good, { id: p.id });
    assert.equal(approve().state, "SCHEDULED");
    now(later(2));
    fails(() => call(handBack, "gopal.k", { safe: true, crewOut: true }, { id: p.id }), 422, "Say that the isolations are removed");
  });
});

test("the hard gate: no work of high risk without an active permit, whatever the options say", () => {
  undone(() => {
    const cage = item("WI-0207"),
      start = () => actOnItem(deps, { actor: actor("gopal.k"), params: { id: cage.id }, body: { action: "start", version: one("SELECT version FROM site_work_items WHERE id=?", cage.id).version } }),
      before = gates();
    fails(start, 409, "Held: no active permit for hot work");
    // No way round it: hold and resume, or block and unblock.
    actOnItem(deps, { actor: actor("gopal.k"), params: { id: cage.id }, body: { action: "hold", note: "Waiting", version: cage.version } });
    fails(() => actOnItem(deps, { actor: actor("gopal.k"), params: { id: cage.id }, body: { action: "resume", version: cage.version + 1 } }), 409, "Held: no active permit for hot work");
    assert.equal(gates() - before, 2);
    option(bridge, "hse.opt.permit_from_desk", false);
    fails(() => ask("gopal.k", { projectId: bridge, type: "HOT", workItemId: cage.id, workerIds: [worker("KRP-W-001")] }), 422, "Permits from the work desk are switched off");
    issue("farhan.s", permit("PTW-0210").id);
    const gate = () => call(getGate, "gopal.k", { projectId: bridge, workItemId: cage.id });
    assert.deepEqual([gate().pass, gate().missing], [false, ["HOT"]]);
    call(authorisePermit, "srikanth.m", { version: permit("PTW-0210").version }, { id: permit("PTW-0210").id });
    // Approved is not yet active: it starts at 11:00.
    assert.equal(gate().pass, false);
    now("2026-12-18T05:31:00Z");
    assert.deepEqual([gate().pass, gate().permits[0].reference], [true, "PTW-0210"]);
    const back = actOnItem(deps, { actor: actor("gopal.k"), params: { id: cage.id }, body: { action: "resume", version: one("SELECT version FROM site_work_items WHERE id=?", cage.id).version } });
    assert.equal(back.state, "WORKING");
    // It ends at its time.
    now("2026-12-18T12:30:00Z");
    assert.equal(gate().pass, false);
    const log = call(gateLog, "farhan.s", { projectId: bridge }).rows;
    assert.ok(log.some((r) => r.item === "WI-0207" && r.by === "Gopal K" && r.gate === "WORK"));
  });
});

test("suspended at once, and at work again only after fresh checks; more time goes through the approval steps", () => {
  undone(() => {
    const { id } = permit("PTW-0311");
    const longer = call(extendPermit, "raju.b", { to: later(9), reason: "Two bays left" }, { id });
    assert.equal(longer.extensions, 0);
    fails(() => call(extendPermit, "raju.b", { to: later(9), reason: "Again" }, { id }), 409, "More time is asked for already");
    fails(() => call(decideExtension, "ramya.d", { action: "approve" }, { id }), 403);
    call(decideExtension, "anil.r", { action: "approve" }, { id });
    assert.equal(permit("PTW-0311").valid_to, "2026-12-18T12:30:00.000Z");
    const more = call(decideExtension, "ramya.d", { action: "approve" }, { id });
    assert.deepEqual([more.extensions, more.to], [1, later(9)]);
    call(suspendPermit, "anil.r", { reason: "Strong wind" }, { id });
    assert.equal(call(getGate, "raju.b", { projectId: lake, workItemId: item("WI-0101").id }).pass, false);
    fails(() => call(resumePermit, "anil.r", { place: spot[lake] }, { id }), 422, "Add at least 2 photos");
    assert.equal(call(resumePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 2) }, { id }).stateWord, "Active");
  });
  undone(() => {
    // A lost-time injury stops the permits at the place until its cause is known.
    const inc = call(reportIncident, "kiran.j", { projectId: lake, kind: "LTI", happenedAt: later(-0.2), words: "Fall from the edge", location: "Tower B · Slab 14" });
    assert.deepEqual([inc.permit, permit("PTW-0311").state, permit("PTW-0311").suspended_reason], ["PTW-0311", "SUSPENDED", "INC-0064: Lost-time injury (LTI)"]);
    const again = () => call(resumePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 2) }, { id: permit("PTW-0311").id });
    fails(again, 409, "Investigate INC-0064 first");
    call(classify, "anil.r", { version: inc.version }, { id: inc.id });
    call(investigate, "anil.r", { version: inc.version + 1, cause: "Rail taken off and not put back", costPaise: 450000, wbsCode: lake + ".04.002" }, { id: inc.id });
    // The cause is known: now the Safety Manager lifts the stop, and nobody else (ERP-123).
    fails(again, 409, "Work stands still here after INC-0064. The Safety Manager lifts the stop");
    call(liftStop, "naveen.t", { version: inc.version + 2, note: "Rail back in place, seen at the edge" }, { id: inc.id });
    assert.equal(again().stateWord, "Active");
    // The closure: every action done, then three people, and the cost once.
    const x = call(addAction, "anil.r", { words: "Rail check at each shift", ownerId: "CLS:raju.b", dueOn: "2026-12-18" }, { id: inc.id });
    fails(() => call(sendClosure, "anil.r", {}, { id: inc.id }), 422, "Every action must be done first");
    fails(() => call(finishAction, "kiran.j", { note: "Done" }, { id: x.actions[0].id }), 403);
    call(finishAction, "raju.b", { note: "On the shift sheet" }, { id: x.actions[0].id });
    call(sendClosure, "anil.r", {}, { id: inc.id });
    fails(() => call(decideClosure, "anil.r", { action: "approve" }, { id: inc.id }), 403);
    for (const who of ["naveen.t", "ramesh.p", "mahesh.r"]) {
      assert.equal(one("SELECT state FROM hse_incidents WHERE id=?", inc.id).state, "CLOSURE_REVIEW");
      call(decideClosure, who, { action: "approve" }, { id: inc.id });
    }
    assert.equal(one("SELECT state FROM hse_incidents WHERE id=?", inc.id).state, "CLOSED");
    assert.deepEqual(all("SELECT event_name,amount_paise,wbs_code,cost_code FROM core_posting_queue WHERE doc_id=?", inc.id), [["hse.post.incident_cost", 450000, lake + ".04.002", "SOH-HSE"]]);
  });
});

test("every decision of the chain that waited without signal is refused, the entries are taken once", async () => {
  const offline = { madeAt: later(-1) },
    decisions = [
      ["issue", "anil.r"], ["authorise", "ramya.d"], ["refuse", "anil.r"], ["suspend", "anil.r"], ["resume", "anil.r"], ["extend", "raju.b"],
      ["extend/decide", "anil.r"], ["hand-back", "raju.b"], ["close", "anil.r"],
    ].map(([x, who]) => ["/hse/permits/:id/" + x, who, permit("PTW-0311").id]);
  const say = "Decisions are made online, as per the protocol",
    routes = new Map(hseRoutes.map(([method, path, , fn]) => [method + path, fn]));
  for (const [path, who, id] of [
    ...decisions,
    ["/hse/observations/:id/close", "anil.r", seen("OBS-0452").id],
    ["/hse/observations/:id/penalty", "anil.r", seen("OBS-0451").id],
    ["/hse/observations/:id/penalty/decide", "ramesh.p", seen("OBS-0451").id],
    ["/hse/incidents/:id/closure", "anil.r", one("SELECT id FROM hse_incidents WHERE reference='INC-0063'").id],
    ["/hse/incidents/:id/closure/decide", "ramesh.p", one("SELECT id FROM hse_incidents WHERE reference='INC-0063'").id],
    ["/hse/client-findings/:id/close", "naveen.t", one("SELECT id FROM hse_client_findings WHERE state='OPEN' AND project_id=?", lake).id],
    ["/hse/client-penalties/:id/back-to-back/decide", "ramesh.p", one("SELECT id FROM hse_client_penalties").id],
  ])
    fails(() => call(routes.get("post" + path), who, { offline, to: later(9), reason: "Without signal at the place" }, { id }), 409, say);
  // An entry of the phone: the same key twice makes one record.
  const raju = await as("raju.b"),
    entry = { projectId: lake, kind: "UNSAFE_CONDITION", severity: "MEDIUM", finding: "Loose sheet", location: "Ramp", place: spot[lake], offline },
    post = (k) => raju("hse/observations", "POST", entry, 201, k),
    count = () => one("SELECT count(*) n FROM hse_observations").n,
    before = count(), k = key();
  const [a, b] = [await post(k), await post(k)];
  assert.deepEqual([a.id, count() - before, a.offline, a.seenAt], [b.id, 1, true, offline.madeAt]);
  // The record changed meanwhile: both versions come back.
  await raju("hse/observations/" + a.id + "/action", "POST", { version: a.version, words: "Tied", photoIds: photos("raju.b", lake, 1) });
  const stale = { version: a.version, words: "Tied again", photoIds: [], offline };
  await raju("hse/observations/" + a.id + "/action", "POST", stale, 409);
  assert.throws(() => call(actionDone, "raju.b", stale, { id: a.id }), (e) => {
    assert.deepEqual([e.status, e.iamDetails.conflict.current.version, e.iamDetails.conflict.sent.words], [409, a.version + 1, "Tied again"]);
    return true;
  });
  const p = { projectId: lake, type: "GEN", title: "Cleaning", location: "Ramp", from: later(3), to: later(5), workerIds: crew(), offline },
    again = key(), number = async () => (await raju("hse/permits", "POST", p, 201, again)).reference;
  assert.equal(await number(), await number());
});

test("an observation is acted on by one and closed by another, and never later than its severity gives", () => {
  undone(() => {
    const id = seen("OBS-0452").id, version = () => seen("OBS-0452").version,
      base = { projectId: lake, kind: "UNSAFE_ACT", severity: "HIGH", finding: "No harness", location: "Tower B, slab 14", place: spot[lake] };
    fails(() => call(closeObservation, "kiran.j", { version: version() }, { id }), 403);
    fails(() => call(closeObservation, "farhan.s", { version: version() }, { id }), 404);
    assert.equal(call(closeObservation, "anil.r", { version: version(), result: "REOPEN", remark: "Toe board missing at one end" }, { id }).state, "OPEN");
    call(actionDone, "anil.r", { version: version(), words: "Toe board fixed", photoIds: photos("anil.r", lake, 1) }, { id });
    fails(() => call(closeObservation, "anil.r", { version: version() }, { id }), 403, "Another person verifies the action");
    assert.equal(call(closeObservation, "rafi.k", { version: version() }, { id }).state, "CLOSED");
    fails(() => call(raiseObservation, "anil.r", { ...base, dueAt: later(30) }), 422, "The time to act is not longer than the severity gives");
    fails(() => call(raiseObservation, "anil.r", { ...base, ruleCode: "R-02" }), 422, "A rule is broken by a subcontractor of this project");
    fails(() => call(raiseObservation, "anil.r", { ...base, place: { lat: 17.5, lng: 78.48 } }), 422);
    assert.equal(call(raiseObservation, "raju.b", { ...base, kind: "POSITIVE", severity: undefined }).state, "CLOSED");
    // Which time it is counts within the days of the option.
    const bhavani = one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id,
      again = () => call(raiseObservation, "anil.r", { ...base, workOrderId: bhavani, ruleCode: "R-01", persons: 1 });
    assert.deepEqual([again(), again(), again()].map((x) => [x.instanceNo, x.penalty.working.warning, x.penalty.working.amountPaise, x.penalty.working.reinduct]), [[1, true, 0, false], [2, false, 200000, false], [3, false, 500000, true]]);
    option(lake, "hse.opt.warning_stages", { on: true, days: 1 });
    advance(3 * 86400000);
    assert.equal(again().instanceNo, 1);
  });
});

test("a penalty goes to the party through the approval steps and makes one debit note", () => {
  undone(() => {
    // OBS-0451 has its penalty in the demo since ERP-122; this is the next one of its kind.
    const seenAgain = { projectId: lake, kind: "UNSAFE_ACT", severity: "HIGH", finding: "Two workers, harness not anchored", location: "Tower B, slab 14", place: spot[lake], workOrderId: one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id, ruleCode: "R-02", persons: 2 },
      { id, reference } = call(raiseObservation, "anil.r", seenAgain),
      notes = () => all("SELECT reference,kind,state,amount_paise FROM ctr_debit_notes WHERE source_id=?", id);
    fails(() => call(proposePenalty, "ramesh.p", {}, { id }), 403);
    fails(() => call(proposePenalty, "anil.r", { amountPaise: 1100000 }, { id }), 422, "The penalty is not higher than the schedule gives");
    fails(() => call(proposePenalty, "anil.r", { amountPaise: 900000 }, { id }), 422, "Give a reason");
    option(lake, "hse.opt.penalties", false);
    fails(() => call(proposePenalty, "anil.r", {}, { id }), 409, "Penalties are off for this project");
    assert.equal(call(listPenalties, "ramesh.p", { projectId: lake }).on, false);
    option(lake, "hse.opt.penalties", null);
    const x = call(proposePenalty, "anil.r", { amountPaise: 900000, reason: "One of the two had just come back" }, { id });
    assert.deepEqual([x.penalty.proposedPaise, x.penalty.waitingWith], [900000, ["Naveen T"]]);
    fails(() => call(decidePenalty, "ramesh.p", { action: "approve" }, { id }), 403);
    call(decidePenalty, "naveen.t", { action: "return", comment: "Both were at the edge" }, { id });
    assert.equal(seen(reference).penalty_state, "SENT_BACK");
    call(proposePenalty, "anil.r", { amountPaise: 1000000 }, { id });
    call(decidePenalty, "naveen.t", { action: "approve" }, { id });
    assert.deepEqual(notes(), []);
    const done = call(decidePenalty, "ramesh.p", { action: "approve" }, { id });
    assert.deepEqual([done.penalty.approvedPaise, done.penalty.state], [1000000, "APPROVED"]);
    assert.deepEqual(notes().map((n) => n.slice(1)), [["SAFETY_PENALTY", "DRAFT", 1000000]]);
    assert.equal(done.penalty.debitNote, notes()[0][0]);
    // A memo for Accounts that names the note: the recovery posts through it.
    assert.deepEqual(all("SELECT event_name,amount_paise FROM core_posting_queue WHERE doc_id=?", id), [["hse.post.penalty_recovery", 1000000]]);
    fails(() => call(proposePenalty, "anil.r", {}, { id }), 409, "This penalty is proposed already");
    // From one lakh the Project Director decides too, also after it was sent back.
    // A rule counts when the Project Director approved it (ERP-122).
    const change = call(requestRules, "naveen.t", { projectId: lake, scope: "COMPANY", reason: "For this test", rules: [{ code: "R-08", words: "Work under a hanging load", unit: "WORKER", firstPaise: 5000000, secondPaise: 5000000, thirdPaise: 5000000 }] });
    call(decideRules, "mahesh.r", { action: "approve" }, { id: change.id });
    const big = call(raiseObservation, "anil.r", { projectId: lake, kind: "UNSAFE_ACT", severity: "HIGH", finding: "Three men below the load", location: "Hoist", place: spot[lake], workOrderId: one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id, ruleCode: "R-08", persons: 3 });
    call(proposePenalty, "anil.r", { amountPaise: 5000000, reason: "First time" }, { id: big.id });
    call(decidePenalty, "naveen.t", { action: "return", comment: "All three count" }, { id: big.id });
    call(proposePenalty, "anil.r", { amountPaise: 15000000 }, { id: big.id });
    call(decidePenalty, "naveen.t", { action: "approve" }, { id: big.id });
    assert.deepEqual(call(decidePenalty, "ramesh.p", { action: "approve" }, { id: big.id }).penalty.waitingWith, ["Mahesh R"]);
  });
});

test("no field, screen or posting takes a penalty from a wage", () => {
  for (const [table] of all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'hse\\_%' ESCAPE '\\'"))
    for (const [, column] of all(`PRAGMA table_info(${table})`)) assert.doesNotMatch(column, /wage|salary|deduct/i, table);
  for (const dir of ["src/server/modules/hse/", "src/client/modules/hse/"])
    for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(dir + f, "utf8"), /hr_wages|pay_lines|pay_items|site_wage/, f);
  assert.ok(alwaysOn.some((r) => r.key === "wage"));
});

test("the client's penalty goes to the subcontractor in full, in part, or stays ours", () => {
  const { id } = one("SELECT id FROM hse_client_penalties");
  undone(() => {
    fails(() => call(decidePassOn, "naveen.t", { result: "FULL" }, { id }), 403);
    fails(() => call(decidePassOn, "ramesh.p", { result: "PART", amountPaise: 1000000, reason: "All" }, { id }), 422, "Check the amount");
    fails(() => call(decidePassOn, "ramesh.p", { result: "OURS" }, { id }), 422, "Give a reason");
    const x = call(decidePassOn, "ramesh.p", { result: "PART", amountPaise: 600000, reason: "Our own rail was missing too" }, { id });
    assert.deepEqual([x.backState, x.backPaise], ["RECOVERED", 600000]);
    assert.deepEqual(all("SELECT kind,amount_paise FROM ctr_debit_notes WHERE source_id=?", x.observationId), [["SAFETY_PENALTY", 600000]]);
  });
  undone(() => {
    const x = call(decidePassOn, "ramesh.p", { result: "OURS", reason: "The edge was open for our own work" }, { id });
    assert.deepEqual([x.backState, x.sentBack, x.observationId], ["OURS", "The edge was open for our own work", null]);
  });
  // The penalty itself is a cost of poor safety, posted once when it was accepted.
  assert.deepEqual(all("SELECT event_name,amount_paise FROM core_posting_queue WHERE doc_id=?", id), [["hse.post.client_penalty", 1000000]]);
});

test("the client's safety person sees and closes the findings of the own project only", async () => {
  const kavya = await as("kavya.p"), finding = one("SELECT id FROM hse_client_findings WHERE state='OPEN' AND project_id=?", bridge).id;
  assert.deepEqual((await kavya("hse/client-inspections?projectId=" + bridge)).rows.map((r) => r.reference), ["CSI-0009"]);
  await kavya("hse/client-inspections?projectId=" + lake, "GET", undefined, 403);
  for (const path of ["observations", "permits", "penalties", "client-penalties", "workers", "incidents"]) await kavya("hse/" + path + "?projectId=" + bridge, "GET", undefined, 403);
  await kavya(`hse/client-findings/${finding}/reply`, "POST", { reply: "Lit" }, 403);
  await kavya(`hse/client-findings/${finding}/close`, "POST", {}, 409);
  undone(() => {
    call(recordInspection, "naveen.t", { projectId: bridge, kind: "INSURER", firm: "New India", heldOn: "2026-12-17", title: "Visit", findings: [] });
    assert.equal(call(listInspections, "kavya.p", { projectId: bridge }).rows.length, 1);
    call(replyFinding, "naveen.t", { reply: "Four solar lights put up" }, { id: finding });
    fails(() => call(closeFinding, "naveen.t", {}, { id: finding }), 422, "Name the paper in which the inspector accepted it");
    assert.equal(call(closeFinding, "kavya.p", {}, { id: finding }).open, 0);
    // A clause is entered from the contract; nothing is made up for it.
    const c = call(saveClause, "naveen.t", { projectId: bridge, source: "GCC", clauseNo: "19C", asks: "From the contract", defaultPaise: 5000000 });
    assert.deepEqual([c.title, c.defaultPaise], [null, 5000000]);
  });
});

test("papers of a worker: the newest counts, and only the result of the medical check is shown", () => {
  undone(() => {
    const id = worker("BHV-W-101"), gen = { workerIds: [id] };
    call(addMedical, "anil.r", { from: "2026-12-18", validTo: "2027-06-01", result: "RESTRICTED", notTypes: ["GEN"] }, { id });
    fails(() => ask("raju.b", gen), 422, "BHV-W-101: The medical check does not allow this work");
    assert.equal(call(getWorker, "raju.b", {}, { id }).medical.notTypes, undefined);
    assert.deepEqual(call(getWorker, "anil.r", {}, { id }).medical.notTypes, ["GEN"]);
    call(addMedical, "anil.r", { from: "2026-12-18", validTo: "2027-06-01", result: "UNFIT" }, { id });
    fails(() => ask("raju.b", gen), 422, "BHV-W-101: The medical check says unfit");
    const w = call(saveWorker, "anil.r", { projectId: lake, code: "BHV-W-199", trade: "Helper" });
    fails(() => ask("raju.b", { workerIds: [w.id] }), 422, "BHV-W-199: No safety induction");
    call(addInduction, "anil.r", { from: "2026-12-18", validTo: "2027-12-17" }, { id: w.id });
    ask("raju.b", { workerIds: [w.id] });
    const off = call(setWorkerState, "anil.r", { version: w.version, state: "REMOVED", reason: "Third time without harness" }, { id: w.id });
    fails(() => ask("raju.b", { workerIds: [w.id] }), 422, "BHV-W-199: On the removal list");
    fails(() => call(setWorkerState, "anil.r", { version: off.version, state: "ACTIVE" }, { id: w.id }), 403, "Only the Safety Manager takes a worker off this list");
    call(setWorkerState, "naveen.t", { version: off.version, state: "ACTIVE" }, { id: w.id });
  });
});

test("HIRA and JSA go through their steps, and a new revision takes the place of the old one", () => {
  undone(() => {
    const hazard = { hazard: "Fall", controls: "Rail", likelihood: 5, severity: 5, residualLikelihood: 4, residualSeverity: 5 },
      make = (more) => call(createHira, "anil.r", { projectId: lake, title: "Edge work", wbsCode: lake + ".05", permitTypes: ["WAH"], hazards: [hazard], ...more });
    fails(() => make({ hazards: [{ ...hazard, residualLikelihood: 6 }] }), 422, "Give a score from 1 to 5");
    fails(() => call(createJsa, "raju.b", { projectId: lake, wbsCode: lake + ".05", location: "Podium" }), 422, "Approve the HIRA of this activity first");
    const h = make();
    call(sendHira, "anil.r", {}, { id: h.id });
    fails(() => call(decideHira, "anil.r", { action: "approve" }, { id: h.id }), 403);
    // The risk that stays is extreme: the Project Manager decides too.
    assert.equal(call(decideHira, "naveen.t", { action: "approve" }, { id: h.id }).state, "SUBMITTED");
    assert.equal(call(decideHira, "ramesh.p", { action: "approve" }, { id: h.id }).state, "APPROVED");
    const j = call(createJsa, "raju.b", { projectId: lake, wbsCode: lake + ".05", location: "Podium", title: "Podium edge" });
    assert.deepEqual([j.highRisk, j.steps[0].step], [1, "Fall"]);
    const next = make({ revisionOf: h.reference, hazards: [{ ...hazard, residualLikelihood: 1 }] });
    assert.equal(next.revision, 1);
    call(sendHira, "anil.r", {}, { id: next.id });
    call(decideHira, "naveen.t", { action: "approve" }, { id: next.id });
    assert.deepEqual(all("SELECT revision,state FROM hse_hira WHERE reference=? ORDER BY 1", h.reference), [[0, "REPLACED"], [1, "APPROVED"]]);
  });
});

test("check lines change through the Safety Manager, locked lines stay, a permit keeps its own", () => {
  undone(() => {
    const change = (more) => call(requestChange, "anil.r", { projectId: lake, type: "GEN", reason: "Lit by the day", ...more }),
      lines = () => call(checklistSettings, "anil.r", { projectId: lake, type: "GEN" }).lines.filter((l) => !l.off).map((l) => l.key),
      old = ask("raju.b");
    fails(() => change({ type: "WAH", action: "OFF", lineKey: "HARNESS" }), 422, "This line is locked and stays");
    const off = change({ action: "OFF", lineKey: "PLACE" }), add = change({ action: "ADD", line: { key: "DUST", text: "Dust masks worn" } });
    assert.deepEqual(lines(), ["PPE", "PLACE"]);
    for (const x of [off, add]) call(decideChange, "naveen.t", { action: "approve" }, { id: x.id });
    assert.deepEqual(lines(), ["PPE", "DUST"]);
    assert.deepEqual(call(getPermit, "raju.b", {}, { id: old.id }).lines.map((l) => l.key), ["PPE", "PLACE"]);
    assert.deepEqual(ask("raju.b", { location: "Yard" }).lines.map((l) => l.key), ["PPE", "DUST"]);
    call(decideChange, "naveen.t", { action: "approve" }, { id: change({ action: "OFF", lineKey: "DUST" }).id });
    call(decideChange, "naveen.t", { action: "approve" }, { id: change({ action: "ON", lineKey: "DUST" }).id });
    assert.deepEqual(lines(), ["PPE", "DUST"]);
  });
  undone(() => {
    // An inspection that did not pass turns the tag red at once.
    const { id } = one("SELECT id FROM hse_scaffolds WHERE tag='SCF-L-01'"),
      go = (ok) => call(inspectScaffold, "anil.r", { place: spot[lake], rows: scaffoldRows().map((r) => (r.key === "TIES" && !ok ? { ...r, answer: "NO" } : r)) }, { id });
    go(false);
    assert.equal(call(listScaffolds, "raju.b", { projectId: lake }).rows[0].why, "The last inspection did not pass");
    go(true);
    assert.equal(call(listScaffolds, "raju.b", { projectId: lake }).rows[0].greenUntil, "2026-12-25");
  });
});

test("a permit is refused with its reason and what stands in its way can be read", () => {
  undone(() => {
    const id = permit("PTW-0312").id;
    fails(() => call(refusePermit, "ramya.d", { reason: "No" }, { id }), 422, "Give the reason in 10 letters or more");
    fails(() => call(refusePermit, "anil.r", { reason: "The zone is not clear" }, { id }), 403);
    db.prepare("UPDATE plant_documents SET valid_to='2026-12-17' WHERE machine_id=? AND type='LOAD_TEST'").run(tc2);
    assert.deepEqual(call(checkPermit, "ramya.d", {}, { id }).faults, ["TC-2: the load test ended on 17 Dec 2026"]);
    const before = gates();
    fails(() => call(authorisePermit, "ramya.d", { version: permit("PTW-0312").version }, { id }), 409, "TC-2: the load test ended on 17 Dec 2026");
    assert.equal(gates() - before, 1);
    const x = call(refusePermit, "ramya.d", { reason: "The zone is not clear" }, { id });
    assert.deepEqual([x.stateWord, x.refusedReason], ["Refused", "The zone is not clear"]);
  });
});

test("My day and My work say what Safety needs of each person", () => {
  const today = day("ramya.d", lake);
  // A permit that another test asked for is not part of the story.
  assert.deepEqual(today["Permits today"].map(([t, d]) => [t.split(" · ")[0], d]).filter(([t]) => t < "PTW-0313"), [["PTW-0311", "Active · Ends 18:00"], ["PTW-0312", "Waiting for authorisation · Ends 18:00 · Ramya D"]]);
  assert.deepEqual(today["Toolbox talk"].map((r) => r.slice(0, 2)), [["TBT-0418 · Edge protection", "08:00 · Present 118"]]);
  assert.deepEqual(today["Safety inspections due"].map((r) => r[0].split(" · ")[0]), ["SCF-L-04", "Daily site walk"]);
  assert.deepEqual(day("srikanth.m", bridge)["Safety inspections due"].map((r) => r.slice(0, 2)), [["Daily site walk", "Inspect today"], ["FE-N-07 · Cage yard", "Its time is over"]]);
  const rows = (who, project) => workRows(deps, actor(who), project).map((r) => [r.stage, r.title.split(" · ")[0], r.detail.split(" · ")[0], r.link]);
  const gopal = rows("gopal.k", bridge);
  assert.ok(gopal.some((r) => r.join() === `Plan,WI-0207,Held for a permit,/hse/permits?id=${permit("PTW-0210").id}&project=${bridge}`));
  assert.ok(gopal.some((r) => r.join() === `Waiting,PTW-0210,Waiting to be issued,/hse/permits?id=${permit("PTW-0210").id}&project=${bridge}`));
  assert.ok(rows("mahender.g", bridge).some((r) => r[1] === "PTW-0205" && r[2] === "Hand back this permit"));
  const farhan = rows("farhan.s", bridge).map((r) => r[1] + ": " + r[2]);
  for (const x of ["PTW-0210: Permit to issue", "OBS-0446: Overdue", "INC-0062: Incident to take up", "FE-N-07: Its time is over"]) assert.ok(farhan.includes(x), x);
  assert.ok(rows("anil.r", lake).some((r) => r[1] === "OBS-0452" && r[2] === "Verify and close"));
  assert.deepEqual(rows("lakshmi.v", lake), []);
});

test("the routes answer 403 without the right, also without a project, and only for the own project", async () => {
  // Naresh P of the stores reports an incident too (ERP-123); Lakshmi V of Accounts holds no right of Safety.
  const no = await as("lakshmi.v"), kiran = await as("kiran.j");
  for (const [method, path] of hseRoutes.filter(([m, p]) => m === "get" && !p.includes(":"))) {
    await no(path.slice(1), method.toUpperCase(), undefined, 403);
    await no(path.slice(1) + "?projectId=" + lake, method.toUpperCase(), undefined, 403);
  }
  for (const [, path] of hseRoutes.filter(([m, p]) => m === "post" && !p.includes(":"))) await no(path.slice(1), "POST", { projectId: lake, kind: "UNSAFE_ACT" }, 403);
  for (const [, path] of hseRoutes.filter(([m, p]) => m === "post" && p.includes(":id"))) await no(path.slice(1).replace(":id", "nothing"), "POST", {}, 403);
  await kiran("hse/permits?projectId=" + bridge, "GET", undefined, 403);
  await kiran("hse/permits/" + permit("PTW-0208").id, "GET", undefined, 404);
  await kiran("hse/observations/" + seen("OBS-0446").id, "GET", undefined, 404);
  await kiran("hse/penalties?projectId=" + lake, "GET", undefined, 403);
  assert.equal((await kiran("hse/observations/" + seen("OBS-0451").id)).penalty, undefined);
  assert.deepEqual((await kiran("hse/permits?state=ACTIVE&projectId=" + lake)).rows.map((r) => r.reference), ["PTW-0311"]);
  assert.deepEqual((await kiran("hse/permits?state=WAITING&projectId=" + lake)).rows.map((r) => r.reference).includes("PTW-0312"), true);
  await kiran("hse/permits?state=HOPEFUL&projectId=" + lake, "GET", undefined, 422);
});

test("every list opens for the Safety Manager, and asks in words for what is missing", () => {
  const asks = [];
  for (const [, path, , answer] of hseRoutes.filter(([m, p]) => m === "get" && !p.includes(":")))
    try {
      assert.ok(call(answer, "naveen.t", { projectId: lake }), path);
    } catch (e) {
      assert.ok([403, 422].includes(e.status), path + " " + e.message);
      asks.push(path);
    }
  // The options belong to the Project Manager; the others need the work or the type, or are for who asks for a permit.
  assert.deepEqual(asks, ["/hse/settings", "/hse/hira-form", "/hse/jsa-work", "/hse/jsa-draft", "/hse/work-safety", "/hse/permits/draft", "/hse/permit-work", "/hse/permit-gate", "/hse/inspections/form"]);
});

test("the safety budget and the penalties of December, as in the story", () => {
  undone(() => {
    const config = { mode: "test", demo: true };
    // The two penalties stand in the standard demo since ERP-122.
    assert.equal(seedHsePenaltyRows(db, config), 0);
    assert.deepEqual(all("SELECT reference,state,amount_paise FROM ctr_debit_notes WHERE source_type='SAFETY' ORDER BY 1"), [["SDN-0004", "DRAFT", 1000000], ["SDN-0005", "SUBMITTED", 200000]]);
    assert.deepEqual([lake, bridge].map((p) => call(listPenalties, "mahesh.r", { projectId: p }).approvedPaise), [1000000, 200000]);
    seedHseBudget(db, config);
    assert.equal(seedHseBudget(db, config), 0);
    const budget = withBudget(deps),
      [a, b] = [lake, bridge].map((p) => safetyBudget(budgetScope(budget, actor("mahesh.r"), p))),
      money = (x) => [x.budgetPaise, x.committedPaise, x.actualPaise, x.balancePaise, x.usedBp, x.word];
    assert.deepEqual(money(a), [550000000, 383045000, 345045000, 166955000, 6964, "Within budget"]);
    assert.deepEqual(money(b), [500000000, 410000000, 362000000, 90000000, 8200, "Within budget"]);
    const nets = b.heads.find((h) => h.head === "HSE-EQP");
    assert.deepEqual([nets.usedBp, nets.word], [9577, "Close to budget"]);
  });
});

test("the sign-off chain, the menu and the migration", () => {
  assert.deepEqual(SIGN_OFF_CHAINS.safety, ["HSEE", "HSEMGR", "PM"]);
  assert.deepEqual(all("SELECT generated_by_role,approved_by_role,authorised_by_role FROM core_signoff_chains WHERE report_key='safety'"), [["HSEE", "HSEMGR", "PM"]]);
  assert.deepEqual(
    all("SELECT label FROM ui_navigation_entries WHERE group_name='Safety' ORDER BY position").flat(),
    ["Safety dashboard", "Safety portal", "Safety plan", "Hazards and risks (HIRA)", "Job safety analysis (JSA)", "Permits needed", "Permits to work", "Request a permit", "Permit board", "Permits waiting for me", "Workers and training", "Worker gate", "Safety induction", "Toolbox talks", "Labour documents", "Issue PPE", "PPE register", "Safety inspections", "Safety observations", "Scaffolds", "Safety equipment", "Safety checklists", "Violations and penalties", "Report an incident", "Penalty schedule", "Client penalties", "Incidents", "Contract and client inspections", "Welfare and drills", "Safety rounds and display", "Subcontractor safety score", "Safety approvals", "Safety reports", "Safety options"],
  );
  const folder = mkdtempSync(join(tmpdir(), "hse-"));
  try {
    const path = join(folder, "copy.db");
    db.prepare("VACUUM INTO ?").run(path);
    const copy = openDatabase(path),
      tables = () => copy.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'hse\\_%' ESCAPE '\\'").get().n,
      kept = () => copy.prepare("SELECT count(*) n FROM hse_observations").get().n;
    // Later prompts add tables of their own: back to the day of this one first.
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id>'20270101111500_hse_foundation'").get()) migrateDown(copy);
    const [before, rows] = [tables(), kept()];
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_hse_foundation'").get()) migrateDown(copy);
    assert.deepEqual([tables(), kept()], [before - 26, rows]);
    assert.equal(copy.prepare("SELECT label FROM ui_navigation_entries WHERE id='/safety'").get().label, "Safety (HSE)");
    copy.exec(readFileSync("migrations/20270101111500_hse_foundation.up.sql", "utf8"));
    assert.deepEqual([tables(), kept()], [before, rows]);
    copy.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});
