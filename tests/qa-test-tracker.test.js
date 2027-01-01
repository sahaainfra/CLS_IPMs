import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { acceptLot, certificateOf, demoItem, lotsDesk, plan, receipt, rejectLot, seedQaLots } from "../seeds/demo/qaLots.js";
import { cubeLabels } from "../seeds/demo/qa.js";
import { seedQaTestRows } from "../seeds/demo/qaTests.js";
import { releaseLine, changeHold } from "../src/server/modules/inv/holds.js";
import { recordOf } from "../src/server/modules/inv/vendorRecord.js";
import { changeEquipment } from "../src/server/modules/qa/labEquipment.js";
import { getLotsForTest } from "./helpers/qaLots.js";
import { periodicTests, scheduledTests } from "../src/server/modules/qa/lots.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { castCubes } from "../src/server/modules/qa/tests.js";
import { getPlans, putPlan } from "../src/server/modules/qa/testPlans.js";
import { finishPour } from "../src/server/modules/qa/pourCards.js";
import { qaScope } from "../src/server/modules/qa/service.js";
import { addReport, closeMissed, cubeResult, decideTest, decideTests, materialResult, sendSample, takeSample } from "../src/server/modules/qa/testSteps.js";
import { getCompliance, getCubes, getTest, getTracker, testAlerts } from "../src/server/modules/qa/testTracker.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { transaction } from "../src/server/platform/db/index.js";
import { acceptance, exampleCubes, judge, testsInLot } from "../src/shared/qaTests.js";
import { cubeSets, qaOptions } from "../src/shared/qa.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  config = { mode: "test", demo: true },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  undone = (fn) => {
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
    }
  },
  inside = (fn) => undone(() => (db.isTransaction ? fn() : transaction(db, fn))),
  fails = (fn, status, message) => assert.throws(() => undone(fn), { status, ...(message && { message }) });
let d, shot = 0;
const call = (fn, who, body, params, k = key()) => d.call(fn, who, body, params, k),
  read = (fn, who, query, params) => fn(d.deps, { actor: d.who(who), query: query ?? {}, params }),
  lot = (reference) => one("SELECT * FROM qa_material_lots WHERE reference=?", reference),
  word = (l) => one("SELECT quality_state w FROM inv_grn_lines WHERE id=?", l.grn_line_id).w,
  testsOf = (l) => db.prepare("SELECT * FROM qa_tests WHERE lot_id=? ORDER BY rowid").all(l.id),
  now = (table, id) => one(`SELECT * FROM ${table} WHERE id=?`, id),
  T = (id) => now("qa_tests", id),
  C = (id) => now("qa_cube_tests", id),
  photo = (who, project) => d.photo(who, project, "tracker-" + ++shot, "2026-12-18 10:00"),
  sample = (who, t, day, more = {}) =>
    call(takeSample, who, { version: T(t.id).version, sampledOn: day, photoIds: [photo(who, t.project_id)], ...more }, { kind: "material", id: t.id }),
  send = (who, kind, id, day, more = {}) =>
    call(sendSample, who, { version: (kind === "cube" ? C : T)(id).version, laboratoryId: "SSTL", sentOn: day, ...more }, { kind, id }),
  result = (who, t, day, more = {}) =>
    call(materialResult, who, { version: T(t.id).version, testedOn: day, values: {}, passed: true, ...more }, { id: t.id }),
  decide = (who, kind, id, action = "approve", more = {}) =>
    call(decideTest, who, { action, version: (kind === "cube" ? C : T)(id).version, ...more }, { kind, id }),
  steel = () => one("SELECT code FROM mdm_items WHERE project_id=? AND name='TMT Fe550D · Reinforcement'", lake).code,
  steelLoad = (milli = 5000, challanNo = "T/" + ++shot) =>
    receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: steel(), milli, vendor: "DTT", challanNo }),
  accept = (who, l, more = {}) => call(acceptLot, who, { version: lot(l.reference).version, ...more }, { id: l.id }),
  reject = (who, l, more = {}) =>
    call(rejectLot, who, { version: lot(l.reference).version, reason: "Not as the plan of the project asks", next: "RETURN", ...more }, { id: l.id }),
  certificate = (l, who = "prakash.t") =>
    call(certificateOf, who, { version: lot(l.reference).version, fileId: photo(who, l.project_id), certificateNo: "MTC/1" }, { id: l.id }),
  scope = (project, who, day) => ({ ...qaScope(d.deps, d.who(who), project, "qa.test.view", "ff.qa.p2008"), ...(day && { day }) }),
  tracker = (query = {}, who = "murali.d") => read(getTracker, who, { projectId: "all", ...query }),
  option = (project, name, value) =>
    call(putSettings, project === lake ? "ramesh.p" : "venkat.s", { key: name, projectId: project, value, reason: "For this test" }),
  // A test of a lot to the end: sample, laboratory, result, check, approval.
  finish = (t, more = {}) => {
    const [tester, engineer] = t.project_id === lake ? ["prakash.t", "sunitha.k"] : ["yusuf.m", "rajesh.v"];
    sample(tester, t, "2026-12-18");
    if (t.place === "LAB") send(tester, "material", t.id, "2026-12-18");
    result(tester, t, "2026-12-18", {
      values: Object.fromEntries(JSON.parse(t.limits_json).map((l) => [l.key, 1000])),
      ...(t.place === "LAB" && { reportFileId: photo(tester, t.project_id) }),
      ...more,
    });
    decide(engineer, "material", t.id);
    decide("murali.d", "material", t.id);
  };
