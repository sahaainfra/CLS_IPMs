// ERP-109: the quality rules of a contract, its witnesses, the samples at an outside
// laboratory, the quality agency, the method statements, and the test before covering.
// The demo stands on 18 Dec 2026, 10:40, with the scenario of the late report.
import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedQaContractRows } from "../seeds/demo/qaContract.js";
import { seedQaExternal } from "../seeds/demo/qaExternal.js";
import { lotsDesk, receipt, rejectLot } from "../seeds/demo/qaLots.js";
import { registersDue } from "../src/server/modules/bill/bills.js";
import { checklist } from "../src/server/modules/bill/checklist.js";
import { listHolds } from "../src/server/modules/inv/holds.js";
import { decideRules, getRules, putRules, registersEvery, rulesOf, sendCopy } from "../src/server/modules/qa/contractRules.js";
import { externalAlertsOf, getChoices, getSample, getShare, listSamples, packSample, setStage } from "../src/server/modules/qa/externalSamples.js";
import { createItp, decideItp, planPoints, sendItp } from "../src/server/modules/qa/itps.js";
import { decideClientMethod, decideMethod, getMethod, listClientMethods, listMethods, recordClient, saveMethod, sendMethod } from "../src/server/modules/qa/methodStatements.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { qaScope } from "../src/server/modules/qa/service.js";
import { addReport, cubeResult, decideTest, materialResult, takeSample } from "../src/server/modules/qa/testSteps.js";
import { castCubes } from "../src/server/modules/qa/tests.js";
import { actOn, addFinding, addVisit, closeFinding, listVisits, toNcr } from "../src/server/modules/qa/tpqa.js";
import { confirmWitness, getCompliance, invite, listClientTests, recordWitness, scheduledNotices, signClientTest } from "../src/server/modules/qa/witness.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { transaction } from "../src/server/platform/db/index.js";
import { askedOf, contractTemplates, emptyRules, nextQuarter, quarterEnd, quarterOf } from "../src/shared/qaContract.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  config = { mode: "test", demo: true },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  undone = (fn) => {
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
    }
  },
  inside = (fn) =>
    undone(() => {
      try {
        return db.isTransaction ? fn() : transaction(db, fn);
      } finally {
        d.at("2026-12-18 10:40");
      }
    }),
  fails = (fn, status, message) => assert.throws(() => undone(fn), { status, ...(message && { message }) });
let d, shot = 0;
const call = (fn, who, body, params, k = key()) => d.call(fn, who, body, params, k),
  read = (fn, who, query, params) => fn(d.deps, { actor: d.who(who), query: query ?? {}, params }),
  scope = (project, who = "murali.d") => qaScope(d.deps, d.who(who), project, "qa.external_sample.view", "ff.qa.p2009"),
  photo = (who, project, at = "2026-12-18 10:00") => d.photo(who, project, "contract-" + ++shot, at),
  sample = (no) => one("SELECT * FROM qa_external_samples WHERE reference=?", no),
  india = (time) => new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString(),
  // The rules of a project, in force: asked by the Quality Manager, approved by the Project Manager.
  rule = (project, rules, template) => {
    const now = read(getRules, "murali.d", { projectId: project }).rows[0],
      asked = call(putRules, "murali.d", {
        projectId: project,
        ...(template && { template }),
        ...(rules && { rules }),
        reason: "For this test only",
        version: now.rules?.version,
      }).change;
    return call(decideRules, project === lake ? "ramesh.p" : "venkat.s", { action: "approve", version: asked.version }, { id: asked.id }).rules;
  },
  stage = (who, id, to, more = {}) =>
    call(setStage, who, { to, version: one("SELECT version v FROM qa_external_samples WHERE id=?", id).v, ...more }, { id }),
  cast = (n, project = bridge, location = "Test wall", day = "2026-12-10") => {
    d.at("2026-12-18 10:40");
    return Array.from({ length: n }, (_, i) =>
      call(castCubes, "yusuf.m", { projectId: project, grade: "M35", location: location + " " + i, castAt: india(`${day} 10:00`) }),
    );
  },
  signed = (ids, level, who = "yusuf.m", day = "2026-12-10") => {
    for (const id of ids) {
      const w = call(recordWitness, who, {
        projectId: bridge,
        what: "SAMPLE",
        kind: "cube_sample",
        id,
        witness: { level, person: "Mr. " + level, at: india(day + " 10:30"), evidenceFileId: photo(who, bridge) },
      });
      assert.equal(w.state, "TO_CONFIRM");
      call(confirmWitness, "murali.d", { ok: true }, { id: w.id });
    }
  };
test.before(() => {
  seedQaExternal(db, config);
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  d = lotsDesk(db, config);
  d.at("2026-12-18 10:40");
});

test("the samples, the share and the witnesses of the demo on 18 Dec 2026", () => {
  const list = read(listSamples, "murali.d", { projectId: "all" }),
    rows = Object.fromEntries(list.rows.map((r) => [r.reference, r]));
  assert.deepEqual(list.counts, { sent: 4, overdue: 1, reports: 0, short: 1 });
  assert.equal(list.rows[0].reference, "TPS-0008");
  assert.deepEqual(
    [rows["TPS-0008"].lateDays, rows["TPS-0008"].alert, rows["TPS-0008"].told, rows["TPS-0008"].sentAt.slice(0, 10), rows["TPS-0008"].expectedOn],
    [13, "OVERDUE", ["Murali D", "Venkat S"], "2026-11-28", "2026-12-05"],
  );
  const cores = rows["TPS-0012"];
  assert.deepEqual(
    [cores.stageWord, cores.pieces, cores.pieceUnit, cores.ncrNo, cores.sealNo, cores.laboratory, cores.sentAt, cores.expectedOn],
    ["Sent", 3, "cores", "NCR-0020", "S-4471", "Sri Sai Testing Laboratory", "2026-12-18T03:30:00.000Z", "2026-12-22"],
  );
  const page = read(getSample, "murali.d", {}, { id: cores.id });
  assert.deepEqual(page.witnesses.map((w) => [w.level, w.person, w.state]), [["AUTHORITY", "Sanjay M", "CONFIRMED"]]);
  const steel = read(getSample, "murali.d", {}, { id: rows["TPS-0011"].id });
  assert.deepEqual([steel.stage, steel.expectedOn, steel.order, steel.tests.length], ["AT_LAB", "2026-12-19", { reference: "TRQ-0032", amountPaise: 450000 }, 2]);
  const nine = read(getSample, "murali.d", {}, { id: rows["TPS-0009"].id });
  assert.deepEqual(
    [nine.stage, nine.passed, nine.reportOn, nine.steps.at(-1).by, nine.steps.at(-1).at.slice(0, 10), nine.steps[4].by],
    ["APPROVED", true, "2026-12-09", "Murali D", "2026-12-10", "Rajesh V"],
  );
  assert.deepEqual(
    list.share.map((r) => [r.projectId, r.sent, r.required, r.word, r.short, r.next.map((n) => n.title)]),
    [
      [lake, 1, 1, "On plan", 0, []],
      [bridge, 0, 1, "Short", 1, ["CUB-0042 · Pier P7, pile cap"]],
    ],
  );
  const [samples] = read(getCompliance, "murali.d", { projectId: bridge }).rows;
  assert.deepEqual([samples.seen, samples.total, samples.seenBp, samples.word], [4, 8, 5000, "Met"]);
  assert.equal(seedQaContractRows(db, config), 0);
  assert.equal(seedQaExternal(db, config), 0);
});

