import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk } from "../seeds/demo/hse.js";
import { seedHseWorkerRows } from "../seeds/demo/hseWorkers.js";
import { checklist } from "../src/server/modules/bill/checklist.js";
import { optionsOf } from "../src/server/modules/bill/options.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { dayCounts, gateDay, gateList, inductionCover, scanGate } from "../src/server/modules/hse/gate.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { bookWorker, cancelSession, getSession, inductionPage, planSession, saveContent, takeResult } from "../src/server/modules/hse/induction.js";
import { listLabour, renewLabour, saveLabour, submitLabour } from "../src/server/modules/hse/labourDocuments.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { hseRoutes } from "../src/server/modules/hse/routes.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { absentees, holdTalk, listTalks, planTopic, suggestTopic } from "../src/server/modules/hse/talks.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { expiryAlerts, listWorkers } from "../src/server/modules/hse/workerRegister.js";
import { addCertificate, addInduction, addMedical, bookRefresher, getWorker, newCertificate, saveWorker, setWorkerState } from "../src/server/modules/hse/workers.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { store } from "../src/server/modules/updates/store.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
import { prepare, validateSize } from "../src/server/platform/files/media.js";
import { alertOf } from "../src/shared/hseWorkers.js";
import { seedTwoProjects } from "../seeds/demo/two-projects.js";
const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  worker = (code) => one("SELECT * FROM hse_workers WHERE code=?", code),
  gates = () => one("SELECT count(*) n FROM hse_gate_log WHERE gate='GATE'").n,
  scope = (projectId, who = "anil.r") => hseScope(deps, actor(who), projectId, "hse.worker.view", "ff.hse.p2105"),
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
  scan = (code, more = {}, who = "raju.b") => call(scanGate, who, { projectId: lake, code, ...more }),
  words = (x) => x.reasons.map((r) => r.words),
  option = (projectId, name, value) =>
    call(putSettings, projectId === lake ? "ramesh.p" : "venkat.s", { key: name, projectId, value, reason: "For this test" });
let desk,
  shot = 0;
const photo = (who, project) =>
  desk.photo(who, project, "hsw-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "));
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