test.before(() => {
  seedQaLots(db, config);
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  d = lotsDesk(db, config);
  d.at("2026-12-18 10:40");
});

test("the tracker and the lots of the demo on 18 Dec 2026", () => {
  const { counts, rows } = tracker();
  assert.deepEqual(counts, { today: 1, overdue: 1, missed: 0, waiting: 1 });
  assert.deepEqual(
    rows.map((r) => [r.group, r.title ?? r.ageDays + " " + r.grade, r.doc ?? r.place, r.stage, r.dueOn, r.lateDays, r.with.at(-1)]).slice(0, 8),
    [
      ["OVERDUE", "7 M35", "Abutment A1, wall", "SENT", "2026-12-16", 2, "Sri Sai Testing Laboratory"],
      ["TODAY", "28 M40", "Tower B · Columns, level 11", "TESTED", "2026-12-18", 0, "Sunitha K"],
      ["WEEK", "Bend and rebend", "LOT-0031", "SENT", "2026-12-19", 0, "Sri Sai Testing Laboratory"],
      ["WEEK", "Tensile strength and elongation", "LOT-0031", "SENT", "2026-12-19", 0, "Sri Sai Testing Laboratory"],
      ["WEEK", "7 M30", "PC-0051", "PLANNED", "2026-12-21", 0, "Prakash T"],
      ["WEEK", "7-day strength", "LOT-0029", "SENT", "2026-12-21", 0, "Sri Sai Testing Laboratory"],
      ["WEEK", "Fineness and soundness", "LOT-0029", "SENT", "2026-12-21", 0, "Sri Sai Testing Laboratory"],
      ["WEEK", "7 M35", "PC-0047", "SAMPLED", "2026-12-25", 0, "Yusuf M"],
    ],
  );
  const find = (doc) => rows.find((r) => r.doc === doc && r.ageDays === 7);
  assert.deepEqual([find("PC-0047").sets, find("PC-0047").setsPlanned, find("PC-0051").sets], [3, 6, 7]);
  assert.equal(rows.find((r) => r.grade === "M40").meanMilli, 49200);
  assert.deepEqual(
    getLotsForTest(d, "murali.d").map((l) => [l.reference, l.item, l.quantityMilli, l.state, l.testsDone, l.testsAsked]),
    [
      ["LOT-0032", "Fly ash bricks 230 mm", 40000000, "ACCEPTED", 3, 3],
      ["LOT-0031", "TMT Fe550D · Reinforcement", 18200, "HOLD", 1, 3],
      ["LOT-0030", "River sand", 120000, "REJECTED", 1, 1],
      ["LOT-0029", "Cement OPC 53 grade", 20000, "ACCEPTED", 2, 5],
    ],
  );
  assert.deepEqual(["LOT-0032", "LOT-0031", "LOT-0030", "LOT-0029"].map((x) => word(lot(x))), ["PASSED", "HOLD", "FAILED", "PASSED"]);
  assert.deepEqual([lot("LOT-0030").next_step, lot("LOT-0030").ncr_id, lot("LOT-0032").decided_at], ["RETURN", null, "2026-12-18T03:40:00.000Z"]);
  // Pier P6 is checked and approved, and its NCR is the one of the story.
  assert.deepEqual(
    all("SELECT t.age_days,t.state,(SELECT name FROM iam_users u WHERE u.id=t.checked_by),(SELECT name FROM iam_users u WHERE u.id=t.approved_by),(SELECT reference FROM qa_ncrs n WHERE n.id=t.ncr_id) FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.location='Pier P6, shaft' ORDER BY 1"),
    [[7, "APPROVED", "Rajesh V", "Murali D", null], [28, "APPROVED", "Rajesh V", "Murali D", "NCR-0020"]],
  );
  assert.equal(seedQaTestRows(db, config), 0);
  assert.equal(seedQaLots(db, config), 0);
  assert.throws(() => seedQaTestRows(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});

test("a receipt of a planned material makes one lot with its tests and is on hold", () => {
  inside(() => {
    const l = steelLoad(85000);
    assert.equal(word(l), "HOLD");
    assert.equal(all("SELECT 1 FROM qa_material_lots WHERE grn_line_id=?", l.grn_line_id).length, 1);
    // One of each test for every 40 MT.
    assert.deepEqual(
      testsOf(l).map((t) => [t.reference, t.line_key, t.title, t.due_on, t.last_on, t.state]).slice(2, 5),
      [
        [l.reference + "/3", "WEIGHT", "Weight per metre · 3/3", "2026-12-19", "2026-12-26", "PLANNED"],
        [l.reference + "/4", "TENSILE", "Tensile strength and elongation · 1/3", "2026-12-22", "2026-12-29", "PLANNED"],
        [l.reference + "/5", "TENSILE", "Tensile strength and elongation · 2/3", "2026-12-22", "2026-12-29", "PLANNED"],
      ],
    );
    assert.equal(testsOf(l).length, 9);
    // Stores cannot pass it by hand: the lot decides.
    fails(() => releaseLine(d.deps, d.who("sunitha.k"), now("inv_grn_lines", l.grn_line_id).grn_id, l.grn_line_id, { result: "PASSED", testReport: "TR/1" }), 409, "This material has a lot in Quality. The Quality Manager accepts or rejects it there");
  });
  // A material without a plan in force makes no lot, and an example is no plan.
  inside(() => {
    const code = demoItem(d, lake, "CEM-00999", "Test cement", "t", "CEM"),
      before = one("SELECT count(*) n FROM qa_material_lots").n;
    assert.ok(code);
    assert.equal(receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: "CEM-00999", milli: 1000, vendor: "KCD", challanNo: "NOPLAN/1" }), undefined);
    assert.equal(one("SELECT count(*) n FROM qa_material_lots").n, before);
    assert.equal(read(getPlans, "murali.d", { projectId: lake }).plans.find((p) => p.material === "CEMENT").example, true);
  });
});