test("the template of the tender has its figures with their clauses, and a change needs both managers", () =>
  inside(() => {
    const t = contractTemplates["PTC-SHIVPURI"].rules,
      all = Object.values(t.witness.reduce((m, r) => ({ ...m, [r.what + r.by.join()]: r }), {}));
    assert.deepEqual(all.map((r) => [r.what, r.by.join(), r.shareBp]), [
      ["SAMPLE", "JE", 10000], ["SAMPLE", "AE", 5000], ["FIELD_TEST", "JE", 10000], ["FIELD_TEST", "AE", 5000], ["FIELD_TEST", "EE", 1000], ["RECEIPT", "JE,AE", 10000],
    ]);
    assert.match(t.witness[1].note, /5\.2/);
    assert.match(t.witness[4].note, /5\.3/);
    assert.match(t.registers.note, /6\.1/);
    assert.match(t.tpqa.note, /1\.9/);
    assert.match(t.covering.note, /\(x\)/);
    // The tender gives no hours of notice and no share for outside tests.
    assert.deepEqual([t.registers.every, t.registers.quarterly, t.tpqa.engaged, t.methods.client, t.notice.hours, t.outside], [2, true, true, true, null, []]);
    fails(() => call(putRules, "murali.d", { projectId: lake, template: "PTC-SHIVPURI", reason: "short" }), 422);
    fails(() => call(putRules, "sunitha.k", { projectId: lake, template: "PTC-SHIVPURI", reason: "For this test only" }), 403);
    fails(() => call(putRules, "venkat.s", { projectId: lake, template: "PTC-SHIVPURI", reason: "For this test only" }), 403);
    const now = read(getRules, "murali.d", { projectId: lake }).rows[0].rules;
    fails(() => call(putRules, "murali.d", { projectId: lake, template: "PTC-SHIVPURI", reason: "For this test only", version: now.version + 1 }), 409);
    const { change } = call(putRules, "murali.d", { projectId: lake, template: "PTC-SHIVPURI", reason: "For this test only", version: now.version });
    assert.deepEqual([change.state, change.waitingWith, change.source], ["WAITING", ["Ramesh P"], "NIT 33/EEPCD/BPL/26-27"]);
    // Until the Project Manager says yes the old rules count.
    assert.equal(rulesOf(scope(lake)).registers.every, 0);
    fails(() => call(putRules, "murali.d", { projectId: lake, template: "PTC-SHIVPURI", reason: "For this test only", version: change.version }), 409);
    fails(() => call(decideRules, "murali.d", { action: "approve", version: change.version }, { id: change.id }), 403);
    const back = call(decideRules, "ramesh.p", { action: "return", comment: "Name the agency", version: change.version }, { id: change.id }).change;
    assert.deepEqual([back.state, back.sentBack], ["RETURNED", "Name the agency"]);
    const again = call(putRules, "murali.d", {
      projectId: lake,
      template: "PTC-SHIVPURI",
      rules: { ...t, tpqa: { ...t.tpqa, agency: "Bharat Quality Auditors" } },
      reason: "The agency is named",
      version: back.version,
    }).change;
    const done = call(decideRules, "ramesh.p", { action: "approve", version: again.version }, { id: again.id });
    assert.deepEqual([done.rules.revision, done.rules.tpqa.agency, done.rules.approvedBy, done.change, done.history.length], [1, "Bharat Quality Auditors", "Ramesh P", null, 1]);
    // A Project Manager who asks waits for the Quality Manager.
    const lead = call(putRules, "ramesh.p", { projectId: lake, rules: t, reason: "For this test only", version: done.rules.version }).change;
    assert.deepEqual(lead.waitingWith, ["Murali D"]);
    assert.ok(one("SELECT count(*) n FROM core_audit WHERE entity='qa_contract_rules'").n >= 8);
  }));

test("nonsense in the rules is refused", () =>
  inside(() => {
    const now = read(getRules, "murali.d", { projectId: lake }).rows[0].rules,
      put = (rules) => call(putRules, "murali.d", { projectId: lake, rules: { ...emptyRules, ...rules }, reason: "For this test only", version: now.version }),
      w = { what: "SAMPLE", by: ["AE"], shareBp: 5000 };
    fails(() => put({ witness: [{ ...w, by: [] }] }), 422, "Choose who witnesses");
    fails(() => put({ witness: [{ ...w, by: ["KING"] }] }), 422);
    fails(() => put({ witness: [{ ...w, shareBp: 10001 }] }), 422, "Check the share");
    fails(() => put({ witness: [{ ...w, mandatory: true }] }), 422, "Only a witness at every one can be a must");
    fails(() => put({ witness: [w, w] }), 422, "This witness rule stands twice");
    fails(() => put({ witness: [{ ...w, wbsCode: "NH44-B.04" }] }), 422, "Check the WBS code");
    fails(() => put({ notice: { hours: 24, time: "25:00" } }), 422, "Check the time of the tests");
    fails(() => put({ labs: [{ partnerId: "nobody", accreditation: "NABL" }] }), 422, "Choose the laboratory");
    fails(() => put({ outside: [{ material: "CUBES", test: "28", shareBp: 0 }] }), 422, "Check the share");
    // A person of ours is no person of the client.
    fails(() => put({ people: [{ userId: "CLS:yusuf.m", level: "AE" }] }), 422, "Choose a person of the client");
  }));

