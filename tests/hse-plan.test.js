// ERP-117: the safety plan, the HIRA that a work needs before its permit, the permits of the
// next days, the JSA from the work desk with its crew, and the safety of a method statement.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk, seedHseRows } from "../seeds/demo/hse.js";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { saveClause } from "../src/server/modules/hse/client.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { briefCrew, createJsa, jsaDraft, jsaFor, jsaWork, updateJsa } from "../src/server/modules/hse/jsa.js";
import { listNeeds, workSafety } from "../src/server/modules/hse/needList.js";
import { permitNeeds } from "../src/server/modules/hse/needs.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { getGate } from "../src/server/modules/hse/permitGate.js";
import { issuePermit, requestPermit } from "../src/server/modules/hse/permits.js";
import { permitDraft } from "../src/server/modules/hse/permitWork.js";
import { createHira, createPlan, decideHira, decideJsa, decidePlan, routes, sendHira, sendJsa, sendPlan } from "../src/server/modules/hse/risk.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { decideMethod, getMethod, listMethods, saveMethod, sendMethod } from "../src/server/modules/qa/methodStatements.js";
import { getDeskItem } from "../src/server/modules/site/desk.js";
import { withSite } from "../src/server/modules/site/index.js";
import { createItem } from "../src/server/modules/site/workItems.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { extremeAbove, riskWord } from "../src/shared/hseRisk.js";
const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  tc2 = "CLS:LVR-A:machine:TC-2",
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  hira = (reference) => one("SELECT * FROM hse_hira WHERE reference=? AND state='APPROVED'", reference),
  activity = (code) => one("SELECT id FROM plan_activities WHERE code=?", code).id,
  read = (path) => routes.find(([m, p]) => m === "get" && p === path)[3],
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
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
const photo = (who, project) => desk.photo(who, project, "hsp-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " ")),
  risk = (before, after) => ({ hazard: "Fall", who: "Crew", controls: "Rail", likelihood: before[0], severity: before[1], residualLikelihood: after[0], residualSeverity: after[1] }),
  newHira = (more = {}, who = "anil.r") =>
    call(createHira, who, { projectId: lake, title: "Terrace work", wbsCode: lake + ".05.007", permitTypes: ["WAH"], hazards: [risk([4, 5], [2, 4])], ...more }),
  approveHira = (h, ...who) => {
    call(sendHira, "anil.r", {}, { id: h.id });
    for (const x of ["naveen.t", ...who]) call(decideHira, x, { action: "approve" }, { id: h.id });
  },
  work = (more = {}, who = "kiran.j", projectId = lake) => {
    const id = createItem(deps, { actor: actor(who), body: { projectId, kind: "PLAN", title: "Terrace membrane", wbsCode: projectId + ".05.007", location: "Terrace", dueOn: "2026-12-19", day: "2026-12-19", ...more } }, key());
    return one("SELECT * FROM site_work_items WHERE id=?", id);
  },
  needs = (who = "naveen.t", more = {}) => call(listNeeds, who, { projectId: "all", ...more }),
  brief = (rows) => rows.map((x) => [x.day.slice(8), x.projectId, x.type, x.reference, x.word]);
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

test("the demo: HIRA, JSA and the permits of 19 to 21 Dec", () => {
  assert.equal(seedHseRows(db, { mode: "test", demo: true }), 0);
  const list = call(read("/hse/hira"), "naveen.t", { projectId: "all" });
  assert.deepEqual(
    list.rows.map((x) => [x.reference, x.title, x.permitTypes.join(), x.risk, x.residual, x.state]),
    [
      ["HIRA-0033", "Staging of the pier shafts", "WAH", 20, 5, "APPROVED"],
      ["HIRA-0032", "Pile cap excavation and dewatering", "EXC", 15, 5, "APPROVED"],
      ["HIRA-0031", "Pile cage fabrication and welding", "HOT", 12, 4, "APPROVED"],
      ["HIRA-0022", "Tower crane lifts", "LFT", 15, 5, "APPROVED"],
      ["HIRA-0021", "RCC slab edge work, shuttering and reinforcement", "WAH", 20, 8, "APPROVED"],
    ],
  );
  const one21 = call(read("/hse/hira/:id"), "raju.b", {}, { id: hira("HIRA-0021").id });
  assert.deepEqual([one21.approvedBy, riskWord(one21.risk), riskWord(one21.residual), one21.can], ["Naveen T", "Extreme", "Medium", { edit: false, decide: false, revise: false }]);
  const jsa = (no, who) => call(read("/hse/jsa/:id"), who, {}, { id: one("SELECT id FROM hse_jsa WHERE reference=?", no).id }),
    slab = jsa("JSA-0204", "raju.b"),
    cage = jsa("JSA-0118", "gopal.k");
  assert.deepEqual([slab.workItem.reference, slab.by, slab.signed, slab.crew.length, slab.hira.reference, slab.highRisk, slab.canBrief], ["WI-0101", "Raju B", 22, 22, "HIRA-0021", 1, true]);
  assert.deepEqual([cage.workItem.reference, cage.by, cage.signed, cage.crew.length], ["WI-0207", "Gopal K", 0, 3]);
  // The Safety Engineer looked at them at 07:30 and at 10:10, the Safety Manager after.
  assert.deepEqual(
    db
      .prepare("SELECT j.reference,h.created_at at,h.actor_name FROM wf_history h JOIN wf_instances d ON d.id=h.instance_id JOIN hse_jsa j ON j.id=d.doc_id WHERE lower(h.action) LIKE 'approve%' AND j.reference IN ('JSA-0118','JSA-0204') ORDER BY h.created_at")
      .all()
      .map((x) => [x.reference, x.at.slice(0, 16), x.actor_name]),
    [["JSA-0204", "2026-12-18T02:00", "Anil R"], ["JSA-0204", "2026-12-18T02:02", "Naveen T"], ["JSA-0118", "2026-12-18T04:40", "Farhan S"], ["JSA-0118", "2026-12-18T04:42", "Naveen T"]],
  );
  const d = needs();
  assert.deepEqual([d.from, d.to], ["2026-12-19", "2026-12-21"]);
  assert.deepEqual(brief(d.rows), [
    ["19", lake, "WAH", "WI-0106", "Not yet requested"],
    ["19", bridge, "HOT", "WI-0207", "Not yet requested"],
    // Slab 11 stands under the WBS code of the crane HIRA.
    ["21", lake, "LFT", "LVR-A.03.004-TB-S11", "Not yet requested"],
    ["21", lake, "LFT", "TC-2", "Not yet requested"],
    ["21", lake, "WAH", "WI-0107", "Not yet requested"],
    ["21", bridge, "EXC", "WI-0199", "Not yet requested"],
  ]);
  assert.deepEqual(d.rows.map((x) => x.why), [
    { by: "HEIGHT", value: "42 m" }, { by: "HIRA", value: "HIRA-0031" }, { by: "HIRA", value: "HIRA-0022" }, { by: "MACHINE", value: "TC-2 · Tower crane" }, { by: "HEIGHT", value: "42 m" }, { by: "DEPTH", value: "2.8 m" },
  ]);
  assert.deepEqual(d.projects.map((p) => [p.code, p.needed, p.open, p.canAsk]), [[lake, 4, 4, false], [bridge, 2, 2, false]]);
  assert.deepEqual(d.missing.map((x) => x.reference), ["WI-0206", "LVR-A.04.002-TB-S12"]);
});

test("a work without an approved HIRA asks for no permit", () =>
  undone(() => {
    const wi = work({ heightMilli: 30000 }),
      ask = (more = {}) =>
        call(requestPermit, "raju.b", {
          projectId: lake,
          type: "GEN",
          workItemId: wi.id,
          from: new Date(clock() + 3 * 3600000).toISOString(),
          to: new Date(clock() + 7 * 3600000).toISOString(),
          workerIds: db.prepare("SELECT id FROM hse_workers WHERE code LIKE 'BHV-W-10%'").all().map((w) => w.id),
          ...more,
        }),
      logs = () => one("SELECT count(*) n FROM hse_gate_log WHERE work_item_id=? AND gate='REQUEST'", wi.id).n;
    db.prepare("UPDATE site_work_items SET holder_id='CLS:raju.b' WHERE id=?").run(wi.id);
    fails(() => ask(), 422, "Approve the HIRA of this activity first");
    fails(() => ask({ type: "WAH" }), 422, "Approve the HIRA of this activity first");
    // The refusal stays in the log of the gate, as over HTTP.
    try {
      ask();
    } catch (e) {
      e.afterRollback();
    }
    assert.equal(logs(), 1);
    fails(() => call(createJsa, "raju.b", { projectId: lake, workItemId: wi.id }), 422, "Approve the HIRA of this activity first");
    const safety = () => call(workSafety, "raju.b", { projectId: lake, workItemId: wi.id });
    assert.deepEqual([safety().hira, safety().canJsa, safety().types.map((x) => [x.code, x.by])], [null, false, [["WAH", "HEIGHT"]]]);
    // A draft is not enough.
    const h = newHira();
    assert.equal(safety().hira, null);
    approveHira(h);
    assert.deepEqual([safety().hira.reference, safety().canJsa], ["HIRA-0034", true]);
    assert.equal(ask().state, "REQUESTED");
  }));

test("the permits of a work follow from its HIRA, its height and depth, and its crane", () =>
  undone(() => {
    const g = hseScope(deps, actor("naveen.t"), lake, "hse.plan.view", "ff.hse.p2103"),
      of = (more) => permitNeeds(g, { item: work({ wbsCode: lake + ".03.004", ...more }) }).why.map((x) => x.code + " " + x.by);
    assert.deepEqual(of({}), ["LFT HIRA"]);
    // The company set 2 m and 1.5 m.
    assert.deepEqual(of({ heightMilli: 1999, depthMilli: 1499 }), ["LFT HIRA"]);
    assert.deepEqual(of({ heightMilli: 2000, depthMilli: 1500 }), ["WAH HEIGHT", "EXC DEPTH", "LFT HIRA"]);
    assert.deepEqual(of({ machineIds: [tc2] }), ["LFT MACHINE"]);
    fails(() => work({ machineIds: ["CLS:NH44-B:machine:EX-4"] }), 422, "Choose a machine of this project");
    fails(() => work({ heightMilli: -1 }), 422, "Check the height");
    // The hard gate reads the same: without a permit at this height the work does not start.
    const high = work({ wbsCode: lake + ".03.004", heightMilli: 30000 }),
      gate = call(getGate, "naveen.t", { projectId: lake, workItemId: high.id });
    assert.deepEqual([gate.pass, gate.needed], [false, ["WAH", "LFT"]]);
    assert.deepEqual(call(permitDraft, "kiran.j", { projectId: lake, workItemId: high.id }).types, ["WAH", "LFT"]);
  }));

test("the list shows a request, goes round Sundays and carries late work on", () =>
  undone(() => {
    const ask = () => needs("ramesh.p", { projectId: lake }).rows.find((x) => x.reference === "WI-0106");
    assert.equal(ask().state, "NONE");
    call(requestPermit, "raju.b", {
      projectId: lake,
      type: "WAH",
      workItemId: item("WI-0106").id,
      from: "2026-12-19T02:30:00Z",
      to: "2026-12-19T12:30:00Z",
      scaffoldTags: ["SCF-L-01"],
      issuerId: "CLS:anil.r",
      workerIds: db.prepare("SELECT id FROM hse_workers WHERE code LIKE 'BHV-W-10%'").all().map((w) => w.id),
    });
    assert.deepEqual([ask().state, ask().word, ask().permit.reference], ["REQUESTED", "Waiting to be issued", "PTW-0313"]);
    // The same place on another day is another permit.
    assert.equal(needs("ramesh.p", { projectId: lake }).rows.find((x) => x.reference === "WI-0107").state, "NONE");
    const late = work({ wbsCode: lake + ".03.004", day: "2026-12-16", dueOn: "2026-12-16" });
    assert.deepEqual(needs("ramesh.p", { projectId: lake }).rows.filter((x) => x.id === late.id).map((x) => x.day), ["2026-12-19"]);
    // From a Sunday on, late work starts on the Monday; planned Sunday work stays there.
    work({ wbsCode: lake + ".03.004", title: "Sunday lift", day: "2026-12-20", dueOn: "2026-12-20" });
    const sunday = needs("ramesh.p", { projectId: lake, from: "2026-12-20", to: "2026-12-21" }).rows;
    assert.deepEqual([sunday.find((x) => x.id === late.id).day, sunday.filter((x) => x.day === "2026-12-20").map((x) => x.title)], ["2026-12-21", ["Sunday lift"]]);
    for (const q of [{ from: "2026-12-17" }, { from: "2026-12-21", to: "2026-12-20" }, { to: "2027-01-20" }]) fails(() => needs("naveen.t", q), 422, "Choose up to 14 days from today");
    // Closed work needs nothing more.
    db.prepare("UPDATE site_work_items SET state='CLOSED' WHERE id=?").run(late.id);
    assert.ok(!needs("ramesh.p", { projectId: lake }).rows.some((x) => x.id === late.id));
  }));

test("a residual risk above 15 goes to the Project Manager after the Safety Manager", () =>
  undone(() => {
    assert.equal(extremeAbove, 15);
    const h = newHira({ hazards: [risk([5, 5], [4, 4])] });
    call(sendHira, "anil.r", {}, { id: h.id });
    fails(() => call(decideHira, "ramesh.p", { action: "approve" }, { id: h.id }), 403);
    const first = call(decideHira, "naveen.t", { action: "approve" }, { id: h.id });
    assert.deepEqual([first.state, first.waitingWith], ["SUBMITTED", ["Ramesh P"]]);
    assert.equal(call(decideHira, "ramesh.p", { action: "approve" }, { id: h.id }).state, "APPROVED");
    const low = newHira({ wbsCode: lake + ".01", hazards: [risk([5, 5], [3, 5])] });
    call(sendHira, "anil.r", {}, { id: low.id });
    assert.equal(call(decideHira, "naveen.t", { action: "approve" }, { id: low.id }).state, "APPROVED");
  }));

test("a HIRA is changed as a draft, has one revision open, and covers each work once", () =>
  undone(() => {
    fails(() => newHira({ wbsCode: lake + ".03.004" }), 409, "HIRA-0022 is the HIRA of this work already");
    fails(() => newHira({ activityIds: [activity(lake + ".04.002-TB-S14")] }), 409, "HIRA-0021 is the HIRA of this work already");
    fails(() => newHira({ hazards: [risk([2, 2], [3, 3])] }), 422, "The risk after the controls is not higher than before");
    fails(() => newHira({ hazards: [risk([6, 2], [1, 1])] }), 422, "Give a score from 1 to 5");
    fails(() => newHira({ activityIds: [activity(bridge + ".03.002-P7")] }), 422);
    fails(() => newHira({}, "raju.b"), 403);
    const k = key(),
      body = { projectId: lake, title: "Terrace work", wbsCode: lake + ".05.007", permitTypes: ["WAH"], hazards: [risk([4, 5], [2, 4])] },
      h = call(createHira, "anil.r", body, undefined, k),
      change = (v, more = {}, who = "anil.r") => call(createHira, who, { ...body, version: v, title: "Terrace work, waterproofing", ...more }, { id: h.id });
    fails(() => change(h.version, {}, "rafi.k"), 403, "Only the maker can do this");
    const second = change(h.version);
    assert.deepEqual([second.title, second.reference, second.revision], ["Terrace work, waterproofing", "HIRA-0034", 0]);
    fails(() => change(h.version), 409, "This record changed. Compare both versions.");
    call(sendHira, "anil.r", {}, { id: h.id });
    fails(() => change(second.version + 1), 409);
    const back = call(decideHira, "naveen.t", { action: "return", comment: "Name the anchor points" }, { id: h.id });
    assert.deepEqual([back.state, back.sentBack], ["DRAFT", "Name the anchor points"]);
    approveHira(h);
    // The next revision covers two activities; the old one stays in force until it is approved.
    const next = call(createHira, "rafi.k", { ...body, revisionOf: "HIRA-0021", activityIds: [activity(lake + ".04.002-TB-S14"), activity(lake + ".04.002-TB-S12")], permitTypes: ["WAH", "LFT"] });
    fails(() => call(createHira, "anil.r", { ...body, revisionOf: "HIRA-0021" }), 409, "The last revision is not approved yet");
    const types = () => call(workSafety, "naveen.t", { projectId: lake, activityId: activity(lake + ".04.002-TB-S12") }).types.map((x) => x.code);
    assert.deepEqual(types(), []);
    call(sendHira, "rafi.k", {}, { id: next.id });
    call(decideHira, "naveen.t", { action: "approve" }, { id: next.id });
    assert.deepEqual(types(), ["WAH", "LFT"]);
    assert.deepEqual(db.prepare("SELECT revision,state FROM hse_hira WHERE reference='HIRA-0021' ORDER BY 1").all().map(Object.values), [[0, "REPLACED"], [1, "APPROVED"]]);
    const jsa = call(read("/hse/jsa/:id"), "raju.b", {}, { id: one("SELECT id FROM hse_jsa WHERE reference='JSA-0204'").id });
    assert.equal(jsa.hira.replaced, true);
  }));

test("a JSA comes from the work item with its drawings and crew, and a high risk waits for the Safety Manager", () =>
  undone(() => {
    seedSiteLabourRows(db, { mode: "test", demo: true });
    const slab = item("WI-0101"),
      draft = call(jsaDraft, "raju.b", { projectId: lake, workItemId: slab.id });
    assert.deepEqual([draft.title, draft.location, draft.wbsCode, draft.hira.reference, draft.types, draft.highRisk, draft.party], ["Slab 14 Tower B: TMT fixing, grid A to F", "Tower B, slab 14", lake + ".04.002", "HIRA-0021", ["WAH"], true, "Bhavani Constructions"]);
    assert.deepEqual(draft.steps.map((s) => s.step), ["Fall from the slab edge", "Things falling on people below"]);
    assert.deepEqual(draft.drawings.map((r) => r.drawingNo + " " + r.revision), ["LVR-STR-TB-112 C"]);
    // The daily labour counted them, the last permit of this work says who they are.
    assert.deepEqual(draft.labour.map((x) => [x.trade, x.count]), [["Bar benders", 22], ["Concrete gang", 36]]);
    assert.deepEqual([draft.crew.filter((w) => w.picked).length, draft.crew.find((w) => w.code === "BHV-W-114").picked], [22, false]);
    const body = { projectId: lake, workItemId: slab.id, steps: [{ step: "Bars on the edge", controls: "Stack them one metre inside" }] },
      made = call(createJsa, "raju.b", body);
    assert.deepEqual([made.reference, made.state, made.steps.map((s) => s.own), made.crew.length, made.drawings[0].drawingNo], ["JSA-0205", "DRAFT", [false, false, true], 22, "LVR-STR-TB-112"]);
    // A draft covers no permit.
    const g = hseScope(deps, actor("raju.b"), lake, "hse.plan.view", "ff.hse.p2103");
    assert.equal(jsaFor(g, { workItemId: slab.id }).reference, "JSA-0204");
    const changed = call(updateJsa, "raju.b", { version: made.version, steps: [], workerIds: made.crew.slice(0, 2).map((w) => w.id) }, { id: made.id });
    assert.deepEqual([changed.steps.length, changed.crew.length, changed.drawings.length], [2, 2, made.drawings.length]);
    fails(() => call(updateJsa, "kiran.j", { version: changed.version }, { id: made.id }), 403, "Only the maker can do this");
    fails(() => call(briefCrew, "raju.b", { steps: [0, 1] }, { id: made.id }), 409, "The crew is briefed on a released JSA");
    call(sendJsa, "raju.b", {}, { id: made.id });
    const engineer = call(decideJsa, "anil.r", { action: "approve" }, { id: made.id });
    assert.deepEqual([engineer.state, engineer.waitingWith], ["SUBMITTED", ["Naveen T"]]);
    assert.equal(jsaFor(g, { workItemId: slab.id }).reference, "JSA-0204");
    advance(60000);
    assert.equal(call(decideJsa, "naveen.t", { action: "approve" }, { id: made.id }).state, "APPROVED");
    assert.equal(jsaFor(g, { workItemId: slab.id }).reference, "JSA-0205");
    // General work of low risk ends with the Safety Engineer.
    approveHira(newHira({ permitTypes: ["GEN"] }));
    const wi = work();
    const easy = call(createJsa, "kiran.j", { projectId: lake, workItemId: wi.id, workerIds: [] });
    call(sendJsa, "kiran.j", {}, { id: easy.id });
    assert.deepEqual([easy.highRisk, call(decideJsa, "anil.r", { action: "approve" }, { id: easy.id }).state], [0, "APPROVED"]);
    // A supervisor is offered the own work only.
    assert.deepEqual(call(jsaWork, "raju.b", { projectId: lake }).rows.map((x) => [x.reference, x.hira]), [["WI-0101", "HIRA-0021"], ["WI-0102", "HIRA-0022"], ["WI-0106", "HIRA-0021"], ["WI-0107", "HIRA-0021"]]);
    fails(() => call(createJsa, "raju.b", { projectId: lake, workItemId: wi.id }), 404, "Record not found");
  }));

test("the crew is briefed step by step, with the card or a signature", () =>
  undone(() => {
    const id = one("SELECT id FROM hse_jsa WHERE reference='JSA-0118'").id,
      tell = (body, who = "gopal.k") => call(briefCrew, who, body, { id });
    fails(() => tell({ steps: [0], crew: [{ code: "KRP-W-001", how: "CARD" }] }), 422, "Explain and tick every step first");
    fails(() => tell({ steps: [0, 1, 2], crew: [{ code: "KRP-W-001", how: "SIGN" }] }), 422, "KRP-W-001: the worker signs first");
    fails(() => tell({ steps: [0, 1, 2], crew: [{ code: "BHV-W-101", how: "CARD" }] }), 422, "This card is not known here: BHV-W-101");
    fails(() => tell({ steps: [9] }), 422, "Check the steps");
    fails(() => tell({ steps: [0] }, "venkat.s"), 403, "Safety access denied");
    assert.deepEqual(tell({ steps: [0] }).briefed, [0]);
    const sign = photo("gopal.k", bridge),
      both = tell({ steps: [1, 2], photoIds: [sign], crew: [{ code: "KRP-W-001", how: "CARD" }, { code: "KRP-W-002", how: "SIGN", signature: 0 }] });
    assert.deepEqual([both.briefed, both.signed, both.crew.map((w) => w.how)], [[0, 1, 2], 2, ["CARD", "SIGN", null]]);
    // The entry of a phone without signal keeps its time; a second one changes nothing.
    const at = new Date(clock() - 3600000).toISOString(),
      late = tell({ steps: [0, 1, 2], crew: [{ code: "KRP-W-003", how: "CARD" }, { code: "KRP-W-001", how: "CARD" }], offline: { madeAt: at } });
    assert.deepEqual([late.signed, late.crew[2].briefedAt, late.crew[0].briefedAt === both.crew[0].briefedAt], [3, at, true]);
    // Somebody who joins the gang is briefed too, and stands in the crew.
    assert.equal(tell({ steps: [], crew: [{ code: "KRP-W-004", how: "CARD" }] }).crew.length, 4);
  }));

test("a JSA released after the request is the one that the permit is issued on", () =>
  undone(() => {
    const cage = item("WI-0207"),
      waiting = one("SELECT * FROM hse_permits WHERE reference='PTW-0210'"),
      old = one("SELECT id FROM hse_jsa WHERE reference='JSA-0114'").id;
    assert.equal(waiting.jsa_id, one("SELECT id FROM hse_jsa WHERE reference='JSA-0118'").id);
    db.prepare("UPDATE hse_permits SET jsa_id=? WHERE id=?").run(old, waiting.id);
    const issued = call(issuePermit, "farhan.s", {
      version: waiting.version,
      place: spot[bridge],
      answers: Object.fromEntries(JSON.parse(waiting.lines_json).map((l) => [l.key, true])),
      photoIds: [photo("farhan.s", bridge), photo("farhan.s", bridge)],
    }, { id: waiting.id });
    assert.deepEqual([issued.state, issued.jsaId, issued.workItemId], ["ISSUED", waiting.jsa_id, cage.id]);
  }));

test("a safety plan is complete, has one revision in force and goes to both managers", () =>
  undone(() => {
    const plan = one("SELECT * FROM hse_plans WHERE project_id=? AND state='APPROVED'", lake),
      shown = call(read("/hse/plans/:id"), "raju.b", {}, { id: plan.id });
    assert.deepEqual([shown.emergency.hospital, shown.emergency.assembly.map((a) => a.place), shown.approvedBy], [{ name: "City Hospital (demo)", metres: 4200, minutes: 12, phone: null }, ["Main gate", "Tower A parking"], "Ramesh P"]);
    assert.ok(shown.extinguishers.some((x) => x.tag === "FE-L-10"));
    const body = { projectId: lake, title: "Site safety plan", permitTypes: ["WAH"], emergency: {} };
    fails(() => call(createPlan, "anil.r", body), 409, "This project has its safety plan. Make a new revision");
    fails(() => call(createPlan, "anil.r", { ...body, revisionOf: plan.reference, emergency: { contacts: [{ name: "A", phone: "call me" }] } }), 422, "Check the phone number");
    const next = call(createPlan, "anil.r", { ...body, revisionOf: plan.reference }),
      send = () => call(sendPlan, "anil.r", {}, { id: next.id }),
      set = (version, emergency) => call(createPlan, "anil.r", { ...body, version, emergency }, { id: next.id });
    fails(send, 422, "Write who is called in an emergency");
    const map = photo("anil.r", lake);
    fails(() => set(next.version, { contacts: [{ name: "Anil R" }], assembly: [{ place: "Gate", fileId: photo("raju.b", lake) }] }), 422, "Add the photo again");
    const full = set(next.version, { contacts: [{ name: "Anil R" }], hospital: { name: "City Hospital", metres: 4200, minutes: 12 }, assembly: [{ place: "Gate", fileId: map }], fire: "Hose reel" });
    assert.ok(full.emergency.assembly[0].photo.url);
    send();
    call(decidePlan, "naveen.t", { action: "approve" }, { id: next.id });
    assert.equal(call(read("/hse/plans"), "naveen.t", { projectId: lake, state: "APPROVED" }).rows[0].revision, 0);
    call(decidePlan, "ramesh.p", { action: "approve" }, { id: next.id });
    assert.deepEqual(call(read("/hse/plans"), "naveen.t", { projectId: lake }).rows.map((x) => [x.revision, x.state]), [[1, "APPROVED"]]);
    // The next revision keeps the photo that somebody else brought.
    const third = call(createPlan, "rafi.k", { ...body, revisionOf: plan.reference, emergency: { assembly: [{ place: "Gate", fileId: map }] } });
    assert.equal(third.emergency.assembly[0].fileId, map);
  }));

test("a method statement goes to the client only with its safety aspects, where the contract asks", () =>
  undone(() => {
    const body = { description: "a", steps: "b", tools: "c", materials: "d", roles: "e", tests: "f", safety: "g", measurement: "h", lists: {} },
      make = (more = {}) => call(saveMethod, "rajesh.v", { projectId: bridge, title: "Pile caps P8", itpReference: "ITP-RCC-01", body, ...more }),
      send = (m) => call(sendMethod, "rajesh.v", {}, { id: m.id }),
      decide = (m, who, action = "approve") => call(decideMethod, who, { version: one("SELECT version v FROM qa_method_statements WHERE id=?", m.id).v, action }, { id: m.id });
    // No clause: as before, the Quality Manager is the first step.
    const plain = make();
    assert.deepEqual(send(plain).waitingWith, ["Murali D"]);
    call(saveClause, "naveen.t", { projectId: bridge, source: "NIT", clauseNo: "QAP 1.1 (a)", asks: "Precautions, safety aspects for execution of work", rule: "METHOD_SAFETY" });
    // It was on its way when the clause came: it stops before the client.
    fails(() => decide(plain, "murali.d"), 422, "Fill in the safety aspects first. The contract asks for them: NIT QAP 1.1 (a)");
    const bare = make({ title: "Pile caps P9" });
    fails(() => send(bare), 422, "Fill in the safety aspects first. The contract asks for them: NIT QAP 1.1 (a)");
    const form = call(listMethods, "rajesh.v", { projectId: bridge }).projects[0];
    assert.deepEqual([form.safetyAsked, form.safety.hira.map((h) => h.reference)], [true, ["HIRA-0031", "HIRA-0032", "HIRA-0033"]]);
    const pit = form.safety.hira[1],
      safety = { hiraIds: [pit.id], ppe: pit.ppe.join(", "), emergency: form.safety.emergency };
    fails(() => make({ safety: { ...safety, hiraIds: [hira("HIRA-0021").id] } }), 422, "Choose an approved HIRA");
    const half = make({ title: "Pile caps P9", safety });
    fails(() => send(half), 422, "Fill in the safety aspects first: Responsible persons");
    const full = make({ title: "Pile caps P9", safety: { ...safety, people: "Mahender G, Farhan S" } });
    assert.deepEqual([full.safety.permits, full.safety.hazards.length, full.safety.hira[0].reference], [["EXC"], 3, "HIRA-0032"]);
    assert.deepEqual(send(full).waitingWith, ["Farhan S", "Rafi K"]);
    fails(() => decide(full, "murali.d"), 403);
    assert.deepEqual(decide(full, "farhan.s").waitingWith, ["Murali D"]);
    assert.equal(decide(full, "murali.d").state, "WITH_CLIENT");
    // Switched off for the project, the clause asks for nothing.
    call(putSettings, "venkat.s", { key: "hse.opt.nit_clauses", projectId: bridge, value: false, reason: "For this test" });
    assert.equal(call(listMethods, "rajesh.v", { projectId: bridge }).projects[0].safetyAsked, false);
    assert.ok(send(bare).waitingWith.length);
    assert.equal(call(getMethod, "rajesh.v", {}, { id: bare.id }).safety, null);
  }));

test("rights and projects over HTTP, and a replay makes nothing twice", async () => {
  const farhan = await as("farhan.s"),
    raju = await as("raju.b"),
    buyer = await as("pavan.r"),
    lakeHira = hira("HIRA-0021").id;
  for (const path of ["hse/hira", "hse/plans", "hse/jsa", "hse/permit-needs", "hse/work-safety", "hse/hira-form", "hse/jsa-work", "hse/jsa-draft"]) {
    await buyer(path, "GET", undefined, 403);
    await buyer(path + "?projectId=" + lake, "GET", undefined, 403);
  }
  await farhan("hse/hira/" + lakeHira, "GET", undefined, 404);
  await farhan("hse/hira?projectId=" + lake, "GET", undefined, 403);
  await farhan("hse/permit-needs?projectId=" + lake, "GET", undefined, 403);
  assert.deepEqual((await farhan("hse/permit-needs")).projects.map((p) => p.code), [bridge]);
  assert.deepEqual([...new Set((await farhan("hse/hira")).rows.map((x) => x.projectId))], [bridge]);
  await raju("hse/hira", "POST", { projectId: lake }, 403);
  await raju("hse/jsa", "POST", { projectId: lake }, 422);
  await raju("hse/work-safety?projectId=" + lake, "GET", undefined, 422);
  await raju("hse/work-safety?projectId=" + lake + "&workItemId=" + item("WI-0207").id, "GET", undefined, 404);
  await farhan("hse/jsa/" + one("SELECT id FROM hse_jsa WHERE reference='JSA-0204'").id + "/brief", "POST", { steps: [0] }, 404);
  const body = { projectId: lake, workItemId: item("WI-0102").id },
    k = key(),
    count = () => one("SELECT count(*) n FROM hse_jsa").n,
    before = count(),
    first = await raju("hse/jsa", "POST", body, 201, k),
    again = await raju("hse/jsa", "POST", body, 201, k);
  assert.deepEqual([first.id === again.id, count()], [true, before + 1]);
  assert.ok(one("SELECT 1 x FROM core_audit WHERE entity='hse_jsa' AND record_id=?", first.id));
  const page = await raju("site/desk/" + item("WI-0101").id);
  assert.deepEqual([page.pages.safety, page.height, page.machines], [true, null, []]);
  assert.equal(getDeskItem(deps, { actor: actor("raju.b"), params: { id: item("WI-0106").id } }).height, 42000);
});

test("the chain stands in the migration and in the code, and the migration goes back", () => {
  const steps = JSON.parse(one("SELECT steps FROM wf_definitions WHERE id='QA_METHOD_STATEMENT:2' AND active=1").steps);
  assert.deepEqual(steps, chains.QA_METHOD_STATEMENT);
  const folder = mkdtempSync(join(tmpdir(), "hsp-"));
  try {
    const copy = openDatabase(join(folder, "copy.db")),
      columns = (table) => copy.prepare(`SELECT group_concat(name) c FROM pragma_table_info('${table}')`).get().c,
      shape = () => ["hse_hira", "hse_jsa", "hse_permit_types", "site_work_items", "qa_method_statements", "hse_contract_clauses"].map(columns);
    migrateUp(copy);
    const after = shape();
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_hse_risk_papers'").get()) migrateDown(copy);
    assert.ok(shape().every((c, n) => c !== after[n]));
    assert.deepEqual([copy.prepare("SELECT count(*) n FROM sqlite_master WHERE name='hse_jsa_crew'").get().n, copy.prepare("SELECT active FROM wf_definitions WHERE id='QA_METHOD_STATEMENT:1'").get().active], [0, 1]);
    migrateUp(copy);
    assert.deepEqual(shape(), after);
    copy.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});
