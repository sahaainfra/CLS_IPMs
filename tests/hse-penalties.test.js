import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk } from "../seeds/demo/hse.js";
import { seedHsePenaltyRows } from "../seeds/demo/hsePenalties.js";
import { get as getNote } from "../src/server/modules/ctr/debitNotes.js";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { arrange, decideArrangement, getArrangement } from "../src/server/modules/hse/arrangements.js";
import { decidePassOn, listClientPenalties, passOn, recordPenalty, setPenaltyState } from "../src/server/modules/hse/client.js";
import { scanGate } from "../src/server/modules/hse/gate.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { observationForm } from "../src/server/modules/hse/inspections.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { listPenalties } from "../src/server/modules/hse/penaltyMonth.js";
import { decideRules, listRules, requestRules } from "../src/server/modules/hse/penaltyRules.js";
import { decidePenalty, getObservation, proposePenalty, raiseObservation } from "../src/server/modules/hse/violations.js";
import { decideRemoval, letterPaper } from "../src/server/modules/hse/warnings.js";
import { addInduction, saveWorker, setWorkerState } from "../src/server/modules/hse/workers.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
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
  },
  option = (name, value) => call(putSettings, "ramesh.p", { key: name, projectId: lake, value, reason: "For this test" }),
  raise = (more = {}, who = "anil.r", k = key()) =>
    call(raiseObservation, who, { projectId: lake, kind: "UNSAFE_ACT", severity: "HIGH", finding: "Seen in a test", location: "Tower B, slab 15", place: spot[lake], workOrderId: order("WOP-0001"), ruleCode: "R-01", persons: 1, ...more }, undefined, k),
  page = (id, who = "anil.r") => call(getObservation, who, {}, { id }),
  rule = (more = {}) => ({ code: "R-01", words: "Helmet, shoes or vest not worn", unit: "DEFAULT", warns: true, removes: true, firstPaise: 0, secondPaise: 300000, thirdPaise: 700000, ...more }),
  ask = (more = {}, who = "naveen.t") => call(requestRules, who, { projectId: lake, scope: "COMPANY", reason: "Our own rates", rules: [rule()], ...more }),
  yes = (fn, id, ...who) => who.map((w) => call(fn, w, { action: "approve" }, { id })).at(-1),
  notes = (id) => all("SELECT kind,state,amount_paise FROM ctr_debit_notes WHERE source_id=?", id),
  posted = (id) => all("SELECT event_name,amount_paise FROM core_posting_queue WHERE doc_id=?", id);
let desk,
  shot = 0;
const photo = (who, project) => desk.photo(who, project, "hsv-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "));
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = hseDesk(db, { mode: "test", demo: true });
});