test("the witness shares are worked from the samples and the tests", () =>
  inside(() => {
    // 6 of 11 samples: 54.55 % against 50 %. The demo has five samples of cubes in
    // December; only the ones of this place count here.
    rule(bridge, {
      ...emptyRules,
      witness: [
        { what: "SAMPLE", by: ["AE"], shareBp: 5000, wbsCode: "NH44-B.04" },
        { what: "FIELD_TEST", by: ["EE"], shareBp: 1000 },
      ],
    });
    const sets = cast(11, bridge, "Wall"),
      place = one("SELECT code FROM proj_wbs WHERE project_id=? AND code LIKE 'NH44-B.04.%' ORDER BY code LIMIT 1", bridge).code;
    db.prepare("UPDATE qa_cube_samples SET wbs_code=? WHERE location LIKE 'Wall %'").run(place);
    db.prepare("UPDATE qa_cube_samples SET wbs_code='NH44-B.05' WHERE location NOT LIKE 'Wall %'").run();
    // The cores of pier P6 are a sample of their own, of another part.
    db.prepare("UPDATE qa_ncrs SET wbs_code='NH44-B.05' WHERE reference='NCR-0020'").run();
    signed(sets.slice(0, 6).map((x) => x.id), "AE");
    signed([sets[6].id], "JE");
    const row = () => read(getCompliance, "murali.d", { projectId: bridge, month: "2026-12" }).rows[0];
    assert.deepEqual([row().seen, row().total, row().seenBp, row().asked, row().short, row().word], [6, 11, 5455, 6, 0, "Met"]);
    // Exactly half is enough, one less is not.
    db.prepare("UPDATE qa_witnesses SET state='REFUSED' WHERE subject_id=?").run(sets[0].id);
    assert.deepEqual([row().seen, row().word, row().short], [5, "Short", 1]);
    db.prepare("UPDATE qa_cube_samples SET deleted_at='x' WHERE id=?").run(sets[10].id);
    assert.deepEqual([row().seen, row().total, row().seenBp, row().word], [5, 10, 5000, "Met"]);
    // 1 of 14 tests of the site laboratory: 7.14 % against 10 %.
    const tests = db.prepare("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE t.project_id=? AND t.age_days=7 AND t.tested_on IS NULL AND t.sent_on IS NULL LIMIT 20").all(bridge),
      had = read(getCompliance, "murali.d", { projectId: bridge }).rows[1].total;
    for (const t of tests.slice(0, 14 - had))
      db.prepare("UPDATE qa_cube_tests SET tested_on='2026-12-17',strengths_json='[30000,30000,30000]',mean_milli=30000,state='TESTED' WHERE id=?").run(t.id);
    const first = read(getCompliance, "murali.d", { projectId: bridge }).rows[1].rows.find((x) => x.day === "2026-12-17");
    const w = call(recordWitness, "yusuf.m", {
      projectId: bridge, what: "FIELD_TEST", kind: first.kind, id: first.id,
      witness: { level: "EE", person: "Mr. EE", at: india("2026-12-17 11:00"), evidenceFileId: photo("yusuf.m", bridge) },
    });
    // The page that nobody confirmed does not count, and nobody confirms the own one.
    assert.equal(read(getCompliance, "murali.d", { projectId: bridge }).rows[1].seen, 0);
    fails(() => call(confirmWitness, "yusuf.m", { ok: true }, { id: w.id }), 403);
    fails(() => call(confirmWitness, "murali.d", { ok: false }, { id: w.id }), 422, "The text is too long");
    call(confirmWitness, "murali.d", { ok: true }, { id: w.id });
    const field = read(getCompliance, "murali.d", { projectId: bridge }).rows[1];
    assert.deepEqual([field.seen, field.total, field.seenBp, field.word, field.short], [1, 14, 714, "Short", 1]);
    assert.ok(field.next.length);
    fails(() => read(getCompliance, "murali.d", { projectId: bridge, month: "2027-03" }), 422, "Check the month");
  }));

test("a test without its notice, or with a late one, is marked; the client signs in the portal", () =>
  inside(() => {
    d.at("2026-12-18 10:40");
    const field = () => read(getCompliance, "murali.d", { projectId: bridge }).rows[1],
      [next] = field().next.filter((x) => x.kind === "cube_test"),
      ask = (at, more = {}) => call(invite, "yusuf.m", { projectId: bridge, what: "FIELD_TEST", kind: next.kind, id: next.id, levels: ["AUTHORITY"], at: india(at), place: "Site laboratory", ...more });
    assert.equal(next.invited, false);
    assert.ok(field().noNotice > 0);
    fails(() => ask("2026-12-17 10:00"), 422, "Check the date and the time");
    fails(() => ask("2026-12-25 10:00", { id: "none" }), 422);
    fails(() => ask("2026-12-25 10:00", { levels: [] }), 422, "Choose who witnesses");
    fails(() => ask("2026-12-25 10:00", { projectId: lake }), 403);
    // 24 hours are asked for.
    assert.equal(ask("2026-12-19 10:00").inTime, false);
    const told = ask("2026-12-25 10:00");
    assert.equal(told.inTime, true);
    assert.equal(field().next.find((x) => x.id === next.id).invited, true);
    // The Authority's Engineer sees the notice, without our names, and has nothing to sign yet.
    const mine = () => read(listClientTests, "sanjay.m").rows.find((n) => n.id === told.id);
    assert.deepEqual([mine().level, mine().rows, mine().sentBy], ["AUTHORITY", [], undefined]);
    db.prepare("UPDATE qa_cube_tests SET tested_on='2026-12-18',strengths_json='[1,1,1]',mean_milli=30000,state='TESTED' WHERE id=?").run(next.id);
    const before = field();
    assert.equal(mine().rows[0].canSign, true);
    fails(() => call(signClientTest, "sanjay.m", { id: "other" }, { id: told.id }), 422);
    fails(() => call(signClientTest, "yusuf.m", { id: next.id }, { id: told.id }), 403);
    call(signClientTest, "sanjay.m", { id: next.id, organisation: "Authority" }, { id: told.id });
    fails(() => call(signClientTest, "sanjay.m", { id: next.id }, { id: told.id }), 409, "This witness is recorded already");
    assert.deepEqual([field().seen, field().rows.find((r) => r.id === next.id).notice], [before.seen + 1, "In time"]);
  }));

test("the server tells the client by itself, in the hours of the contract", () =>
  inside(() => {
    d.at("2026-12-19 09:00");
    const count = () => one("SELECT count(*) n FROM qa_witness_notices WHERE what='FIELD_TEST'").n,
      had = count();
    scheduledNotices(d.deps);
    assert.equal(count(), had);
    // The 7-day cubes of pile cap P7 are due on 25 Dec; the tests of the day start at 10:00.
    d.at("2026-12-24 09:00");
    scheduledNotices(d.deps);
    scheduledNotices(d.deps);
    const rows = db.prepare("SELECT * FROM qa_witness_notices WHERE what='FIELD_TEST'").all();
    assert.equal(rows.length, had + 3);
    assert.deepEqual([rows.at(-1).planned_at, rows.at(-1).in_time, rows.at(-1).levels_json], ["2026-12-25T04:30:00.000Z", 1, '["AUTHORITY"]']);
  }));