test("three cubes for every age that is on, and the samples by IS 456 clause 15.2.2", () => {
  const sampling = qaOptions.find((o) => o.key === "qa.opt.cube_sampling").standard;
  assert.deepEqual([1, 5, 6, 15, 16, 30, 31, 50, 51, 100, 101].map((v) => cubeSets(v * 1000, sampling)), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  const card = one("SELECT id FROM qa_pour_cards WHERE reference='PC-0047'").id,
    cast = () => call(castCubes, "yusuf.m", { projectId: bridge, pourCardId: card, castAt: "2026-12-18T10:30:00+05:30" });
  inside(() => {
    assert.deepEqual(cast().tests.map((t) => t.ageDays), [7, 28]);
    option(bridge, "qa.cube_ages", [7, 14, 21, 28]);
    assert.deepEqual(cast().tests.map((t) => [t.ageDays, t.dueOn]), [[7, "2026-12-25"], [14, "2027-01-01"], [21, "2027-01-08"], [28, "2027-01-15"]]);
    // A grade can have its own ages, given by the Quality Manager.
    call(putPlan, "murali.d", { projectId: bridge, material: "CUBES", ...exampleCubes, ages: { M35: [28] }, reason: "The contract asks for 28 days only" });
    assert.deepEqual(cast().tests.map((t) => t.ageDays), [28]);
  });
  fails(() => call(putPlan, "rajesh.v", { projectId: bridge, material: "CUBES", ...exampleCubes, reason: "Not the Quality Manager" }), 403);
});

test("the stages come in their order, online, and nobody approves the own result", () => {
  inside(() => {
    const l = steelLoad(),
      [weight, tensile] = testsOf(l);
    fails(() => result("prakash.t", weight, "2026-12-18"), 409, "Take the sample first");
    fails(() => send("prakash.t", "material", tensile.id, "2026-12-18"), 409, "Take the sample first");
    fails(() => sample("prakash.t", weight, "2026-12-18", { photoIds: [] }), 422, "Add a photo of the sample");
    fails(() => sample("prakash.t", weight, "2026-12-17"), 422, "Check the date of the sample");
    fails(() => sample("prakash.t", weight, "2026-12-18", { offline: { madeAt: "2026-12-18T09:00:00+05:30" } }), 409, "Decisions are made online, as per the protocol");
    fails(() => call(takeSample, "yusuf.m", { version: weight.version }, { kind: "material", id: weight.id }), 404);
    for (const t of [weight, tensile]) sample("prakash.t", t, "2026-12-18");
    fails(() => sample("prakash.t", weight, "2026-12-18"), 409, "The sample is taken already");
    fails(() => result("prakash.t", tensile, "2026-12-18"), 409, "Send the sample to the laboratory first");
    fails(() => result("prakash.t", weight, "2026-12-18"), 422, "Enter every value of the test");
    fails(() => result("prakash.t", weight, "2026-12-18", { values: { WEIGHT: 1580 }, passed: undefined }), 422, "Say whether the test passed");
    result("sunitha.k", weight, "2026-12-18", { values: { WEIGHT: 1580 } });
    assert.deepEqual([T(weight.id).state, T(weight.id).paper], ["TESTED", "SENT"]);
    // The maker of the result does not check it, and the check comes before the approval.
    fails(() => decide("sunitha.k", "material", weight.id), 403);
    fails(() => decide("murali.d", "material", weight.id), 403);
    fails(() => decide("deepa.s", "material", weight.id, "approve", { offline: { madeAt: "2026-12-18T09:00:00+05:30" } }), 409);
    decide("deepa.s", "material", weight.id);
    assert.equal(T(weight.id).state, "CHECKED");
    decide("murali.d", "material", weight.id);
    assert.deepEqual([T(weight.id).state, T(weight.id).checked_by, T(weight.id).approved_by], ["APPROVED", "CLS:deepa.s", "CLS:murali.d"]);
    // A result that comes back is entered again.
    send("prakash.t", "material", tensile.id, "2026-12-18");
    const values = { PROOF: 560000, TENSILE: 640000, ELONGATION: 16000 };
    result("prakash.t", tensile, "2026-12-18", { values });
    fails(() => decide("sunitha.k", "material", tensile.id), 422, "Upload the report of the laboratory first");
    fails(() => decide("sunitha.k", "material", tensile.id, "return"), 422);
    decide("sunitha.k", "material", tensile.id, "return", { comment: "The values are of another bar" });
    assert.deepEqual([T(tensile.id).state, T(tensile.id).passed, T(tensile.id).values_json, T(tensile.id).sent_back], ["SENT", null, "{}", "The values are of another bar"]);
    result("prakash.t", tensile, "2026-12-18", { values });
    call(addReport, "prakash.t", { version: T(tensile.id).version, fileId: photo("prakash.t", lake) }, { kind: "material", id: tensile.id });
    const first = T(tensile.id).report_file_id;
    call(addReport, "prakash.t", { version: T(tensile.id).version, fileId: photo("prakash.t", lake) }, { kind: "material", id: tensile.id });
    // The report before it stays readable beside the new one.
    const shown = read(getTest, "sunitha.k", {}, { kind: "material", id: tensile.id }).tests[0];
    assert.notEqual(shown.report.id, first);
    assert.deepEqual(shown.earlierFiles.map((f) => f.id), [first]);
    fails(() => call(addReport, "prakash.t", { version: T(tensile.id).version, fileId: "none" }, { kind: "material", id: tensile.id }), 422, "Check the file");
    decide("sunitha.k", "material", tensile.id);
    fails(() => call(decideTest, "murali.d", { action: "approve", version: 1 }, { kind: "material", id: tensile.id }), 409, "This record changed. Compare both versions.");
  });
});

test("a plain press in My approvals follows the same rules", () => {
  inside(() => {
    const id = one("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.location LIKE '%level 11' AND t.age_days=28 LIMIT 1").id,
      flow = workflow(d.deps),
      { taskId } = flow.protocol(d.who("sunitha.k"), { docType: "QA_CUBE_TEST", docId: id });
    flow.transition(d.who("sunitha.k"), taskId, "act", { action: "approve" }, key());
    assert.deepEqual([C(id).state, C(id).checked_by], ["CHECKED", "CLS:sunitha.k"]);
  });
});

test("cubes by IS 516, the machine with its calibration, and the acceptance of a grade", () => {
  const set = one("SELECT t.id,t.sample_id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference='PC-0051' AND t.age_days=7 LIMIT 1"),
    machine = one("SELECT * FROM qa_lab_equipment WHERE reference='CTM-1'"),
    cube = (loadN, more = {}) => ({ lengthMm: 150, widthMm: 150, heightMm: 150, weightG: 8100, loadN, failure: "SATISFACTORY", ...more }),
    enter = (more = {}, who = "prakash.t") =>
      call(cubeResult, who, { version: C(set.id).version, testedOn: "2026-12-21", equipmentId: machine.id, cubes: [cube(450000), cube(460000), cube(470000)], labels: cubeLabels(d.s, set.id), ...more }, { id: set.id });
  fails(() => enter({ testedOn: "2026-12-18" }), 422, "The cubes are not old enough on this day");
  d.at("2026-12-21 15:00");
  try {
    fails(() => enter({ equipmentId: undefined }), 422, "Choose the machine of this test");
    fails(() => enter({ cubes: [cube(450000), cube(1)] }), 422, "Enter the strength of the 3 cubes");
    fails(() => enter({ cubes: [cube(450000), cube(460000), cube(470000, { failure: "?" })] }), 422, "Choose the type of failure");
    inside(() => {
      enter();
      const row = C(set.id);
      // 450 kN on 150 x 150 mm are 20 MPa; 8.1 kg in 3.375 litres are 2400 kg/m³.
      assert.deepEqual(JSON.parse(row.strengths_json), [20000, 20444, 20889]);
      assert.deepEqual([row.mean_milli, row.passed, JSON.parse(row.cubes_json)[0].densityKg], [20444, null, 2400]);
    });
    inside(() => {
      call(changeEquipment, "sunitha.k", { version: machine.version, calibratedOn: "2025-12-10", validTo: "2026-12-10" }, { id: machine.id });
      fails(() => enter(), 422, "Compression machine CTM-1 calibration ran out on 10 Dec 2026");
    });
    // The same key makes nothing twice.
    inside(() => {
      call(sendSample, "prakash.t", { version: C(set.id).version, laboratoryId: "SSTL", sentOn: "2026-12-21" }, { kind: "cube", id: set.id });
      enter({ equipmentId: undefined });
      assert.equal(C(set.id).equipment_id, null);
      fails(() => enter(), 409, "This result is entered already");
    });
  } finally {
    d.at("2026-12-18 10:40");
  }
  const rule = exampleCubes;
  assert.deepEqual(acceptance([44000, 44000, 44000, 44000], 40000, rule), { groups: [44000], weak: 0, low: 0, word: "Passes" });
  // The mean of four, that do not overlap, and every single set.
  assert.equal(acceptance([43000, 44000, 44000, 44000, 60000], 40000, rule).word, "Fails");
  assert.equal(acceptance([35999], 40000, rule).weak, 1);
  assert.equal(acceptance([], 40000, rule).word, "No 28-day result");
  const { grades } = read(getCubes, "murali.d", { projectId: "all" });
  assert.deepEqual(grades.map((g) => [g.grade, g.word, g.results.map((r) => r.meanMilli)]), [["M40", "Passes", [49600, 48900, 49100]], ["M35", "Fails", [44167, 44233, 42600, 30200]]]);
  assert.equal(grades[0].confirmed, false);
});

test("the limits of the contract take the place of the example", () => {
  inside(() => {
    call(putPlan, "murali.d", { projectId: bridge, material: "CUBES", ...exampleCubes, dropMilli: 5000, reason: "Figures of the contract, clause 1700" });
    d.at("2027-01-06 11:00");
    const id = one("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.location='Abutment A1, wall' AND t.age_days=28 LIMIT 1").id,
      machine = one("SELECT id FROM qa_lab_equipment WHERE reference='CTM-2'").id;
    call(cubeResult, "yusuf.m", { version: C(id).version, testedOn: "2027-01-06", equipmentId: machine, strengthsMilli: [30000, 30100, 30200], labels: cubeLabels(d.s, id) }, { id });
    assert.deepEqual([C(id).passed, C(id).ncr_id], [1, null]);
  });
  d.at("2026-12-18 10:40");
});

test("alerts by date: due, no result, no report, overdue, and the Project Manager three days later", () => {
  const at = (day, who, project = bridge) => {
    d.at(day + " 10:00");
    const roles = d.who(who).roles.filter((r) => !r.projectId || r.projectId === project).map((r) => r.code);
    return testAlerts(scope(project, who), roles).map((x) => [x.alert, x.doc ?? x.place]);
  };
  try {
    assert.ok(at("2026-12-20", "prakash.t", lake).some((x) => x.join() === "DUE_TOMORROW,PC-0051"));
    assert.ok(at("2026-12-21", "sunitha.k", lake).some((x) => x.join() === "DUE_TODAY,PC-0051"));
    // The option of one day: overdue from the next morning.
    assert.ok(at("2026-12-22", "sunitha.k", lake).some((x) => x.join() === "OVERDUE,PC-0051"));
    inside(() => {
      option(lake, "qa.test_overdue_days", 3);
      assert.ok(at("2026-12-22", "prakash.t", lake).some((x) => x.join() === "NO_RESULT,PC-0051"));
      assert.ok(!at("2026-12-22", "murali.d", lake).some((x) => x[1] === "PC-0051"));
    });
    const wall = "OVERDUE,Abutment A1, wall";
    assert.ok(at("2026-12-18", "murali.d").some((x) => x.join() === wall));
    assert.ok(!at("2026-12-19", "venkat.s").some((x) => x.join() === wall));
    assert.ok(at("2026-12-20", "venkat.s").some((x) => x.join() === wall));
    assert.deepEqual(at("2026-12-18", "gopal.k"), []);
    // A result of an outside laboratory whose report is missing the next day.
    inside(() => {
      d.at("2026-12-18 10:40");
      const t = testsOf(lot("LOT-0031")).find((x) => x.line_key === "BEND");
      result("prakash.t", t, "2026-12-18");
      assert.ok(!at("2026-12-18", "prakash.t", lake).some((x) => x[0] === "NO_REPORT"));
      assert.ok(at("2026-12-19", "prakash.t", lake).some((x) => x.join() === "NO_REPORT,LOT-0031"));
    });
  } finally {
    d.at("2026-12-18 10:40");
  }
});

test("a missed test is never typed in afterwards and closes only with the Quality Manager", () => {
  const { id } = one("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference='PC-0051' AND t.age_days=7 LIMIT 1"),
    machine = one("SELECT id FROM qa_lab_equipment WHERE reference='CTM-1'").id,
    missed = (who, reason) => call(closeMissed, who, { version: C(id).version, reason }, { kind: "cube", id });
  fails(() => missed("prakash.t", "The machine was not free"), 409, "This test is not missed");
  d.at("2026-12-28 10:00");
  assert.ok(!tracker({ due: "MISSED" }).rows.some((r) => r.doc === "PC-0051"));
  d.at("2026-12-29 10:00");
  try {
    inside(() => {
      assert.deepEqual(tracker({ due: "MISSED" }).rows.filter((r) => r.doc === "PC-0051").map((r) => [r.sets, r.missed]), [[7, true]]);
      assert.ok(tracker().counts.missed >= 1);
      fails(() => call(cubeResult, "prakash.t", { version: C(id).version, testedOn: "2026-12-21", equipmentId: machine, strengthsMilli: [20000, 20000, 20000] }, { id }), 409, "The time of this test has passed. Close it as missed with a reason");
      fails(() => missed("prakash.t", "short"), 422, "Give the reason in 10 letters or more");
      missed("prakash.t", "The machine was not free on that day");
      // The Quality Engineer does not close it; the Quality Manager does.
      fails(() => decide("sunitha.k", "cube", id), 403);
      decide("murali.d", "cube", id);
      assert.deepEqual([C(id).state, C(id).passed], ["MISSED", null]);
      assert.ok(tracker({ state: "MISSED" }).rows.some((r) => r.group === "DONE" && r.doc === "PC-0051"));
      const done = read(getCompliance, "murali.d", { projectId: lake, month: "2026-12" }).rows.find((r) => r.ageDays === 7);
      assert.deepEqual([done.asked, done.done, done.missed], [7, 0, 7]);
    });
  } finally {
    d.at("2026-12-18 10:40");
  }
  // Sets that a pour should have had and nobody cast.
  inside(() => {
    const card = one("SELECT * FROM qa_pour_cards WHERE reference='PC-0047'");
    // The loads that are still open are given up; the volume is what the tickets brought.
    db.prepare("UPDATE rmc_tickets SET state='CANCELLED' WHERE pour_id=? AND state IN ('DISPATCHED','ARRIVED')").run(card.rmc_requisition_id);
    call(finishPour, "gopal.k", { at: "2026-12-18T10:35:00+05:30", volumeMilli: 142000 }, { id: card.id });
    const row = tracker({ due: "MISSED" }).rows.find((r) => r.doc === "PC-0047");
    assert.deepEqual([row.title, row.sets, row.missed, row.kind], ["Cube sets not cast", 3, true, "cube"]);
  });
});

test("an accepted lot releases the line in Stores, a rejected one keeps it and posts the memo", () => {
  inside(() => {
    const l = steelLoad(),
      line = () => now("inv_grn_lines", l.grn_line_id);
    fails(() => accept("sunitha.k", l), 403);
    fails(() => accept("murali.d", l), 409, "Tests of this lot are not approved yet");
    for (const t of testsOf(l)) finish(t);
    fails(() => accept("murali.d", l, { offline: { madeAt: "2026-12-18T09:00:00+05:30" } }), 409);
    accept("murali.d", l);
    assert.deepEqual([line().quality_state, line().on_hold, line().test_report], ["PASSED", 0, l.reference]);
    fails(() => reject("murali.d", l), 409, "This lot is decided already");
  });
  inside(() => {
    db.prepare("UPDATE inv_grn_lines SET value_paise=1000000 WHERE id=?").run(lot("LOT-0031").grn_line_id);
    const l = lot("LOT-0031");
    fails(() => reject("murali.d", l, { next: undefined }), 422, "Choose an NCR or only a return");
    fails(() => reject("sunitha.k", l), 403);
    const k = key(),
      { usedIn } = call(rejectLot, "murali.d", { version: l.version, reason: "The bars are bent and rusted through", next: "NCR" }, { id: l.id }, k);
    assert.deepEqual(usedIn, []);
    assert.equal(word(l), "FAILED");
    assert.deepEqual(testsOf(l).map((t) => t.state), ["APPROVED", "CANCELLED", "CANCELLED"]);
    const ncr = one("SELECT * FROM qa_ncrs WHERE id=?", lot("LOT-0031").ncr_id);
    assert.deepEqual([ncr.cost_owner, ncr.responsible_type, ncr.responsible_id], ["SUPPLIER", "SUPPLIER", "Deccan TMT Traders"]);
    assert.deepEqual(all("SELECT event_name,doc_no,amount_paise,json_extract(o.payload,'$.memo') FROM core_posting_queue q JOIN wf_outbox o ON o.id=q.event_id WHERE q.doc_no='LOT-0031'"), [["qa.post.supplier_rejection", "LOT-0031", 1000000, 1]]);
    assert.ok(one("SELECT 1 FROM ui_work_items WHERE id=?", "qa-lot-return:" + l.id));
    // Nothing opens it, in Stores neither.
    const grn = now("inv_grn_lines", l.grn_line_id).grn_id;
    fails(() => releaseLine(d.deps, d.who("ramesh.p"), grn, l.grn_line_id, { reason: "We need it for the slab" }), 409, "A failed test stops the material. Nothing opens it.");
  });
  // The rating of the supplier falls with a failed lot.
  const s = store(d.deps, d.who("murali.d")),
    vendor = one("SELECT id FROM mdm_catalog WHERE code='SKA' AND page='partners'").id,
    { rejectedPercent } = recordOf(s, vendor, 6, "2026-12-18");
  assert.ok(rejectedPercent > 10, String(rejectedPercent));
});

test("a failed result stops the material at once, also after the hold was switched off", () => {
  inside(() => {
    const l = steelLoad(),
      line = now("inv_grn_lines", l.grn_line_id),
      release = () => releaseLine(d.deps, d.who("ramesh.p"), line.grn_id, line.id, { reason: "Needed for the slab today" });
    release();
    assert.equal(word(l), "NO_REPORT");
    // Its tests are only asked for: no date, no alert, no place in the compliance.
    const rows = tracker({ due: "OPTIONAL" }).rows.filter((r) => r.doc === l.reference);
    assert.deepEqual([rows.length, rows[0].dueOn, rows[0].optional], [3, null, true]);
    const [weight] = testsOf(l);
    sample("prakash.t", weight, "2026-12-18");
    result("prakash.t", weight, "2026-12-18", { values: { WEIGHT: 1200 }, passed: false });
    assert.equal(word(l), "HOLD");
    fails(release, 409, "A failed test stops the material. Nothing opens it.");
    // Switching the hold off does not let it go either.
    changeHold(d.deps, d.who("ramesh.p"), { projectId: lake, categoryId: "STL", hold: false, releaseHeld: true, reason: "The client agrees in writing" });
    assert.equal(word(l), "HOLD");
    fails(() => accept("murali.d", l), 409, "A test of this lot failed. Reject the lot");
    // A lot has its own choice between an NCR and a return, so no NCR is drafted here.
    assert.equal(T(weight.id).ncr_id, null);
  });
  // What the contract asks for stays due although the material may be used.
  inside(() => {
    const p = plan("TMT"),
      { version } = read(getPlans, "murali.d", { projectId: lake }).plans.find((x) => x.material === "TMT");
    call(putPlan, "murali.d", { projectId: lake, ...p, version, categoryCode: "STL", reason: "The contract names the tensile test", lines: p.lines.map((x) => ({ ...x, contract: x.key === "TENSILE" })) });
    const l = steelLoad(),
      line = now("inv_grn_lines", l.grn_line_id);
    releaseLine(d.deps, d.who("ramesh.p"), line.grn_id, line.id, { reason: "Needed for the slab today" });
    const rows = tracker({ kind: "material" }).rows.filter((r) => r.doc === l.reference);
    assert.deepEqual(rows.map((r) => [r.title, r.optional]).sort(), [["Bend and rebend", true], ["Tensile strength and elongation", false], ["Weight per metre", true]]);
  });
});

test("a lot on its certificate needs the certificate, the plan and a reason", () => {
  inside(() => {
    const { version } = read(getPlans, "murali.d", { projectId: lake }).plans.find((x) => x.material === "TMT");
    call(putPlan, "murali.d", { projectId: lake, ...plan("TMT"), version, categoryCode: "STL", certificateAccepts: true, reason: "The mill is on the list of the client" });
    const l = steelLoad();
    fails(() => accept("murali.d", l), 409, "Upload the certificate of this lot first");
    certificate(l);
    fails(() => accept("murali.d", l), 422, "Give the reason in 10 letters or more");
    accept("murali.d", l, { reason: "Certificate of the mill checked with the heat number" });
    assert.deepEqual([lot(l.reference).on_certificate, word(l)], [1, "PASSED"]);
  });
  // LOT-0029 went on its certificate and the 3-day strength. A later result that
  // fails stops what is left and gives the lot back to the Quality Manager.
  inside(() => {
    const l = lot("LOT-0029"),
      t = testsOf(l).find((x) => x.line_key === "FINENESS");
    result("yusuf.m", t, "2026-12-18", { passed: false });
    assert.deepEqual([lot("LOT-0029").state, word(l)], ["OPEN", "HOLD"]);
    reject("murali.d", l);
    assert.equal(word(l), "FAILED");
  });
});

test("tests by quantity and by days", () => {
  assert.deepEqual([1, 40000, 40001, 85000].map((v) => testsInLot({ everyMilli: 40000 }, v)), [1, 1, 2, 3]);
  const sandLoad = (milli) => receipt(d, { projectId: bridge, storeCode: "NH44-MS", itemCode: "AGG-00903", milli, vendor: "SKA", challanNo: "S/" + ++shot }),
    silt = (l) => testsOf(l).filter((t) => t.line_key === "SILT").length;
  inside(() => {
    // The sand of LOT-0030 failed: the next load is tested whatever its quantity.
    // Then the next test comes after 50 m³ more.
    const first = sandLoad(10000);
    assert.equal(silt(first), 1);
    const covered = sandLoad(30000);
    assert.equal(silt(covered), 0);
    // That load waits for the test before it and is accepted once this has passed.
    fails(() => accept("murali.d", covered), 409, "The last test of this material is not approved yet");
    for (const t of testsOf(first)) finish(t);
    accept("murali.d", covered);
    assert.equal(word(covered), "PASSED");
    // A test that fails afterwards stops only its own lot; the next load is tested.
    const second = sandLoad(30000);
    assert.equal(silt(second), 1);
    result("yusuf.m", (sample("yusuf.m", testsOf(second)[0], "2026-12-18"), testsOf(second)[0]), "2026-12-18", { values: { SILT: 9500 } });
    assert.equal(silt(sandLoad(1000)), 1);
    assert.equal(silt(sandLoad(30000)), 0);
    assert.equal(silt(sandLoad(20000)), 1);
    assert.equal(silt(sandLoad(60000)), 1);
    // And after seven days, while some of it is in the store.
    const due = () => all("SELECT reference,due_on FROM qa_tests WHERE kind='PERIODIC' AND line_key='SILT' ORDER BY 1");
    periodicTests(scope(bridge, "murali.d", "2026-12-24"));
    assert.deepEqual(due(), []);
    periodicTests(scope(bridge, "murali.d", "2026-12-25"));
    const [[reference, day]] = due();
    assert.match(reference, /^PT-\d{4}$/);
    assert.equal(day, "2026-12-26");
    periodicTests(scope(bridge, "murali.d", "2026-12-25"));
    assert.equal(due().length, 1);
  });
  // Water has no receipt: its test starts with the plan and comes every 90 days.
  inside(() => {
    call(putPlan, "murali.d", { projectId: lake, ...plan("WATER"), reason: "Water of the bore well of the site" });
    scheduledTests({ ...d.deps });
    assert.deepEqual(all("SELECT title,due_on,created_by FROM qa_tests WHERE material='WATER'"), [["pH, chlorides, sulphates and solids", "2026-12-25", "scheduler"]]);
  });
});

test("the plan of the Quality Manager: locked tests, limits, and one plan for an item", () => {
  const put = (who, more) => call(putPlan, who, { projectId: bridge, ...plan("AGGREGATE"), categoryCode: "AGG", reason: "Agreed for this project", ...more });
  fails(() => put("rajesh.v", {}), 403);
  fails(() => put("murali.d", { reason: "short" }), 422);
  fails(() => put("murali.d", { categoryCode: null }), 422, "Choose the category or the items of this plan");
  fails(() => put("murali.d", { categoryCode: "CEM" }), 409, "Another plan has this category. Choose the items here");
  const { version, lines } = read(getPlans, "murali.d", { projectId: bridge }).plans.find((x) => x.material === "SAND"),
    sand = (more) => put("murali.d", { ...plan("SAND"), version, categoryCode: null, itemIds: [one("SELECT id FROM mdm_items WHERE code='AGG-00903'").id], ...more });
  fails(() => sand({ lines: lines.map((l) => ({ ...l, on: false })) }), 422, "This test is locked and stays on");
  fails(() => sand({ lines: lines.filter((l) => l.key !== "SILT") }), 422, "This test is locked and stays on");
  fails(() => sand({ version: version + 1 }), 409);
  inside(() => {
    sand({ lines: lines.map((l) => ({ ...l, on: l.locked })) });
    const row = one("SELECT revision,lines_json FROM qa_test_plans WHERE material='SAND' AND state='IN_FORCE'");
    assert.deepEqual([row.revision, JSON.parse(row.lines_json).map((l) => l.on)], [1, [true, false]]);
  });
  const limits = [{ key: "SILT", least: null, most: 8000 }];
  assert.deepEqual([judge(limits, { SILT: 8000 }), judge(limits, { SILT: 8001 }), judge([{ key: "A", least: null, most: null }], { A: 1 })], [true, false, null]);
});

test("the sets of a pour are decided together, and a set of another project never", () => {
  const items = all("SELECT t.id,t.version FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.location LIKE '%level 11' AND t.age_days=28").map(([id, version]) => ({ kind: "cube", id, version }));
  inside(() => {
    assert.deepEqual(call(decideTests, "sunitha.k", { action: "approve", items }), { decided: 3 });
    assert.equal(tracker({ state: "CHECKED" }).rows[0].sets, 3);
  });
  fails(() => call(decideTests, "rajesh.v", { action: "approve", items }), 404);
  // One that is refused leaves nothing decided.
  fails(() => call(decideTests, "sunitha.k", { action: "approve", items: [items[0], { ...items[1], version: 99 }] }), 409);
  assert.equal(C(items[0].id).state, "TESTED");
});

test("the element of a set: what the pour waited for, and the tests that never hold it", () => {
  const id = one("SELECT t.id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference='PC-0051' AND t.age_days=7 LIMIT 1").id,
    { element } = read(getTest, "sunitha.k", {}, { kind: "cube", id });
  assert.ok(element.before.length >= 3 && element.before.every((p) => p.word === "Cleared"));
  assert.deepEqual(element.after.map((x) => [x.ageDays, x.sets, x.done]), [[7, 7, 0], [28, 7, 0]]);
  // The laboratory does not see the pour card.
  assert.equal(read(getTest, "prakash.t", {}, { kind: "cube", id }).element, null);
});

test("the routes: 403 without the right, 404 for another project, and one answer for one key", async () => {
  const keeper = await login("naresh.p"), kiran = await login("kiran.j"), sunitha = await login("sunitha.k"), murali = await login("murali.d");
  for (const path of ["qa/test-tracker", "qa/lots", "qa/lab-equipment", "qa/test-plans", "qa/concrete-acceptance", "qa/test-compliance", "qa/test-plans/items"]) {
    await keeper(path, "GET", undefined, 403);
    await keeper(path + "?projectId=" + lake, "GET", undefined, 403);
    await kiran(path + "?projectId=" + bridge, "GET", undefined, 403);
    await sunitha(path + "?projectId=" + lake);
  }
  await keeper("qa/lots/" + lot("LOT-0031").id, "GET", undefined, 403);
  await kiran("qa/lots/" + lot("LOT-0030").id, "GET", undefined, 404);
  await kiran("qa/tests/material/" + testsOf(lot("LOT-0030"))[0].id, "GET", undefined, 404);
  await sunitha("qa/tests/other/" + testsOf(lot("LOT-0031"))[0].id, "GET", undefined, 422);
  assert.equal((await sunitha("qa/test-tracker?projectId=" + lake)).counts.waiting, 1);
  assert.equal((await sunitha("qa/test-tracker?projectId=" + lake + "&q=" + encodeURIComponent("50%"))).total, 0);
  await sunitha("qa/test-tracker?projectId=" + lake + "&due=NEVER", "GET", undefined, 422);
  assert.equal((await sunitha("qa/lots/" + lot("LOT-0031").id)).canDecide, false);
  await sunitha("qa/lots/" + lot("LOT-0031").id + "/accept", "POST", { version: lot("LOT-0031").version }, 403);
  await sunitha("qa/lots/" + lot("LOT-0031").id + "/reject", "POST", { version: lot("LOT-0031").version }, 403);
  await murali("qa/lots/" + lot("LOT-0031").id + "/accept", "POST", { version: lot("LOT-0031").version }, 409);
  await kiran("qa/lab-equipment", "POST", { projectId: lake }, 403);
  const machine = { projectId: lake, reference: "OVEN-1", kind: "OVEN", calibratedOn: "2026-06-01", validTo: "2027-05-31" },
    k = key(),
    made = await sunitha("qa/lab-equipment", "POST", machine, 201, k);
  assert.equal((await sunitha("qa/lab-equipment", "POST", machine, 201, k)).id, made.id);
  await sunitha("qa/lab-equipment", "POST", machine, 409);
  const id = one("SELECT t.sample_id id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference='PC-0051' LIMIT 1").id;
  await sunitha("qa/cubes/" + id + "/results", "POST", { ageDays: 14 }, 422);
  await kiran("qa/cubes/" + id + "/results", "POST", { ageDays: 7 }, 403);
  await kiran("qa/test-requests/" + testsOf(lot("LOT-0031"))[1].id + "/results", "POST", {}, 403);
});