test("the demo of 18 Dec 2026: gate, certificates, talks and our papers", () => {
  const lakeGate = call(gateDay, "anil.r", { projectId: lake }),
    bridgeGate = call(gateDay, "farhan.s", { projectId: bridge });
  assert.deepEqual(lakeGate.counts, { scanned: 128, allowed: 126, inducted: 126, refused: 2, coverBp: 9844 });
  assert.deepEqual(bridgeGate.counts, { scanned: 61, allowed: 61, inducted: 61, refused: 0, coverBp: 10000 });
  assert.deepEqual(
    lakeGate.refused.map((x) => [x.code, x.reasons, x.next.at]).sort(),
    ["BHV-W-131", "BHV-W-132"].map((c) => [c, ["Induction not done"], "2026-12-18T06:00:00.000Z"]),
  );
  // The figure of the dashboard (ERP-116): 126 of 128.
  assert.deepEqual(inductionCover(scope(lake)), { inducted: 126, scanned: 128, bp: 9844 });
  const ends = (who, projectId) => call(expiryAlerts, who, { projectId }).rows.map((x) => [x.type, x.code, x.validTo, x.alert, x.refresherOn ?? x.renewalAppliedOn ?? null]);
  assert.deepEqual(ends("anil.r", lake), [
    ["CERTIFICATE", "BHV-W-114", "2026-12-12", "OVER", "2026-12-20"],
    ["CERTIFICATE", "BHV-W-121", "2026-12-12", "OVER", "2026-12-20"],
  ]);
  assert.deepEqual(ends("farhan.s", bridge), [
    ["CERTIFICATE", "CLS-W-231", "2027-01-09", "30", null],
    ["LABOUR_DOCUMENT", "DEMO-NH44-B-LABO", "2026-12-31", "30", "2026-12-10"],
  ]);
  const talk = (who, projectId) => call(listTalks, who, { projectId }).rows.map((x) => [x.reference, x.topic, x.present, x.named, x.source?.reference ?? null]);
  assert.deepEqual(talk("anil.r", lake), [["TBT-0418", "Edge protection", 118, 118, "INC-0063"]]);
  assert.deepEqual(talk("farhan.s", bridge), [["TBT-0236", "Working near excavations", 58, 58, null]]);
  const papers = (who, projectId) => call(listLabour, who, { projectId }).projects[0];
  for (const [who, p, licence] of [["ramesh.p", lake, "Valid"], ["venkat.s", bridge, "Ends soon"]]) {
    const x = papers(who, p);
    assert.deepEqual([x.documents.length, x.missing, x.held, x.documents.every((d) => d.submittedOn === "2026-11-06")], [6, [], false, true]);
    assert.equal(x.documents.find((d) => d.kind === "LABOUR_LICENCE").word, licence);
  }
  // A second run adds nothing.
  assert.equal(seedHseWorkerRows(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedHseWorkerRows(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});

test("the gate refuses without induction, with an unfit medical check and on the removal list, with every reason", () => {
  undone(() => {
    const before = gates(),
      ok = scan("BHV-W-087");
    assert.deepEqual([ok.result, ok.worker.party, ok.worker.inductedTo, ok.worker.medical, ok.reasons, ok.next], ["ALLOWED", "Bhavani Constructions", "2027-11-09", { result: "FIT", validTo: "2027-05-09" }, [], null]);
    assert.equal(gates(), before);
    const no = scan("bhv-w-131 ");
    assert.deepEqual([no.result, words(no), no.next.at, no.next.place, no.counts], ["REFUSED", ["Induction not done"], "2026-12-18T06:00:00.000Z", "Training room, main gate", { scanned: 128, allowed: 126, inducted: 126, refused: 2 }]);
    assert.equal(gates(), before + 1);
    assert.deepEqual({ ...one("SELECT gate,worker_id,reason,day FROM hse_gate_log ORDER BY rowid DESC LIMIT 1") }, { gate: "GATE", worker_id: worker("BHV-W-131").id, reason: "Induction not done", day: "2026-12-18" });
    // One booking, however often the card is read.
    assert.equal(call(getSession, "anil.r", {}, { id: no.next.id }).workers.length, 2);
    // Two reasons at once: unfit, and on the removal list.
    const w = worker("BHV-W-105");
    call(addMedical, "anil.r", { from: "2026-12-18", validTo: "2027-06-01", result: "UNFIT" }, { id: w.id });
    assert.deepEqual(words(scan("BHV-W-105")), ["The medical check says unfit"]);
    call(setWorkerState, "anil.r", { version: w.version, state: "REMOVED", reason: "Third time without harness" }, { id: w.id });
    const both = scan("BHV-W-105");
    assert.deepEqual([both.result, words(both), both.next, both.counts.allowed], ["REFUSED", ["On the removal list", "The medical check says unfit"], null, 125]);
    // The induction is over: the same way to the next one.
    db.prepare("UPDATE hse_inductions SET held_on='2025-12-01',valid_to='2026-12-01' WHERE worker_id=?").run(worker("BHV-W-106").id);
    const over = scan("BHV-W-106");
    assert.deepEqual([words(over), over.next.at], [["The induction ended on 1 Dec 2026"], "2026-12-18T06:00:00.000Z"]);
    assert.equal(inductionCover(scope(lake)).inducted, 124);
    // A card of nobody: refused, in the log, and in no count of workers.
    const nobody = scan("XYZ-1");
    assert.deepEqual([nobody.result, words(nobody), nobody.worker, nobody.counts.scanned], ["REFUSED", ["This card is not known at this site"], null, 128]);
    assert.equal(one("SELECT reason FROM hse_gate_log ORDER BY rowid DESC LIMIT 1").reason, "XYZ-1: This card is not known at this site");
    // A worker of the other site is not known here.
    assert.equal(scan("KRP-W-001").worker, null);
    fails(() => scan("<b>"), 422, "This is not the card of a worker");
    fails(() => scan(""), 422, "This is not the card of a worker");
    // Text in front of the code on the card.
    assert.equal(scan("CLS-W:BHV-W-087").result, "ALLOWED");
  });
});

test("with the option Marked a worker without induction is let in and marked, others stay refused", () => {
  undone(() => {
    option(lake, "hse.opt.induction_gate", "FLAGGED");
    const x = scan("BHV-W-131");
    assert.deepEqual([x.result, x.reasons, x.marks.map((m) => m.words), x.next.at], ["ALLOWED", [], ["Induction not done"], "2026-12-18T06:00:00.000Z"]);
    // Let in, and still not covered by an induction.
    assert.deepEqual(x.counts, { scanned: 128, allowed: 127, inducted: 126, refused: 1 });
    const w = worker("BHV-W-132");
    call(setWorkerState, "anil.r", { version: w.version, state: "REMOVED", reason: "Third time without harness" }, { id: w.id });
    assert.deepEqual(words(scan("BHV-W-132")), ["On the removal list"]);
  });
});

test("the labour licence of a subcontractor limits who comes in", () => {
  undone(() => {
    const { subcontractor_id: firm } = worker("BHV-W-087"),
      row = one("SELECT * FROM ctr_subcontractor_requests WHERE id=(SELECT json_extract(categories,'$.requestId') FROM ctr_subcontractors WHERE id=?)", firm),
      allow = (workers) => db.prepare("UPDATE ctr_subcontractor_requests SET proposal=? WHERE id=?").run(JSON.stringify({ ...JSON.parse(row.proposal), workers }), row.id),
      add = (code) => {
        const w = call(saveWorker, "anil.r", { projectId: lake, code, trade: "Helper", subcontractorId: firm });
        call(addInduction, "anil.r", { from: "2026-12-18", validTo: "2027-12-17" }, { id: w.id });
      };
    ["BHV-W-301", "BHV-W-302"].forEach(add);
    // 69 of this firm are in today.
    allow(70);
    assert.equal(scan("BHV-W-301").result, "ALLOWED");
    assert.equal(scan("BHV-W-301").result, "ALLOWED");
    assert.deepEqual(words(scan("BHV-W-302")), ["The labour licence of the subcontractor is for 70 workers"]);
    allow(71);
    assert.equal(scan("BHV-W-302").result, "ALLOWED");
    // Our own workers are not on that licence.
    allow(1);
    assert.equal(scan("CLS-W-001").result, "ALLOWED");
  });
});

test("a worker whom only HR knows comes over with the first card and goes to the induction", () => {
  undone(() => {
    const x = scan("W1155"),
      hr = one("SELECT * FROM hr_people WHERE code='W1155'");
    assert.deepEqual([x.result, words(x), x.worker.name, x.worker.trade, x.next.at], ["REFUSED", ["Induction not done"], hr.name, hr.trade, "2026-12-18T06:00:00.000Z"]);
    assert.equal(call(listWorkers, "anil.r", { projectId: lake, list: "new" }).total, 3);
    // The staff do not come through this gate.
    assert.equal(scan("E1001").worker, null);
  });
});

test("a phone without signal answers from its list, and the server judges the card for its time", async () => {
  const list = call(gateList, "raju.b", { projectId: lake }),
    row = (code) => list.rows.find((x) => x.worker.code === code);
  assert.deepEqual([list.rows.length, row("BHV-W-087").result, row("BHV-W-131").result, row("BHV-W-131").next.at], [128, "ALLOWED", "REFUSED", "2026-12-18T06:00:00.000Z"]);
  // Nothing about health beyond the word, also not for the phone.
  assert.deepEqual(row("CLS-W-057").worker.medical, { result: "RESTRICTED", validTo: "2027-05-09" });
  undone(() => {
    const late = scan("BHV-W-131", { offline: { madeAt: "2026-12-17T03:00:00.000Z" }, shownResult: "ALLOWED" });
    assert.deepEqual([late.at, late.differs, late.counts], ["2026-12-17T03:00:00.000Z", true, { scanned: 1, allowed: 0, inducted: 0, refused: 1 }]);
    const saved = one("SELECT day,entered_offline,shown_result FROM hse_gate_scans ORDER BY rowid DESC LIMIT 1");
    assert.deepEqual({ ...saved }, { day: "2026-12-17", entered_offline: 1, shown_result: "ALLOWED" });
    assert.equal(dayCounts(scope(lake)).scanned, 128);
    fails(() => scan("BHV-W-087", { offline: { madeAt: "2026-12-01T03:00:00.000Z" } }), 422);
    // Sent at once: it is a reading of now.
    assert.equal(scan("BHV-W-087", { offline: { madeAt: new Date(clock()).toISOString(), direct: true } }).at, new Date(clock()).toISOString());
  });
  // The same key makes one reading.
  const raju = await as("raju.b"),
    count = () => one("SELECT count(*) n FROM hse_gate_scans").n,
    before = count(),
    k = key(),
    first = await raju("hse/gate/scan", "POST", { projectId: lake, code: "BHV-W-087" }, 201, k),
    again = await raju("hse/gate/scan", "POST", { projectId: lake, code: "BHV-W-087" }, 201, k);
  assert.deepEqual([first.result, again.at, count() - before], ["ALLOWED", first.at, 1]);
});

test("the induction: content in three languages, a time, the questions with a signature, and the gate opens", () => {
  undone(() => {
    const { content, sessions } = call(inductionPage, "anil.r", { projectId: lake }),
      [session] = sessions;
    assert.deepEqual([content.revision, Object.keys(content.texts), content.questions.length, content.passPercent, content.validDays, session.booked], [0, ["en", "te", "hi"], 4, 75, 365, 2]);
    // Who does not hold inductions does not get the answers.
    assert.equal(call(inductionPage, "raju.b", { projectId: lake }).content.questions.some((q) => "answer" in q), false);
    const w = worker("BHV-W-131"),
      right = content.questions.map((q) => q.answer),
      take = (more = {}) => call(takeResult, "anil.r", { workerId: w.id, language: "te", answers: right, signatureFileId: photo("anil.r", lake), ...more }, { id: session.id });
    fails(() => take(), 409, "This induction has not started yet");
    now("2026-12-18T06:20:00Z");
    fails(() => take({ answers: right.slice(1) }), 422, "Answer every question");
    fails(() => take({ answers: [9, 0, 0, 0] }), 422, "Answer every question");
    fails(() => take({ signatureFileId: null }), 422, "The worker signs first");
    fails(() => take({ language: "fr" }), 422, "Choose the language");
    fails(() => take({ offline: { madeAt: new Date(clock()).toISOString() } }), 409, "Decisions are made online, as per the protocol");
    const wrong = take({ answers: right.map((a, i) => (i < 2 ? 1 - Math.min(a, 1) : a)) });
    assert.deepEqual([wrong.result.passed, wrong.result.score, wrong.workers.find((x) => x.code === "BHV-W-131").state], [false, 50, "FAILED"]);
    assert.equal(scan("BHV-W-131").result, "REFUSED");
    // Three of four is the pass mark.
    const pass = take({ answers: right.map((a, i) => (i ? a : 0)) });
    assert.deepEqual([pass.result.passed, pass.result.score], [true, 75]);
    assert.deepEqual([scan("BHV-W-131").result, call(getWorker, "raju.b", {}, { id: w.id }).inductedTo], ["ALLOWED", "2027-12-18"]);
    assert.deepEqual(inductionCover(scope(lake)), { inducted: 127, scanned: 128, bp: 9922 });
    fails(() => take(), 409, "This worker has passed already");
    fails(() => call(cancelSession, "anil.r", { version: session.version, reason: "Rain" }, { id: session.id }), 409, "Workers were inducted here already");
    fails(() => call(bookWorker, "anil.r", { code: "KRP-W-001" }, { id: session.id }), 422, "This card is not known at this site");
    // A new revision takes the place of the old one; a stale form is refused.
    const body = { projectId: lake, texts: content.texts, questions: content.questions, passPercent: 100, validDays: 180 };
    fails(() => call(saveContent, "anil.r", body), 409);
    fails(() => call(saveContent, "anil.r", { ...body, version: content.version, texts: { ...content.texts, hi: {} } }), 422, "Write every part in the three languages");
    fails(() => call(saveContent, "anil.r", { ...body, version: content.version, questions: [] }), 422, "Write at least one question");
    fails(() => call(saveContent, "raju.b", { ...body, version: content.version }), 403);
    assert.equal(call(saveContent, "anil.r", { ...body, version: content.version }).revision, 1);
  });
  // Without a later time today the worker is still told the next one there is.
  undone(() => {
    now("2026-12-18T07:00:00Z");
    assert.equal(scan("BHV-W-132").next, null);
    fails(() => call(planSession, "anil.r", { projectId: lake, at: "2026-12-17T11:30:00+05:30", place: "Gate" }), 422, "Check the time");
    const s = call(planSession, "anil.r", { projectId: lake, at: "2026-12-19T09:00:00+05:30", place: "Main gate" });
    assert.equal(scan("BHV-W-132").next.at, "2026-12-19T03:30:00.000Z");
    assert.equal(call(cancelSession, "anil.r", { version: s.version, reason: "Rain" }, { id: s.id }).state, "CANCELLED");
    assert.equal(scan("BHV-W-132").next, null);
  });
});

test("certificates: with their photo, alerts at 30 and at 7 days, and the refresher", () => {
  const day = "2026-12-18";
  assert.deepEqual(["2027-01-18", "2027-01-17", "2026-12-26", "2026-12-25", "2026-12-18", "2026-12-17"].map((d) => alertOf(d, day)), [null, "30", "30", "7", "7", "OVER"]);
  undone(() => {
    const w = worker("BHV-W-087"),
      body = { workerId: w.id, kind: "RIGGER", number: "RG-7", issuedBy: "Demo institute", from: "2026-01-19", validTo: "2027-01-18" };
    fails(() => call(newCertificate, "anil.r", body), 422, "Add the photo of the certificate");
    fails(() => call(newCertificate, "anil.r", { ...body, fileId: photo("rafi.k", lake) }), 422, "Add the photo of the certificate");
    fails(() => call(newCertificate, "anil.r", { ...body, kind: "PILOT", fileId: photo("anil.r", lake) }), 422, "Choose the certificate");
    const page = call(newCertificate, "anil.r", { ...body, fileId: photo("anil.r", lake) }),
      c = page.certificates.find((x) => x.kind === "RIGGER"),
      alerts = () => call(expiryAlerts, "anil.r", { projectId: lake }).rows.filter((x) => x.code === "BHV-W-087").map((x) => x.alert);
    assert.ok(c.file.url);
    assert.deepEqual([c.number, c.issuedBy, c.alert, alerts()], ["RG-7", "Demo institute", null, []]);
    now("2026-12-19T05:10:00Z");
    assert.deepEqual(alerts(), ["30"]);
    now("2027-01-10T05:10:00Z");
    assert.deepEqual(alerts(), ["30"]);
    now("2027-01-11T05:10:00Z");
    assert.deepEqual(alerts(), ["7"]);
    fails(() => call(bookRefresher, "anil.r", { version: c.version, on: "2026-12-20" }, { id: c.id }), 422, "Check the date");
    call(bookRefresher, "anil.r", { version: c.version, on: "2027-01-15" }, { id: c.id });
    fails(() => call(bookRefresher, "anil.r", { version: c.version, on: "2027-01-16" }, { id: c.id }), 409);
    now("2027-01-19T05:10:00Z");
    const [over] = call(expiryAlerts, "anil.r", { projectId: lake }).rows.filter((x) => x.code === "BHV-W-087");
    assert.deepEqual([over.alert, over.refresherOn], ["OVER", "2027-01-15"]);
    // The renewed one ends the alert, and the older one stays in the record.
    call(newCertificate, "anil.r", { ...body, from: "2027-01-19", validTo: "2028-01-18", fileId: photo("anil.r", lake) });
    assert.deepEqual(alerts(), []);
    assert.equal(one("SELECT count(*) n FROM hse_worker_certs WHERE worker_id=? AND kind='RIGGER'", w.id).n, 2);
  });
  // My work: certificates that end together are one row.
  const rows = workRows(deps, actor("anil.r"), lake).filter((r) => r.title.startsWith("Height training"));
  assert.deepEqual(rows.map((r) => [r.title, r.due, r.detail]), [["Height training · BHV-W-114 + 1", "2026-12-12", "Its time is over · 12 Dec 2026"]]);
  const pm = workRows(deps, actor("venkat.s"), bridge).filter((r) => r.title.startsWith("Labour licence"));
  assert.deepEqual(pm.map((r) => [r.detail, r.due]), [["Renewal applied · 31 Dec 2026", "2026-12-31"]]);
});

test("the register: its lists, search and party, and nothing of health without the right", () => {
  const list = (who, q) => call(listWorkers, who, { projectId: lake, ...q });
  assert.deepEqual({ ...list("raju.b").counts }, { all: 128, expiring: 2, refused: 2, new: 2 });
  assert.deepEqual(list("raju.b", { list: "expiring" }).rows.map((w) => [w.code, w.certificates[0].alert]), [["BHV-W-114", "OVER"], ["BHV-W-121", "OVER"]]);
  assert.deepEqual(list("raju.b", { list: "refused" }).rows.map((w) => [w.code, w.faults, w.today]), ["BHV-W-131", "BHV-W-132"].map((c) => [c, ["No safety induction"], "REFUSED"]));
  assert.deepEqual([list("raju.b", { subcontractorId: "OWN" }).total, list("raju.b", { q: "narsimha" }).rows.map((w) => w.code)], [57, ["BHV-W-101"]]);
  assert.deepEqual([list("raju.b", { size: 50, page: 3 }).rows.length, list("naveen.t", { projectId: "all" }).total], [28, 189]);
  fails(() => list("raju.b", { list: "x" }), 422, "Choose a list");
  fails(() => list("gopal.k"), 403);
  // RESTRICTED: the word and the date for everybody, what is not allowed for Safety.
  const w = worker("CLS-W-057"),
    seen = (who) => call(getWorker, who, {}, { id: w.id }).medical;
  assert.deepEqual(list("raju.b", { q: "CLS-W-057" }).rows[0].medical, { result: "RESTRICTED", validTo: "2027-05-09" });
  assert.deepEqual([seen("raju.b"), seen("ramesh.p")], [{ result: "RESTRICTED", validTo: "2027-05-09" }, { result: "RESTRICTED", validTo: "2027-05-09" }]);
  assert.deepEqual(seen("anil.r").notTypes, ["WAH"]);
  for (const who of ["raju.b", "ramesh.p"])
    for (const x of [list(who, { size: 100 }), list(who, { size: 100, page: 2 }), call(getWorker, who, {}, { id: w.id }), call(gateDay, who, { projectId: lake })])
      assert.doesNotMatch(JSON.stringify(x), /notTypes|not_types|WAH/);
});

test("toolbox talks: the topic of yesterday, the attendance by card, the plan and who missed the week", () => {
  const hint = call(suggestTopic, "raju.b", { projectId: lake }).rows;
  assert.deepEqual(hint.map((x) => [x.source, x.reference]), [["INCIDENT", "INC-0063"], ["OBSERVATION", "OBS-0451"]]);
  assert.deepEqual(call(absentees, "anil.r", { projectId: lake }).total, 8);
  undone(() => {
    // The supervisor holds the talk of the crew, with the cards of who is there.
    const body = { projectId: lake, topic: hint[1].topic, crew: "Slab 14", heldAt: "2026-12-18T10:30:00+05:30", workerCodes: ["CLS-W-050", "CLS-W-051"], source: { type: "OBSERVATION", id: hint[1].id }, offline: { madeAt: "2026-12-18T05:00:00.000Z" } },
      t = call(holdTalk, "raju.b", body);
    assert.deepEqual([t.reference, t.present, t.named, t.crew, t.offline, t.source.reference], ["TBT-0419", 2, 2, "Slab 14", true, "OBS-0451"]);
    assert.deepEqual(call(absentees, "anil.r", { projectId: lake }).rows.map((x) => x.code), ["CLS-W-052", "CLS-W-053", "CLS-W-054", "CLS-W-055", "CLS-W-056", "CLS-W-057"]);
    fails(() => call(holdTalk, "raju.b", { ...body, workerCodes: ["CLS-W-050", "NO-1"] }), 422, "This card is not known here: NO-1");
    fails(() => call(holdTalk, "raju.b", { ...body, source: { type: "INCIDENT", id: one("SELECT id FROM hse_incidents WHERE reference='INC-0062'").id } }), 422, "Choose where the topic comes from");
    fails(() => call(holdTalk, "raju.b", { ...body, workerCodes: [], present: 0 }), 422, "Write how many were there");
    fails(() => call(holdTalk, "raju.b", { ...body, projectId: bridge }), 403);
    // A head count alone is a talk, and the page says that nobody is named in it.
    call(holdTalk, "raju.b", { ...body, workerCodes: [], present: 12 });
    assert.equal(call(absentees, "anil.r", { projectId: lake }).unnamed, 1);
    // The plan of the day comes first.
    fails(() => call(planTopic, "anil.r", { projectId: lake, day: "2026-12-17", topic: "Late" }), 422, "Check the date");
    fails(() => call(planTopic, "raju.b", { projectId: lake, day: "2026-12-18", topic: "Helmets" }), 403);
    call(planTopic, "anil.r", { projectId: lake, day: "2026-12-18", topic: "Helmets" });
    assert.deepEqual(call(suggestTopic, "raju.b", { projectId: lake }).rows[0], { source: "PLAN", id: one("SELECT id FROM hse_toolbox_topics WHERE topic='Helmets'").id, topic: "Helmets", crew: null, reference: null });
    now("2026-12-19T05:10:00Z");
    assert.equal(call(suggestTopic, "raju.b", { projectId: lake }).rows[0].topic, "Double lanyard: one hook always fixed");
  });
  const sections = Object.fromEntries(myDay(deps, actor("anil.r"), lake).sections.filter((s) => s.code.startsWith("hse")).map((s) => [s.title, s.rows.map((r) => [r.title, r.detail, r.link?.split("?")[0]])]));
  assert.deepEqual(sections["Safety induction"], [["11:30 · Training room, main gate", "Workers to induct 2", "/hse/induction"]]);
  assert.equal(sections["Toolbox talk"][0][2], "/hse/toolbox");
});

test("our labour papers hold the client bill only where the contract says so", () => {
  const s = store(deps, actor("harish.n")),
    line = (projectId, labourDocuments) => {
      const terms = { labourDocuments, partMinimum: {}, minimumPaise: 0, consumption: [] },
        g = { deps, actor: actor("harish.n"), s, projectId, day: "2026-12-18" };
      return checklist(g, { terms, opt: optionsOf(g, terms) }, { gross_paise: 1, billing_part_id: null, bill_kind_detail: "RA" }).find((l) => l.key === "LABOUR_DOCUMENTS");
    };
  undone(() => {
    assert.deepEqual([line(lake, true).word, line(bridge, true).word, line(bridge, false).word], ["DONE", "DONE", "NOT_NEEDED"]);
    // The renewed licence is a new paper: it goes to the client again.
    const paper = () => call(listLabour, "venkat.s", { projectId: bridge }).projects[0],
      licence = () => paper().documents.find((d) => d.kind === "LABOUR_LICENCE"),
      old = licence(),
      body = { projectId: bridge, kind: "LABOUR_LICENCE", number: "DEMO-2", authority: "Labour Department (demo)", validTo: "2027-12-31" };
    fails(() => call(saveLabour, "venkat.s", body), 409);
    fails(() => call(saveLabour, "farhan.s", { ...body, version: old.version }), 403);
    fails(() => call(saveLabour, "venkat.s", { ...body, version: old.version, validTo: "2026-12-01" }), 422, "This document is over already");
    fails(() => call(saveLabour, "venkat.s", { ...body, version: old.version, validTo: null }), 422, "Check the date");
    call(saveLabour, "venkat.s", { ...body, version: old.version });
    assert.deepEqual([line(bridge, true).word, line(bridge, true).reason, line(bridge, false).word, line(lake, true).word], ["MISSING", "Labour documents not submitted to the client", "NOT_NEEDED", "DONE"]);
    assert.deepEqual([paper().missing, paper().held, licence().renewalAppliedOn], [["LABOUR_LICENCE"], false, null]);
    fails(() => call(submitLabour, "venkat.s", { version: old.version, on: "2026-12-18" }, { id: old.id }), 409);
    fails(() => call(submitLabour, "venkat.s", { version: licence().version, on: "2026-12-19" }, { id: licence().id }), 422, "Check the date");
    fails(() => call(submitLabour, "ramesh.p", { version: licence().version, on: "2026-12-18" }, { id: licence().id }), 404);
    const given = call(submitLabour, "venkat.s", { version: licence().version, on: "2026-12-18", fileId: photo("venkat.s", bridge) }, { id: licence().id });
    assert.deepEqual([given.missing, licence().submittedBy, !!licence().receipt], [[], "Venkat S", true]);
    assert.equal(line(bridge, true).word, "DONE");
    fails(() => call(submitLabour, "venkat.s", { version: licence().version, on: "2026-12-18" }, { id: licence().id }), 409, "This document is with the client already");
    fails(() => call(renewLabour, "venkat.s", { version: licence().version, on: "2026-12-20" }, { id: licence().id }), 422, "Check the date");
    // An insurance does not stand in the clause and holds nothing.
    const cover = paper().documents.find((d) => d.cover === "CONTRACTORS_ALL_RISK");
    call(saveLabour, "venkat.s", { ...body, kind: "INSURANCE", cover: "CONTRACTORS_ALL_RISK", version: cover.version });
    assert.equal(line(bridge, true).word, "DONE");
    fails(() => call(saveLabour, "venkat.s", { ...body, kind: "INSURANCE" }), 422, "Choose what is insured");
  });
  undone(() => {
    // One of the four was never entered.
    db.prepare("UPDATE hse_labour_documents SET deleted_at='x' WHERE project_id=? AND kind='ESIC'").run(lake);
    assert.equal(line(lake, true).word, "MISSING");
    // The option of Safety takes the hold away.
    option(lake, "hse.opt.labour_documents_gate", false);
    assert.equal(line(lake, true).word, "DONE");
  });
  undone(() => {
    // The page of a project whose contract has the clause says that the bill waits.
    db.prepare("UPDATE bill_contract_terms SET labour_documents=1 WHERE project_id=?").run(lake);
    db.prepare("UPDATE hse_labour_documents SET submitted_on=NULL,submitted_by=NULL WHERE project_id=? AND kind IN ('EPFO','INSURANCE')").run(lake);
    const [p] = call(listLabour, "ramesh.p", { projectId: lake }).projects;
    assert.deepEqual([p.clause.asked, p.clause.holds, p.held, p.missing], [true, true, true, ["EPFO"]]);
  });
});

test("rights: 403 without the right, 404 for another project, and every read over HTTP", async () => {
  const gopal = await as("gopal.k"),
    raju = await as("raju.b"),
    pm = await as("ramesh.p"),
    clientMan = await as("spectrum.safety"),
    own = hseRoutes.filter(([, path]) => /gate\/|\/hse\/gate$|induction|toolbox|labour-documents|worker-certs|\/hse\/workers|expiry/.test(path));
  for (const [method, path] of own)
    if (method === "get") await clientMan(path.slice(1).replace(":id", "x"), "GET", undefined, 403);
  await clientMan("hse/gate/scan", "POST", { projectId: lake, code: "BHV-W-087" }, 403);
  // The Project Manager sees the gate and reads no card.
  assert.equal((await pm("hse/gate?projectId=" + lake)).can.scan, false);
  await pm("hse/gate/scan", "POST", { projectId: lake, code: "BHV-W-087" }, 403);
  await pm("hse/gate/list?projectId=" + lake, "GET", undefined, 403);
  await raju("hse/worker-certs", "POST", { workerId: worker("BHV-W-087").id }, 403);
  await raju("hse/labour-documents", "GET", undefined, 403);
  await raju("hse/labour-documents", "POST", { projectId: lake }, 403);
  await raju("hse/gate?projectId=" + bridge, "GET", undefined, 403);
  await raju("hse/workers/" + worker("KRP-W-001").id, "GET", undefined, 404);
  await gopal("hse/induction-sessions/" + one("SELECT id FROM hse_induction_sessions").id, "GET", undefined, 404);
  for (const path of ["hse/workers", "hse/workers/" + worker("BHV-W-101").id, "hse/gate", "hse/gate/list", "hse/induction", "hse/toolbox-talks", "hse/toolbox-talks/suggest", "hse/toolbox-talks/absent", "hse/toolbox-talks/" + one("SELECT id FROM hse_toolbox_talks WHERE reference='TBT-0418'").id, "hse/expiry-alerts"])
    assert.ok(await raju(path + "?projectId=" + lake), path);
  assert.equal((await pm("hse/labour-documents")).projects.length, 1);
});

test("a film belongs to an induction and is an MP4", async () => {
  const film = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(40)]),
    facts = { entity_type: "hse_induction_contents", entity_id: "x" };
  assert.ok((await prepare(film, "video/mp4", facts)).facts);
  await assert.rejects(prepare(film, "video/mp4", {}), { status: 422, message: "Invalid video" });
  await assert.rejects(prepare(Buffer.alloc(60), "video/mp4", facts), { status: 422 });
  assert.throws(() => validateSize("video/mp4", 16 * 1024 * 1024), { status: 413 });
});

test("the migration goes back on a database in use and comes again", () => {
  const dir = mkdtempSync(join(tmpdir(), "hsw-")),
    copy = openDatabase(join(dir, "x.sqlite"));
  try {
    migrateUp(copy);
    seedTwoProjects(copy, { NODE_ENV: "test", ERP_DEMO_SEED: "true", DEMO_PASSWORD: "Sample-CLS-Local-482" }, join(dir, "files"));
    const has = (name) => !!copy.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(name),
      workers = () => copy.prepare("SELECT count(*) n FROM hse_workers").get().n;
    for (let i = 0; i < 400 && has("hse_gate_scans"); i++) migrateDown(copy);
    assert.deepEqual([has("hse_gate_scans"), has("hse_labour_documents"), workers()], [false, false, 189]);
    migrateUp(copy);
    assert.equal(has("hse_gate_scans"), true);
  } finally {
    copy.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