test("a witness that the contract insists on blocks the release of the result", () =>
  inside(() => {
    rule(bridge, { ...emptyRules, witness: [{ what: "SAMPLE", by: ["JE"], shareBp: 10000, mandatory: true, wbsCode: "NH44-B.04", note: "5.2" }] });
    d.at("2026-12-18 11:00");
    const report = { to: "REPORT", reportNo: "R/1", reportOn: "2026-12-22", passed: true, result: "31.20 MPa" },
      made = call(packSample, "yusuf.m", {
        projectId: bridge, ncrId: one("SELECT id FROM qa_ncrs WHERE reference='NCR-0020'").id, title: "Three more cores", testAsked: "Core strength", pieces: 3, pieceUnit: "cores",
        sealNo: "S-9", laboratoryId: "SSTL", sampledOn: "2026-12-18", photoIds: [photo("yusuf.m", bridge)],
      });
    assert.deepEqual(made.missing, ["Junior Engineer (JE)"]);
    stage("yusuf.m", made.id, "SENT", { carrier: "Own vehicle", expectedOn: "2026-12-22" });
    d.at("2026-12-22 11:00");
    stage("yusuf.m", made.id, "REPORT", { ...report, fileId: photo("yusuf.m", bridge) });
    stage("rajesh.v", made.id, "CHECKED");
    fails(() => stage("murali.d", made.id, "APPROVED"), 422, "The contract asks for a witness first: Junior Engineer (JE)");
    const w = call(recordWitness, "yusuf.m", {
      projectId: bridge, what: "SAMPLE", kind: "external", id: made.id,
      witness: { level: "JE", person: "R. Kumar", at: india("2026-12-18 10:55"), evidenceFileId: photo("yusuf.m", bridge) },
    });
    fails(() => stage("murali.d", made.id, "APPROVED"), 422);
    call(confirmWitness, "murali.d", { ok: true }, { id: w.id });
    assert.deepEqual([stage("murali.d", made.id, "APPROVED").stage, sample(made.reference).paper], ["APPROVED", "NONE"]);
    // A rule for another part of the work does not reach this one.
    const other = { ...emptyRules, witness: [{ what: "SAMPLE", by: ["JE"], shareBp: 10000, mandatory: true, wbsCode: "NH44-B.05" }] };
    rule(bridge, other);
    assert.deepEqual(read(getSample, "murali.d", {}, { id: made.id }).missing, []);
  }));

test("a package: its stages in order and online, its report, and the lot that moves on", () =>
  inside(() => {
    const steel = sample("TPS-0011"),
      send = (to, more, who = "prakash.t") => stage(who, steel.id, to, more),
      results = read(getSample, "prakash.t", {}, { id: steel.id }).tests.map((t) => ({
        id: t.recordId,
        passed: true,
        values: Object.fromEntries(t.limits.map((l) => [l.key, 560000])),
      })),
      report = { reportNo: "SSTL/26/1240", reportOn: "2026-12-18", results };
    d.at("2026-12-18 12:00");
    fails(() => send("SENT", { carrier: "x" }), 409, "This sample is sent already");
    fails(() => send("AT_LAB"), 409);
    fails(() => send("REPORT", { ...report, offline: true }), 409, "Decisions are made online, as per the protocol");
    fails(() => send("REPORT", { ...report, results: results.slice(1) }), 422, "Enter the result of every test");
    fails(() => send("REPORT", { ...report, reportNo: "" }), 422);
    fails(() => send("REPORT", report, "kiran.j"), 403);
    fails(() => send("REPORT", report, "yusuf.m"), 404);
    fails(() => call(setStage, "prakash.t", { ...report, to: "REPORT", version: 1 }, { id: steel.id }), 409);
    let now = send("REPORT", report);
    assert.deepEqual([now.stage, now.alert, now.canFile, now.passed], ["REPORT", "NO_FILE", true, true]);
    const states = () => db.prepare("SELECT t.state FROM qa_tests t JOIN qa_material_lots l ON l.id=t.lot_id WHERE l.reference='LOT-0031' ORDER BY t.rowid").all().map((x) => x.state);
    assert.deepEqual(states(), ["APPROVED", "TESTED", "TESTED"]);
    // Accounts hears once of the test that is done and not billed.
    const posts = () => db.prepare("SELECT doc_no,amount_paise FROM core_posting_queue WHERE event_name='qa.post.testing_accrual'").all().map(Object.values);
    assert.deepEqual(posts(), [["TRQ-0032", 450000]]);
    // Nobody checks a report without its file.
    fails(() => stage("sunitha.k", steel.id, "CHECKED"), 422, "Upload the report of the laboratory first");
    now = send("FILE", { fileId: photo("prakash.t", lake) });
    assert.deepEqual([now.alert, !!now.report], [null, true]);
    fails(() => stage("murali.d", steel.id, "APPROVED"), 409);
    fails(() => stage("prakash.t", steel.id, "CHECKED"), 403);
    now = stage("sunitha.k", steel.id, "CHECKED");
    assert.deepEqual([now.stage, now.with, states()], ["CHECKED", ["Murali D"], ["APPROVED", "CHECKED", "CHECKED"]]);
    now = stage("murali.d", steel.id, "APPROVED");
    assert.deepEqual([now.stage, now.steps.map((x) => x.by), states()], ["APPROVED", ["Prakash T", "Prakash T", "Prakash T", "Prakash T", "Sunitha K", "Murali D"], ["APPROVED", "APPROVED", "APPROVED"]]);
    assert.equal(posts().length, 1);
  }));

test("a package follows its tests when they are decided on their own pages, and when one comes back", () =>
  inside(() => {
    d.at("2026-12-18 12:00");
    const steel = sample("TPS-0011"),
      tests = read(getSample, "prakash.t", {}, { id: steel.id }).tests,
      body = (list) => ({ reportNo: "R/2", reportOn: "2026-12-18", fileId: photo("prakash.t", lake), results: list.map((t) => ({ id: t.recordId, passed: true, values: Object.fromEntries(t.limits.map((l) => [l.key, 560000])) })) }),
      decide = (who, t, action = "approve", more = {}) =>
        call(decideTest, who, { action, version: one("SELECT version v FROM qa_tests WHERE id=?", t.recordId).v, ...more }, { kind: "material", id: t.recordId });
    stage("prakash.t", steel.id, "REPORT", body(tests));
    decide("sunitha.k", tests[0]);
    assert.equal(sample("TPS-0011").stage, "REPORT");
    decide("sunitha.k", tests[1], "return", { comment: "The bend test has no figure" });
    assert.deepEqual([sample("TPS-0011").stage, sample("TPS-0011").sent_back], ["AT_LAB", "The bend test has no figure"]);
    // Only the test that came back is entered again.
    stage("prakash.t", steel.id, "REPORT", body([tests[1]]));
    decide("sunitha.k", tests[1]);
    assert.equal(sample("TPS-0011").stage, "CHECKED");
    for (const t of tests) decide("murali.d", t);
    assert.equal(sample("TPS-0011").stage, "APPROVED");
  }));