test("the demo of December: two penalties with their debit notes, one warning, the client's penalty", () => {
  const both = call(listPenalties, "mahesh.r", { month: "2026-12" });
  assert.deepEqual([both.month, both.on, both.projects.map((p) => p.code)], ["2026-12", true, [lake, bridge]]);
  assert.deepEqual([both.instances, both.warnings, both.proposed, both.approvedPaise, both.recoveredPaise, both.clientPaise], [5, 1, 0, 1200000, 0, 1000000]);
  assert.deepEqual(
    both.rows.filter((r) => ["OBS-0451", "OBS-0447", "OBS-0438"].includes(r.reference)).map((r) => [r.reference, r.party, r.ruleCode, r.instanceNo, r.working.count, r.working.unitPaise, r.working.amountPaise, r.working.from, r.penaltyState, r.debitNote, r.debitNoteState, !!r.letterId]),
    [
      ["OBS-0451", "Bhavani Constructions", "R-02", 1, 2, 500000, 1000000, "WORK_ORDER", "APPROVED", "SDN-0004", "Draft", false],
      ["OBS-0447", "Krishna Piling", "R-01", 2, 1, 200000, 200000, "SCHEDULE", "APPROVED", "SDN-0005", "Acknowledged", false],
      ["OBS-0438", "Krishna Piling", "R-01", 1, 1, 0, 0, "SCHEDULE", "NONE", null, null, true],
    ],
  );
  const krishna = both.parties.find((p) => p.party === "Krishna Piling");
  assert.deepEqual([krishna.projectId, krishna.instances, krishna.warnings, krishna.approvedPaise, krishna.rules.map((r) => [r.code, r.count]), krishna.notes], [bridge, 3, 1, 200000, [["R-01", 2], ["R-05", 1]], { Acknowledged: 1 }]);
  assert.deepEqual([lake, bridge].map((projectId) => call(listPenalties, "mahesh.r", { projectId }).approvedPaise), [1000000, 200000]);
  // The note says what was counted: two workers at the rate of the order.
  const note = one("SELECT detail,wbs_code FROM ctr_debit_notes WHERE reference='SDN-0004'"),
    [line] = JSON.parse(note.detail).lines;
  assert.deepEqual([line.quantityMilli, line.unit, line.ratePaise, line.amountPaise], [2000, "worker", 500000, 1000000]);
  assert.equal(one("SELECT representative n FROM ctr_debit_notes WHERE reference='SDN-0005'").n, "Ramakrishna P");
  const [csp] = call(listClientPenalties, "ramesh.p", { projectId: lake }).rows;
  assert.deepEqual([csp.reference, csp.backState, csp.party, csp.waitingWith, csp.can.decide], ["CSP-0001", "WAITING", "Bhavani Constructions", ["Ramesh P"], true]);
  fails(() => call(listPenalties, "mahesh.r", { month: "2026-13" }), 422, "Check the month");
  assert.equal(call(listPenalties, "mahesh.r", { month: "2026-11" }).rows.length, 0);
  assert.equal(seedHsePenaltyRows(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedHsePenaltyRows(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});

test("with the option off a violation is recorded and warned, and nothing else is made", () => {
  undone(() => {
    option("hse.opt.penalties", false);
    const before = [all("SELECT count(*) FROM ctr_debit_notes"), all("SELECT count(*) FROM core_posting_queue")],
      workers = [one("SELECT id FROM hse_workers WHERE code='BHV-W-101'").id],
      made = [1, 2, 3].map(() => raise({ workerIds: workers }));
    // Also the rule that costs something the first time is a warning here.
    made.push(raise({ ruleCode: "R-02", persons: 2 }));
    for (const x of made) assert.deepEqual([!!x.letter, x.removals, x.penalty.on, x.penalty.can.propose], [true, [], false, false]);
    fails(() => call(proposePenalty, "anil.r", {}, { id: made[1].id }), 409, "Penalties are off for this project");
    fails(() => call(arrange, "anil.r", { words: "Rail fixed", lines: [] }, { id: made[1].id }), 409, "Penalties are off for this project");
    assert.deepEqual([all("SELECT count(*) FROM ctr_debit_notes"), all("SELECT count(*) FROM core_posting_queue")], before);
    // Nor for a penalty of the client, also when it waited while the option was switched off.
    const { id } = one("SELECT id FROM hse_client_penalties");
    fails(() => call(decidePassOn, "ramesh.p", { result: "FULL" }, { id }), 409, "Penalties are off for this project");
    fails(() => call(recordPenalty, "naveen.t", { projectId: lake, noticeOn: "2026-12-18", firm: "Client", words: "Net", location: "Roof", amountPaise: 100 }), 409, "Penalties are off for this project");
    undone(() => assert.equal(call(decidePassOn, "ramesh.p", { result: "OURS", reason: "It was our own work" }, { id }).backState, "OURS"));
    // A letter of a project without penalties names no amount.
    assert.deepEqual(all("SELECT DISTINCT next_paise FROM hse_warning_letters WHERE project_id=?", lake), [[null]]);
    assert.equal(call(listPenalties, "ramesh.p", { projectId: lake }).on, false);
  });
});

test("the server works out the amount by rule, time, persons and days", () => {
  undone(() => {
    const of = (x) => [x.instanceNo, x.penalty.working.unitPaise, x.penalty.working.count, x.penalty.working.amountPaise];
    assert.deepEqual([raise(), raise(), raise(), raise()].map(of), [[1, 0, 1, 0], [2, 200000, 1, 200000], [3, 500000, 1, 500000], [4, 500000, 1, 500000]]);
    const two = raise({ ruleCode: "R-02", persons: 3 });
    assert.deepEqual(of(two), [2, 500000, 3, 1500000]);
    // Fewer with a reason, never more than the record has.
    fails(() => call(proposePenalty, "anil.r", { count: 4 }, { id: two.id }), 422, "Not more than the record has");
    fails(() => call(proposePenalty, "anil.r", { amountPaise: 1500001 }, { id: two.id }), 422, "The penalty is not higher than the schedule gives");
    fails(() => call(proposePenalty, "anil.r", { amountPaise: 1000000 }, { id: two.id }), 422, "Give a reason");
    fails(() => call(proposePenalty, "anil.r", { offline: { madeAt: new Date(clock()).toISOString() } }, { id: two.id }), 409);
    // Each day after the time to act is over, until the action.
    const dirty = raise({ kind: "UNSAFE_CONDITION", severity: "CRITICAL", ruleCode: "R-06", persons: undefined });
    assert.deepEqual(of(dirty), [1, 200000, 1, 200000]);
    advance(3 * 86400000);
    assert.deepEqual(of(page(dirty.id)), [1, 200000, 3, 600000]);
    const tool = raise({ kind: "UNSAFE_CONDITION", ruleCode: "R-05", persons: undefined });
    assert.equal(call(proposePenalty, "anil.r", { count: 2 }, { id: tool.id }).penalty.proposedPaise, 400000);
  });
});

test("the table of a work order goes before the company, and a new rate counts for later violations only", () => {
  undone(() => {
    const old = raise({ ruleCode: "R-02", persons: 2 });
    advance(60000);
    const change = ask({ scope: "WORK_ORDER", workOrderId: order("WOP-0001"), rules: [rule({ code: "r-02", words: "Harness not anchored", unit: "WORKER", warns: false, removes: false, firstPaise: 800000, secondPaise: 800000, thirdPaise: 900000 })] });
    assert.deepEqual([change.state, change.with, change.rules[0].before.firstPaise], ["SUBMITTED", ["Ramesh P"], 500000]);
    fails(() => ask({ scope: "WORK_ORDER", workOrderId: order("WOP-0001"), rules: [rule({ code: "R-02", warns: false, firstPaise: 1 })] }), 409, "A change of this rule waits for approval already");
    fails(() => yes(decideRules, change.id, "mahesh.r"), 403);
    assert.equal(yes(decideRules, change.id, "ramesh.p").state, "SUBMITTED");
    assert.equal(raise({ ruleCode: "R-02", persons: 1 }).penalty.working.unitPaise, 500000);
    assert.equal(yes(decideRules, change.id, "mahesh.r").state, "APPROVED");
    const next = raise({ ruleCode: "R-02", persons: 1 });
    assert.deepEqual([next.penalty.working.unitPaise, next.penalty.working.from, next.penalty.working.revision, next.penalty.working.demoRate], [900000, "WORK_ORDER", 1, false]);
    assert.equal(page(old.id).penalty.working.unitPaise, 500000);
    // Krishna Piling has no table: the company's rate.
    const other = call(raiseObservation, "farhan.s", { projectId: bridge, kind: "UNSAFE_ACT", severity: "HIGH", finding: "No belt", location: "Pier P6", place: spot[bridge], workOrderId: order("WOP-0002"), ruleCode: "R-02", persons: 1 });
    assert.deepEqual([other.penalty.working.unitPaise, other.penalty.working.from, other.penalty.working.demoRate], [500000, "SCHEDULE", true]);
    assert.deepEqual(call(observationForm, "anil.r", { projectId: lake }).parties.find((p) => p.reference === "WOP-0001").rules.map((r) => r.words), ["Harness not anchored"]);
  });
});

test("the company standard: asked by the Safety Manager, in force after the Project Director", () => {
  undone(() => {
    const list = () => call(listRules, "naveen.t", { projectId: lake });
    assert.deepEqual([list().confirmed, list().company.length, list().company.every((r) => r.demoRate), list().orders.find((o) => o.reference === "WOP-0001").rules.length], [false, 7, true, 1]);
    fails(() => ask({}, "anil.r"), 403);
    fails(() => ask({ rules: [] }), 422, "Check the rules");
    fails(() => ask({ rules: [rule({ firstPaise: 100 })] }), 422, "A warning has no amount, and every other first time has one");
    fails(() => ask({ rules: [rule({ thirdPaise: 100 })] }), 422, "The amount does not fall the next time");
    fails(() => ask({ reason: "" }), 422, "Give a reason");
    fails(() => ask({ scope: "WORK_ORDER", workOrderId: order("WOP-0002") }), 422, "Choose an approved work order");
    const change = ask();
    assert.deepEqual([change.with, list().waiting.length, list().company[0].secondPaise], [["Mahesh R"], 1, 200000]);
    fails(() => call(decideRules, "mahesh.r", { action: "return" }, { id: change.id }), 422, "Send back requires at least five characters");
    assert.equal(call(decideRules, "mahesh.r", { action: "return", comment: "Too high" }, { id: change.id }).sentBack, "Too high");
    yes(decideRules, ask().id, "mahesh.r");
    const [r] = list().company;
    assert.deepEqual([r.code, r.revision, r.secondPaise, r.demoRate, list().confirmed], ["R-01", 1, 300000, false, false]);
    // When every rate is the company's own the page no longer asks for them.
    yes(decideRules, ask({ rules: list().company.filter((x) => x.demoRate).map(({ id, ...x }) => ({ ...x, demoRate: false })) }).id, "mahesh.r");
    assert.equal(list().confirmed, true);
    // A rule that is not used any more.
    yes(decideRules, ask({ rules: [{ code: "R-07", end: true }] }).id, "mahesh.r");
    assert.deepEqual([list().company.length, one("SELECT count(*) n FROM hse_penalty_rules WHERE code='R-07' AND state='ACTIVE'").n], [6, 0]);
    fails(() => raise({ ruleCode: "R-07" }), 422, "Choose a rule of the schedule");
  });
});

test("the first time of a warning rule makes a letter and no money", async () => {
  const x = raise();
  assert.deepEqual([x.instanceNo, x.penalty.working.warning, x.letter.format, x.penalty.can.propose], [1, true, "CLS/HSE/F-07", false]);
  fails(() => call(proposePenalty, "anil.r", {}, { id: x.id }), 422, "The first time is a written warning and has no amount");
  assert.deepEqual([notes(x.id), posted(x.id), one("SELECT next_paise n FROM hse_warning_letters WHERE observation_id=?", x.id).n], [[], [], 200000]);
  const paper = await letterPaper(deps, { actor: actor("anil.r"), params: { id: x.letter.id }, query: {} });
  assert.ok((paper.bytes ?? paper.body ?? paper.pdf).length > 1000);
  await assert.rejects(async () => letterPaper(deps, { actor: actor("farhan.s"), params: { id: x.letter.id }, query: {} }), { status: 404 });
  // Without the option "Warning first" the first time costs what the second time costs.
  undone(() => {
    option("hse.opt.warning_stages", { on: false, days: 30 });
    const y = raise({ ruleCode: "R-01", workOrderId: order("WOP-0001") });
    assert.deepEqual([y.letter, y.penalty.working.warning, y.penalty.working.amountPaise], [null, false, 200000]);
  });
  db.prepare("DELETE FROM hse_warning_letters WHERE observation_id=?").run(x.id);
  db.prepare("UPDATE hse_observations SET deleted_at=? WHERE id=?").run("2026-12-18", x.id);
});

test("the steps of a penalty, the Project Director from one lakh, and one debit note", () => {
  undone(() => {
    const small = raise({ ruleCode: "R-02", persons: 2 }),
      k = key();
    call(proposePenalty, "anil.r", {}, { id: small.id }, k);
    assert.deepEqual(notes(small.id), []);
    fails(() => yes(decidePenalty, small.id, "ramesh.p"), 403);
    yes(decidePenalty, small.id, "naveen.t");
    const done = yes(decidePenalty, small.id, "ramesh.p");
    assert.deepEqual([done.penalty.state, done.penalty.debitNoteState, notes(small.id), posted(small.id)], ["APPROVED", "Draft", [["SAFETY_PENALTY", "DRAFT", 1000000]], [["hse.post.penalty_recovery", 1000000]]]);
    fails(() => call(proposePenalty, "anil.r", {}, { id: small.id }), 409, "This penalty is proposed already");
    // 19 men stay with the Project Manager, 20 men go to the Project Director.
    for (const [persons, next] of [[19, []], [20, ["Mahesh R"]]]) {
      const x = raise({ ruleCode: "R-02", persons });
      call(proposePenalty, "anil.r", {}, { id: x.id });
      yes(decidePenalty, x.id, "naveen.t");
      assert.deepEqual(yes(decidePenalty, x.id, "ramesh.p").penalty.waitingWith, next);
      assert.equal(notes(x.id).length, next.length ? 0 : 1);
    }
  });
});

test("the third time of one worker puts the worker on the removal list, and the gate refuses", () => {
  undone(() => {
    const w = call(saveWorker, "anil.r", { projectId: lake, code: "BHV-W-901", name: "Test T", trade: "Helper", subcontractorId: one("SELECT subcontractor_id id FROM ctr_work_orders WHERE reference='WOP-0001'").id }),
      induct = (from) => call(addInduction, "anil.r", { from, validTo: "2027-06-30" }, { id: w.id }),
      scan = () => call(scanGate, "raju.b", { projectId: lake, code: "BHV-W-901" }),
      state = () => one("SELECT state,version FROM hse_workers WHERE id=?", w.id);
    induct("2026-12-18");
    assert.equal(scan().result, "ALLOWED");
    const [, second, third] = [1, 2, 3].map(() => raise({ workerIds: [w.id] }));
    assert.deepEqual(second.removals, []);
    const [x] = third.removals;
    assert.deepEqual([x.code, x.times, x.state, x.with, state().state], ["BHV-W-901", 3, "WAITING", ["Ramesh P"], "ACTIVE"]);
    // While it waits, a fourth time asks nothing again.
    assert.deepEqual(raise({ workerIds: [w.id] }).removals, []);
    fails(() => yes(decideRemoval, x.id, "anil.r"), 403);
    undone(() => assert.deepEqual([call(decideRemoval, "ramesh.p", { action: "return", comment: "He was told wrongly" }, { id: x.id }).state, state().state], ["KEPT", "ACTIVE"]));
    assert.equal(yes(decideRemoval, x.id, "ramesh.p").state, "APPROVED");
    assert.deepEqual([state().state, scan().result], ["REMOVED", "REFUSED"]);
    const back = (who) => call(setWorkerState, who, { state: "ACTIVE", version: state().version }, { id: w.id });
    fails(() => back("anil.r"), 403);
    fails(() => back("naveen.t"), 422, "The worker takes the induction again first");
    advance(3600000);
    induct("2026-12-18");
    back("naveen.t");
    assert.deepEqual([scan().result, one("SELECT state FROM hse_worker_removals WHERE id=?", x.id).state], ["ALLOWED", "LIFTED"]);
  });
  // The Project Manager who saw it does not decide it: the Project Director does.
  undone(() => {
    const w = one("SELECT id FROM hse_workers WHERE code='BHV-W-101'").id,
      made = [1, 2, 3].map(() => raise({ workerIds: [w] }, "ramesh.p"));
    assert.deepEqual(made[2].removals[0].with, ["Mahesh R"]);
  });
});

test("a safety arrangement at the cost of the party: our own records, once, and one debit note", () => {
  undone(() => {
    seedSiteLabourRows(db, { mode: "test", demo: true });
    const open = raise({ kind: "UNSAFE_CONDITION", severity: "CRITICAL", ruleCode: "R-04", persons: undefined, seenAt: "2026-12-16T03:00:00.000Z" }),
      fresh = raise({ kind: "UNSAFE_CONDITION", ruleCode: "R-04", persons: undefined }),
      at = (id, who = "anil.r") => call(getArrangement, who, {}, { id });
    assert.deepEqual([at(fresh.id).can.arrange, at(fresh.id).sources], [false, null]);
    fails(() => call(arrange, "anil.r", { words: "Rail fixed", lines: [{ kind: "VENDOR", words: "Net", paper: "Bill 7", amountPaise: 100 }] }, { id: fresh.id }), 409, "The party still has time to act");
    const labour = at(open.id).sources.LABOUR.find((l) => l.reference === "DLR-0032" && l.words === "Carpenter");
    assert.deepEqual([labour.left, labour.amount], [4000, 360000]);
    const lines = [{ kind: "LABOUR", sourceId: labour.id, quantityMilli: 1000 }, { kind: "VENDOR", words: "Safety net, one day", paper: "Bill 118", amountPaise: 250000 }],
      send = (more = {}) => call(arrange, "anil.r", { words: "Our gang fixed the guard rail at grid F", lines, ...more }, { id: open.id });
    fails(() => send({ lines: [{ ...lines[0], quantityMilli: 4001 }] }), 422, "Not more than the record has left");
    fails(() => send({ lines: [lines[0], lines[0]] }), 422, "Each record stands once");
    fails(() => send({ lines: [{ ...lines[1], paper: "" }] }), 422, "Name the bill or order of the vendor");
    const x = send();
    assert.deepEqual([x.amountPaise, x.lines.map((l) => l.amountPaise), x.with], [340000, [90000, 250000], ["Ramesh P"]]);
    fails(() => send(), 409, "The cost of this arrangement is asked for already");
    call(decideArrangement, "ramesh.p", { action: "return", comment: "One carpenter was there half a day" }, { id: x.id });
    const again = send({ version: 2, lines: [{ ...lines[0], quantityMilli: 500 }, lines[1]] });
    fails(() => yes(decideArrangement, x.id, "naveen.t"), 403);
    undone(() => {
      db.exec("UPDATE site_daily_labour SET reversed_at='2026-12-18' WHERE reference='DLR-0032'");
      fails(() => yes(decideArrangement, x.id, "ramesh.p"), 409, "A record of this cost was taken back. Send it back for a new one");
    });
    const done = yes(decideArrangement, again.id, "ramesh.p"),
      record = one("SELECT record_id id FROM hse_arrangements WHERE id=?", x.id).id;
    assert.deepEqual([done.state, done.amountPaise, !!done.debitNote, notes(record), posted(record)], ["APPROVED", 295000, true, [["SAFETY_PENALTY", "DRAFT", 295000]], [["hse.post.safety_arrangement_recovery", 295000]]]);
    // The penalty of the violation itself stays apart, and the record is no violation.
    assert.deepEqual([page(open.id).penalty.can.propose, call(listPenalties, "ramesh.p", { projectId: lake }).rows.some((r) => r.id === record)], [true, false]);
    // What one arrangement took is not there for the next one.
    const next = raise({ kind: "UNSAFE_CONDITION", severity: "CRITICAL", ruleCode: "R-04", persons: undefined, seenAt: "2026-12-16T03:30:00.000Z" });
    assert.equal(at(next.id).sources.LABOUR.find((l) => l.id === labour.id).left, 3500);
  });
});

test("a penalty of the client: its notice, its party, the decision and one debit note with the notice", () => {
  undone(() => {
    const near = raise({ kind: "UNSAFE_CONDITION", ruleCode: "R-04", persons: undefined, location: "Tower B, slab 15", seenAt: "2026-12-17T04:00:00.000Z" }),
      fileId = photo("naveen.t", lake),
      record = (more = {}) => call(recordPenalty, "naveen.t", { projectId: lake, noticeNo: "SC/HSE/44", noticeOn: "2026-12-18", firm: "Spectrum Consultants", words: "Net missing", location: "Tower B, slab 15", amountPaise: 1000000, fileId, ...more });
    fails(() => record({ observationId: seen("OBS-0447").id }), 422, "Choose an observation of this project");
    fails(() => call(recordPenalty, "anil.r", { projectId: lake }), 403);
    const x = record();
    // The party of the place and the time, and of the observation where one is named.
    assert.deepEqual([x.proposal.party, x.proposal.why, !!x.notice, x.can.passOn], ["Bhavani Constructions", near.reference, true, true]);
    assert.equal(record({ fileId: undefined, location: "Elsewhere", observationId: seen("OBS-0451").id }).proposal.why, "OBS-0451");
    assert.equal(record({ fileId: undefined, location: "Elsewhere" }).proposal, null);
    const state = (next, more = {}) => call(setPenaltyState, "naveen.t", { state: next, version: one("SELECT version v FROM hse_client_penalties WHERE id=?", x.id).v, ...more }, { id: x.id });
    fails(() => state("DEDUCTED", { bill: "RA-18", on: "2026-12-18" }), 409, "This is not possible in the present state");
    state("REPLIED");
    state("ACCEPTED");
    fails(() => state("DEDUCTED"), 422, "Write the number of our bill");
    const taken = state("DEDUCTED", { bill: "RA-18", on: "2026-12-18" });
    assert.deepEqual([taken.stateWord, taken.ourBillNo, posted(x.id)], ["Deducted by the client", "RA-18", [["hse.post.client_penalty", 1000000]]]);
    call(passOn, "naveen.t", { workOrderId: x.proposal.workOrderId, reason: "The net was the work of Bhavani" }, { id: x.id });
    const done = call(decidePassOn, "ramesh.p", { result: "FULL" }, { id: x.id });
    assert.deepEqual([done.backState, done.debitNoteState, notes(done.observationId)], ["RECOVERED", "Draft", [["SAFETY_PENALTY", "DRAFT", 1000000]]]);
    fails(() => call(decidePassOn, "ramesh.p", { result: "FULL" }, { id: x.id }), 409);
    // The Quantity Surveyor sees the notice on the debit note.
    assert.deepEqual(getNote(deps, { actor: actor("pavan.r"), params: { id: done.debitNote } }).photos.map((p) => p.id), [fileId]);
    // Recovered from one party: the next number of the demo is SDN-0006.
    assert.equal(done.debitNote, "SDN-0006");
  });
});

test("no right and another project are refused, also without a project", async () => {
  const kiran = await login("kiran.j"),
    farhan = await login("farhan.s"),
    ramesh = await login("ramesh.p");
  for (const path of ["penalties", "penalty-rules", "client-penalties"])
    for (const q of ["", "?projectId=" + lake]) await kiran("hse/" + path + q, "GET", undefined, 403);
  await farhan("hse/penalties?projectId=" + lake, "GET", undefined, 403);
  await farhan("hse/client-penalties?projectId=" + lake, "GET", undefined, 403);
  const id = seen("OBS-0452").id,
    csp = one("SELECT id FROM hse_client_penalties").id;
  await kiran(`hse/observations/${id}/penalty`, "POST", {}, 403);
  await kiran(`hse/observations/${id}/arrangement`, "GET", undefined, 403);
  await farhan(`hse/observations/${id}/penalty`, "POST", {}, 404);
  await farhan(`hse/client-penalties/${csp}/back-to-back`, "POST", {}, 403);
  await ramesh("hse/penalty-rules", "POST", { projectId: lake }, 403);
  await ramesh("hse/client-penalties", "POST", { projectId: lake }, 403);
  const answer = await ramesh("hse/penalties?month=2026-12");
  assert.deepEqual([answer.projects.map((p) => p.code), answer.approvedPaise], [[lake], 1000000]);
  assert.equal((await ramesh("hse/penalty-rules?projectId=" + lake)).company.length, 7);
  // The same request twice is one change.
  const sent = { projectId: lake, scope: "PROJECT", reason: "For this test", rules: [rule({ code: "R-20" })] },
    naveen = await login("naveen.t"),
    again = key(),
    first = await naveen("hse/penalty-rules", "POST", sent, 201, again);
  assert.equal((await naveen("hse/penalty-rules", "POST", sent, 201, again)).id, first.id);
  assert.equal(one("SELECT count(*) n FROM hse_penalty_rule_changes WHERE rules_json LIKE '%R-20%'").n, 1);
});

test("the migration goes back and comes again with the rows that were there", () => {
  const folder = mkdtempSync(join(tmpdir(), "hsv-"));
  try {
    const path = join(folder, "copy.db");
    db.prepare("VACUUM INTO ?").run(path);
    const copy = openDatabase(path),
      count = () => ["hse_observations", "hse_client_penalties", "ctr_debit_notes"].map((t) => copy.prepare(`SELECT count(*) n FROM ${t}`).get().n),
      before = count();
    while (copy.prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_hse_penalties'").get()) migrateDown(copy);
    assert.equal(copy.prepare("SELECT 1 FROM sqlite_master WHERE name='hse_warning_letters'").get(), undefined);
    assert.deepEqual([count(), copy.prepare("SELECT count(*) n FROM hse_penalty_rules").get().n], [before, 7]);
    migrateUp(copy);
    assert.deepEqual(count(), before);
    copy.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});