test("results that are entered on the pages of the tests move the package too", () =>
  inside(() => {
    d.at("2026-12-18 12:00");
    const walls = sample("TPS-0010"),
      tests = read(getSample, "yusuf.m", {}, { id: walls.id }).tests,
      enter = (t) =>
        call(cubeResult, "yusuf.m", { version: one("SELECT version v FROM qa_cube_tests WHERE id=?", t.recordId).v, strengthsMilli: [26100, 26400, 26000], testedOn: "2026-12-18" }, { id: t.recordId });
    enter(tests[0]);
    assert.equal(sample("TPS-0010").stage, "AT_LAB");
    enter(tests[1]);
    assert.deepEqual([sample("TPS-0010").stage, sample("TPS-0010").report_on, sample("TPS-0010").report_file_id], ["REPORT", "2026-12-18", null]);
    for (const t of tests)
      call(addReport, "yusuf.m", { version: one("SELECT version v FROM qa_cube_tests WHERE id=?", t.recordId).v, fileId: photo("yusuf.m", bridge) }, { kind: "cube", id: t.recordId });
    assert.ok(sample("TPS-0010").report_file_id);
    // A lot that is rejected while its sample is away: the package waits for no test of it.
    const steel = sample("TPS-0011"),
      lot = one("SELECT * FROM qa_material_lots WHERE reference='LOT-0031'");
    call(rejectLot, "murali.d", { version: lot.version, reason: "The bars are rusted through", next: "RETURN" }, { id: lot.id });
    assert.deepEqual(read(getSample, "prakash.t", {}, { id: steel.id }).tests, []);
    assert.equal(stage("prakash.t", steel.id, "REPORT", { reportNo: "R/3", reportOn: "2026-12-18", passed: true, result: "As asked, the lot is rejected" }).stage, "REPORT");
  }));

test("packing: seal, photo, laboratory, one material, and nothing packed twice", () =>
  inside(() => {
    const [set] = cast(1, bridge, "Pack", "2026-12-17"),
      cube = set.tests.find((t) => t.ageDays === 28),
      pack = (more = {}, who = "yusuf.m") =>
        call(packSample, who, {
          projectId: bridge, tests: [{ kind: "cube", id: cube.id }], title: "One set", testAsked: "Strength at 28 days", pieces: 1, pieceUnit: "cube samples",
          sealNo: "S-1", laboratoryId: "SSTL", photoIds: [photo("yusuf.m", bridge)], ...more,
        });
    fails(() => pack({ sealNo: "" }), 422, "Enter the number of the seal");
    fails(() => pack({ photoIds: [] }), 422, "Add a photo of the sealed sample");
    fails(() => pack({ tests: [{ kind: "cube", id: one("SELECT id FROM qa_cube_tests WHERE project_id=?", lake).id }] }), 422, "Choose the test");
    fails(() => pack({}, "kiran.j"), 403);
    fails(() => pack({ laboratoryId: "KCD" }), 422, "This laboratory is not approved in the contract rules");
    const a = pack();
    assert.match(a.reference, /^TPS-\d{4}$/);
    fails(() => pack(), 409, "This test is packed already");
    // Packed by mistake: the package is opened, and the test is free again.
    assert.equal(stage("yusuf.m", a.id, "CANCEL").id, null);
    fails(() => read(getSample, "yusuf.m", {}, { id: a.id }), 404);
    Object.assign(a, pack());
    fails(() => stage("yusuf.m", a.id, "SENT"), 422, "Say who takes the sample");
    // The set is tested at 28 days, 14 Jan, and the laboratory needs three more.
    const sent = stage("yusuf.m", a.id, "SENT", { carrier: "Own vehicle" });
    assert.deepEqual([sent.expectedOn, one("SELECT sent_on FROM qa_cube_tests WHERE id=?", cube.id).sent_on, one("SELECT lab_reference r FROM qa_cube_tests WHERE id=?", cube.id).r], ["2027-01-17", "2026-12-18", a.reference]);
    // The accreditation of the laboratory ended.
    const now = read(getRules, "murali.d", { projectId: bridge }).rows[0].rules;
    rule(bridge, { ...now, labs: [{ ...now.labs[0], validTo: "2026-12-01" }] });
    fails(() => pack({ tests: [] , sampledOn: "2026-12-18" }), 422, "The accreditation of this laboratory has ended");
    assert.deepEqual(read(getChoices, "yusuf.m", { projectId: bridge }).laboratories, []);
  }));

test("a failed report of a sample without a test drafts its NCR, and comes back when it is returned", () =>
  inside(() => {
    d.at("2026-12-18 11:00");
    const made = call(packSample, "yusuf.m", {
      projectId: bridge, title: "Water of the bore well", testAsked: "pH and chlorides", pieces: 2, pieceUnit: "bottles", sealNo: "S-77", laboratoryId: "SSTL", sampledOn: "2026-12-18", element: "Bore well 1",
      photoIds: [photo("yusuf.m", bridge)],
    });
    stage("yusuf.m", made.id, "SENT", { carrier: "Own vehicle" });
    d.at("2026-12-21 11:00");
    const again = { reportNo: "W/1", reportOn: "2026-12-21", passed: false, result: "pH 5.20, less than 6", fileId: photo("yusuf.m", bridge) },
      back = stage("yusuf.m", made.id, "REPORT", again);
    assert.match(back.ncrNo, /^NCR-/);
    assert.deepEqual([back.passed, back.alert, back.with], [false, "FAILED", ["Deepa S", "Rajesh V"]]);
    fails(() => stage("rajesh.v", made.id, "RETURN"), 422);
    assert.deepEqual([stage("rajesh.v", made.id, "RETURN", { comment: "The page is not readable" }).stage], ["AT_LAB"]);
    const twice = stage("yusuf.m", made.id, "REPORT", { ...again, fileId: photo("yusuf.m", bridge) });
    assert.equal(twice.ncrNo, back.ncrNo);
    stage("rajesh.v", made.id, "CHECKED");
    assert.equal(stage("murali.d", made.id, "APPROVED").passed, false);
    assert.equal(workflow(d.deps).waitingNames(d.who("murali.d"), "QA_EXTERNAL_SAMPLE", made.id).length, 0);
  }));

test("who hears of a late report, and of one that is due tomorrow", () => {
  const of = (project, ...roles) => externalAlertsOf(scope(project), roles).map((x) => [x.reference, x.alert]);
  assert.deepEqual(of(bridge, "QCMGR"), [["TPS-0008", "OVERDUE"]]);
  assert.deepEqual(of(bridge, "PM"), [["TPS-0008", "OVERDUE"]]);
  assert.deepEqual(of(bridge, "LABTECH"), [["TPS-0008", "OVERDUE"], ["TPS-0010", "DUE_TOMORROW"]]);
  assert.deepEqual(of(lake, "QCE"), [["TPS-0011", "DUE_TOMORROW"]]);
  assert.deepEqual(of(bridge, "SE"), []);
  // The Project Manager hears three days after the Quality Manager.
  inside(() => {
    d.at("2026-12-08 10:00");
    assert.deepEqual(of(bridge, "QCMGR").map((x) => x[0]), ["TPS-0008"]);
    assert.deepEqual(of(bridge, "PM"), []);
  });
});

test("the share of the contract: short, on plan, and a lot that every receipt sends out", () =>
  inside(() => {
    // 36 more cube samples in December: 41 with the five of the demo, so 10 % are five.
    cast(36, bridge, "Share");
    const cubes = () => read(getShare, "murali.d", { projectId: bridge }).rows[0];
    assert.deepEqual([cubes().total, cubes().required, cubes().sent, cubes().short, cubes().next.length], [41, 5, 0, 5, 5]);
    assert.equal(askedOf(40, 1000), 4);
    const sets = db.prepare("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.location LIKE 'Share %' AND t.age_days=28 LIMIT 5").all();
    for (const t of sets.slice(0, 4)) db.prepare("UPDATE qa_cube_tests SET sent_on='2026-12-18' WHERE id=?").run(t.id);
    assert.deepEqual([cubes().word, cubes().short], ["Short", 1]);
    db.prepare("UPDATE qa_cube_tests SET sent_on='2026-12-18' WHERE id=?").run(sets[4].id);
    assert.deepEqual([cubes().word, cubes().short, cubes().next], ["On plan", 0, []]);
    // Every lot of steel at Lakeview: the test stays due also without the hold of Stores.
    const now = read(getRules, "murali.d", { projectId: lake }).rows[0].rules;
    rule(lake, { ...now, outside: [...now.outside, { material: "TMT", test: "TENSILE", shareBp: 10000, note: "Annexure line 9: every lot of steel" }] });
    d.at("2026-12-18 11:30");
    const code = one("SELECT code FROM mdm_items WHERE project_id=? AND name='TMT Fe550D · Reinforcement'", lake).code,
      lot = receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: code, milli: 5000, vendor: "DTT", challanNo: "C/9" });
    assert.deepEqual(db.prepare("SELECT line_key,contract FROM qa_tests WHERE lot_id=? ORDER BY rowid").all(lot.id).map(Object.values), [["WEIGHT", 0], ["TENSILE", 1], ["BEND", 0]]);
    // The open test of the lot that was there is marked too.
    assert.equal(one("SELECT contract c FROM qa_tests t JOIN qa_material_lots l ON l.id=t.lot_id WHERE l.reference='LOT-0031' AND line_key='TENSILE'").c, 1);
    const steel = read(getShare, "murali.d", { projectId: lake }).rows[1];
    assert.deepEqual([steel.required, steel.sent, steel.word], [2, 1, "Short"]);
    // The sheet of the hold in Stores names the clause.
    assert.deepEqual(listHolds(d.deps, d.who("ramesh.p"), lake).rows.find((r) => r.code === "STL").contract, ["Annexure line 9: every lot of steel"]);
  }));

test("the agency: visits, findings, our action, and a payment that may be held", () =>
  inside(() => {
    d.at("2026-12-10 11:00");
    const visit = call(addVisit, "rajesh.v", {
        projectId: bridge, visitedOn: "2026-12-09", agency: "Bharat Quality Auditors", people: "K. Rao, S. Iyer", checked: "Pile caps and the site laboratory",
        samples: [{ number: "BQA/11", what: "One cube set", element: "Pier P5, pile cap" }],
        findings: [
          { finding: "Cover blocks of 40 mm in a cap of 75 mm", place: "Pier P8, pile cap", severity: "SERIOUS", dueOn: "2026-12-15" },
          { finding: "Register not signed on two days", severity: "MINOR", dueOn: "2026-12-12" },
        ],
      }),
      [serious, minor] = visit.findings,
      held = () => read(listVisits, "murali.d", { projectId: bridge }).projects[0].held,
      line = () => checklist({ ...scope(bridge), day: "2026-12-18" }, { terms: { partMinimum: {} }, opt: () => false }, { lines: [], entries: [] }).find((l) => l.key === "AGENCY");
    assert.deepEqual([visit.reference, visit.samples[0].number, held()], ["TPV-0001", "BQA/11", []]);
    fails(() => call(addVisit, "kiran.j", { projectId: bridge }), 403);
    fails(() => call(addFinding, "rajesh.v", { visitId: visit.id, finding: "Too early", severity: "MINOR", dueOn: "2026-12-01" }), 422);
    d.at("2026-12-18 10:40");
    // Only the serious one holds the payment; the bill says so and is not stopped.
    assert.deepEqual(held(), [serious.reference]);
    assert.deepEqual([line().word, line().no], ["AT_RISK", serious.reference]);
    const act = (who, f, more = {}) =>
      call(actOn, who, { version: f.version, action: "Blocks changed to 75 mm", photoIds: [photo(who, bridge)], ...more }, { id: f.id });
    fails(() => act("rajesh.v", serious, { photoIds: [] }), 422, "Add a photo of the work after it");
    fails(() => call(closeFinding, "murali.d", { version: serious.version, ok: true }, { id: serious.id }), 409, "Record the action first");
    const acted = act("rajesh.v", serious);
    assert.deepEqual([acted.state, held()], ["ACTED", [serious.reference]]);
    fails(() => call(closeFinding, "rajesh.v", { version: acted.version, ok: true }, { id: serious.id }), 403);
    const back = call(closeFinding, "murali.d", { version: acted.version, ok: false, note: "Two blocks are left" }, { id: serious.id });
    assert.deepEqual([back.state, back.sentBack], ["OPEN", "Two blocks are left"]);
    const closed = call(closeFinding, "murali.d", { version: act("rajesh.v", back).version, ok: true }, { id: serious.id });
    assert.deepEqual([closed.state, closed.closedBy, held(), line().word], ["CLOSED", "Murali D", [], "DONE"]);
    // The one who did the work does not close it, also as the Quality Manager.
    const own = act("murali.d", minor);
    fails(() => call(closeFinding, "murali.d", { version: own.version, ok: true }, { id: minor.id }), 403);
    const ncr = call(toNcr, "rajesh.v", { version: own.version }, { id: minor.id });
    assert.match(ncr.ncrNo, /^NCR-/);
    fails(() => call(toNcr, "rajesh.v", { version: ncr.version }, { id: minor.id }), 409);
  }));

test("no request goes out without its approved method statement", () =>
  inside(() => {
    const itpId = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id,
      wbs = one("SELECT wbs_code w FROM qa_planned_points WHERE project_id=? LIMIT 1", lake).w;
    d.at("2026-12-18 10:40");
    const [pointId] = call(planPoints, "sunitha.k", { itpId, wbsCode: wbs, location: "Tower Z, slab 1", steps: [{ no: 1 }] }),
      raise = () => call(raiseRequest, "raju.b", { projectId: lake, pointId, requestedFor: india("2026-12-19 10:00"), photoIds: [photo("raju.b", lake), photo("raju.b", lake)] }),
      now = read(getRules, "murali.d", { projectId: lake }).rows[0].rules;
    undone(raise);
    rule(lake, { ...now, methods: { needed: true, client: true, note: "QAP 1.1" }, people: [] });
    fails(raise, 422, "Method statement for RCC slabs, beams and columns is not approved by the EIC");
    const body = Object.fromEntries(["description", "steps", "tools", "materials", "roles", "tests", "safety", "measurement"].map((k) => [k, "As in the plan"])),
      make = (more = {}) => call(saveMethod, "sunitha.k", { projectId: lake, title: "RCC slabs", itpReference: "ITP-RCC-01", body: { ...body, lists: { pre: ["CL-SHUT"] } }, ...more });
    fails(() => make({ body: { lists: { pre: ["CL-NONE"] } } }), 422, "Choose a checklist of this project");
    fails(() => make({ itpReference: "ITP-NONE" }), 422);
    const half = make({ body: { ...body, safety: null } });
    fails(() => call(sendMethod, "sunitha.k", {}, { id: half.id }), 422, "Fill in every part first: Safety");
    const m = call(saveMethod, "sunitha.k", { version: half.version, title: "RCC slabs", itpReference: "ITP-RCC-01", body: { ...body, lists: { pre: ["CL-SHUT"] } } }, { id: half.id });
    assert.equal(m.body.lists.pre[0].reference, "CL-SHUT");
    const sent = call(sendMethod, "sunitha.k", {}, { id: m.id });
    assert.deepEqual(sent.waitingWith, ["Murali D"]);
    const ours = call(decideMethod, "murali.d", { action: "approve", version: sent.version }, { id: m.id });
    assert.equal(ours.state, "WITH_CLIENT");
    // Our own approval is not enough where the contract asks for the client's.
    fails(raise, 422, "Method statement for RCC slabs is not approved by the EIC");
    const said = { version: ours.version, ok: true, person: "A. Verma", level: "EIC", at: india("2026-12-18 10:30") };
    fails(() => call(recordClient, "murali.d", said, { id: m.id }), 422, "Check the file");
    const done = call(recordClient, "murali.d", { ...said, fileId: photo("murali.d", lake) }, { id: m.id });
    assert.deepEqual([done.state, done.client.person, done.client.level, !!done.clientPage], ["APPROVED", "A. Verma", "Engineer-in-Charge (EIC)", true]);
    assert.match(raise().reference, /^RFI-/);
    // A revision leaves the approved one in force until it is approved itself.
    const next = make({ revisionOfId: m.id });
    assert.equal(next.revision, 1);
    fails(() => make({ revisionOfId: m.id }), 409, "A revision of this method statement is open already");
    assert.equal(read(getMethod, "sunitha.k", {}, { id: m.id }).state, "APPROVED");
  }));

test("the Engineer-in-Charge answers a method statement in the portal", () =>
  inside(() => {
    const mine = () => read(listClientMethods, "sanjay.m").rows,
      waiting = mine()[0];
    assert.deepEqual([waiting.title, waiting.revision, waiting.state, waiting.canDecide, "waitingWith" in waiting], ["Bored piles", 1, "WITH_CLIENT", true, false]);
    d.at("2026-12-18 11:30");
    const say = (body) => call(decideClientMethod, "sanjay.m", { version: waiting.version, ...body }, { id: waiting.id });
    fails(() => say({ ok: false, note: "No" }), 422, "Write what has to change, in 10 letters or more");
    say({ ok: false, note: "Name the cleaning method" });
    // What the client said stays with that revision; the maker goes on with the next.
    const old = read(getMethod, "rajesh.v", {}, { id: waiting.id }),
      back = read(getMethod, "rajesh.v", {}, { id: read(listMethods, "rajesh.v", { projectId: bridge }).rows.find((m) => m.revision === 2).id });
    assert.deepEqual([old.state, old.client.approved, old.client.note], ["REPLACED", false, "Name the cleaning method"]);
    assert.deepEqual([back.state, back.sentBack, back.by, back.canEdit], ["DRAFT", "Name the cleaning method", "Rajesh V", true]);
    assert.ok(!mine().some((m) => m.id === waiting.id));
    const again = call(sendMethod, "rajesh.v", {}, { id: back.id }),
      ours = call(decideMethod, "murali.d", { action: "approve", version: again.version }, { id: back.id });
    call(decideClientMethod, "sanjay.m", { ok: true, version: ours.version }, { id: back.id });
    assert.deepEqual(
      db.prepare("SELECT revision,state FROM qa_method_statements WHERE title='Bored piles' ORDER BY revision").all().map(Object.values),
      [[0, "REPLACED"], [1, "REPLACED"], [2, "APPROVED"]],
    );
    assert.equal(read(listMethods, "rajesh.v", { projectId: bridge }).rows.length, 2);
  }));

test("the registers go with every other bill, as the contract rules say", () =>
  inside(() => {
    const g = scope(bridge),
      none = { registersRule: "NONE" },
      bill = (n, due) =>
        db.prepare(`INSERT INTO bill_bills(${Object.keys(model).join()},id,reference,period_from,period_to,alternate_registers_due,state) VALUES(${Object.keys(model).map(() => "?").join()},?,?,?,?,?,'SUBMITTED')`)
          .run(...Object.values(model), "b" + n, "X-" + n, `2027-0${n}-01`, `2027-0${n}-28`, due),
      { id: _i, reference: _r, period_from: _f, period_to: _t, alternate_registers_due: _a, state: _s, supersedes_id: _p, ...model } = one("SELECT * FROM bill_bills WHERE project_id=? LIMIT 1", bridge);
    db.prepare("UPDATE bill_bills SET state='WITHDRAWN' WHERE project_id=?").run(bridge);
    assert.deepEqual([registersEvery(g), registersDue(g, none)], [0, 0]);
    const now = read(getRules, "murali.d", { projectId: bridge }).rows[0].rules;
    rule(bridge, { ...now, registers: { every: 2, quarterly: true, note: "6.1" } });
    const asked = [];
    for (let n = 1; n <= 5; n++) {
      const due = registersDue(g, none);
      asked.push(due);
      bill(n, due);
    }
    assert.deepEqual(asked, [0, 1, 0, 1, 0]);
    // The line stands on such a bill, and not on the one before it.
    const line = (due) => checklist({ ...g, day: "2026-12-18" }, { terms: { partMinimum: {} }, opt: (k) => k === "registers_with_bill" }, { lines: [], entries: [], alternate_registers_due: due }).find((l) => l.key === "REGISTERS");
    assert.deepEqual([line(1).label, line(1).word, line(0).word], ["Test, MAS and hindrance registers attached", "MISSING", "NOT_NEEDED"]);
    // The billing terms may ask more often.
    assert.equal(registersDue(g, { registersRule: "EVERY" }), 1);
    rule(bridge, { ...now, registers: { every: 3, quarterly: false, note: null }, version: undefined });
    assert.equal(registersDue(g, none), 0);
  }));

test("the scanned copies of each quarter", () =>
  inside(() => {
    assert.deepEqual([quarterOf("2026-11-14"), quarterEnd("2026-Q4"), nextQuarter("2026-Q4")], ["2026-Q4", "2026-12-31", "2027-Q1"]);
    const due = () => read(getRules, "murali.d", { projectId: bridge }).rows[0].copies.map((c) => [c.quarter, c.kind, c.word]);
    assert.deepEqual(due().map((c) => c[2]), ["Due", "Due", "Due"]);
    d.at("2027-01-04 10:00");
    assert.deepEqual(due().map((c) => c[2]), ["Due", "Due", "Due", "Overdue", "Overdue", "Overdue"]);
    const send = (more = {}) => call(sendCopy, "murali.d", { projectId: bridge, quarter: "2026-Q4", kind: "MAS_REGISTER", sentOn: "2027-01-04", fileId: photo("murali.d", bridge), ...more });
    fails(() => send({ quarter: "2026-Q3" }), 422);
    send();
    fails(send, 409, "This copy is sent already");
    assert.deepEqual(due().find((c) => c[0] === "2026-Q4" && c[1] === "MAS_REGISTER"), ["2026-Q4", "MAS_REGISTER", "Sent"]);
  }));

test("hidden services: no covering before its test is approved", () =>
  inside(() => {
    d.at("2026-12-18 09:00");
    const steps = [
        { title: "Laying of the drain", kind: "SERVICES", purpose: null, type: "REVIEW" },
        { title: "Water test before covering", kind: "COVERING_TEST", type: "HOLD" },
        { title: "Covering of the drain", kind: "COVERING", purpose: "CONCRETE", type: "WITNESS" },
      ],
      make = (list) => call(createItp, "rajesh.v", { projectId: bridge, reference: "ITP-DRAIN-01", title: "Storm drains", steps: list });
    fails(() => make([steps[0], steps[2]]), 422, "The contract asks for a test before covering. Add this step before it");
    fails(() => make([steps[0], { ...steps[1], type: "REVIEW" }, steps[2]]), 422, "The test before covering is a hold point");
    const itpId = make(steps);
    call(sendItp, "rajesh.v", {}, { id: itpId });
    call(decideItp, "murali.d", { action: "approve" }, { id: itpId });
    rule(bridge, { ...read(getRules, "murali.d", { projectId: bridge }).rows[0].rules, methods: { needed: false } });
    const points = call(planPoints, "rajesh.v", { itpId, wbsCode: "NH44-B.04.001", location: "Drain km 12" }),
      tests = () => db.prepare("SELECT * FROM qa_tests WHERE point_id=? ORDER BY rowid").all(points[1]),
      cover = () => call(raiseRequest, "gopal.k", { projectId: bridge, pointId: points[2], requestedFor: india("2026-12-19 10:00"), photoIds: [photo("gopal.k", bridge), photo("gopal.k", bridge)] }),
      through = (passed) => {
        const t = tests().at(-1);
        call(takeSample, "yusuf.m", { version: t.version, sampledOn: "2026-12-18", photoIds: [photo("yusuf.m", bridge)] }, { kind: "material", id: t.id });
        call(materialResult, "yusuf.m", { version: t.version + 1, testedOn: "2026-12-18", values: {}, passed }, { id: t.id });
        for (const who of ["rajesh.v", "murali.d"])
          call(decideTest, who, { action: "approve", version: one("SELECT version v FROM qa_tests WHERE id=?", t.id).v }, { kind: "material", id: t.id });
      };
    assert.deepEqual([tests().length, tests()[0].title, tests()[0].contract], [1, "Water test before covering", 1]);
    fails(cover, 422, "An earlier hold point is not done: Water test before covering");
    // The step itself has no request: its test answers it.
    fails(() => call(raiseRequest, "gopal.k", { projectId: bridge, pointId: points[1], requestedFor: india("2026-12-19 10:00") }), 422);
    // A test that failed leaves the step open, and the next one is there at once.
    through(false);
    assert.equal(tests().length, 2);
    fails(cover, 422);
    through(true);
    assert.deepEqual([one("SELECT state s FROM qa_planned_points WHERE id=?", points[1]).s, tests().length], ["DONE", 2]);
    assert.match(cover().reference, /^RFI-/);
  }));

test("rights and projects hold at every door, and a write is done once", async () => {
  const head = await login("murali.d"),
    site = await login("kiran.j"),
    store = await login("naresh.p"),
    lakeQc = await login("sunitha.k");
  const all = ["contract-rules", "witness-compliance", "external-samples", "external-share", "tpqa/visits", "method-statements"];
  for (const path of all) {
    assert.ok(await head("qa/" + path + "?projectId=all"));
    await store("qa/" + path, "GET", undefined, 403);
    await lakeQc("qa/" + path + "?projectId=" + bridge, "GET", undefined, 403);
  }
  const body = { projectId: lake, template: "PTC-SHIVPURI", reason: "Without the right for it" };
  await site("qa/contract-rules", "PUT", body, 403);
  await lakeQc("qa/contract-rules", "PUT", body, 403);
  await site("qa/external-samples", "POST", { projectId: lake }, 403);
  await site("qa/tpqa/findings", "POST", { visitId: "x" }, 403);
  // A record of another project is not there.
  const other = sample("TPS-0012").id;
  await lakeQc("qa/external-samples/" + other, "GET", undefined, 404);
  await lakeQc("qa/external-samples/" + other + "/stage", "POST", { to: "AT_LAB", version: 2 }, 404);
  // The same press twice makes one visit.
  const visit = { projectId: bridge, visitedOn: "2026-12-10", agency: "Agency", people: "One person", checked: "The laboratory" },
    once = key(),
    first = await head("qa/tpqa/visits", "POST", visit, 201, once),
    second = await head("qa/tpqa/visits", "POST", visit, 201, once);
  assert.equal(first.id, second.id);
  assert.equal(one("SELECT count(*) n FROM qa_tpqa_visits").n, 1);
});
