// The additions of Quality (ERP-111), each behind its own option.
import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { cubeLabels, qaDesk } from "../seeds/demo/qa.js";
import { seedQaAdditionRows } from "../seeds/demo/qaAdditions.js";
import { runRatings } from "../src/server/modules/ctr/ratings.js";
import { addFinding, auditSheet, endFinding, finishAudit, getAudit, listAudits, markPart, scoreOf, startAudit } from "../src/server/modules/qa/audits.js";
import { byQr, labelSheet, printLabels } from "../src/server/modules/qa/cubeLabels.js";
import { getCuring, listCuring, markMissed, recordDay, setCement } from "../src/server/modules/qa/curing.js";
import { elementPaper, getElement, listElements, zoneFile } from "../src/server/modules/qa/elementFile.js";
import { getLookahead, movePoint } from "../src/server/modules/qa/lookahead.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { finishPour } from "../src/server/modules/qa/pourCards.js";
import { getCard } from "../src/server/modules/qa/pourPages.js";
import { giveOver } from "../src/server/modules/qa/handovers.js";
import { castCubes, enterCubeResult } from "../src/server/modules/qa/tests.js";
import { sendSample } from "../src/server/modules/qa/testSteps.js";
import { enterWeather, getWeather, readForecasts, tickMeasures, weatherGate } from "../src/server/modules/qa/weather.js";
import { qaScope } from "../src/server/modules/qa/service.js";
import { sections } from "../src/server/modules/ui/myDaySections.js";
import { workspace } from "../src/server/modules/ui/navigation.js";
import { transaction } from "../src/server/platform/db/index.js";
import { auditLines, warningsOf } from "../src/shared/qaAdditions.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  card = (reference) => one("SELECT * FROM qa_pour_cards WHERE reference=?", reference),
  india = (time) => new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString(),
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
const now = "2026-12-18 10:40",
  plain = (row) => ({ ...row }),
  call = (fn, who, body, params, k = key()) => d.call(fn, who, body, params, k),
  read = (fn, who, query, params) => fn(d.deps, { actor: d.who(who), query: query ?? {}, params }),
  photo = (who, project, time = now) => d.photo(who, project, "additions-" + ++shot, time),
  option = (project, name, value) =>
    call(putSettings, project === lake ? "ramesh.p" : "venkat.s", { key: name, projectId: project, value, reason: "For this test" }),
  switchOff = (project, name) => {
    const value = { "qa.opt.cube_qr": false, "qa.opt.element_quality_file": false, "qa.opt.monthly_audit": false }[name] ?? {
      "qa.opt.pour_weather": { on: false, rain: 60, hot: 35, cold: 5 },
      "qa.opt.curing_log": { on: false, opc: 7, ppc: 10 },
      "qa.opt.inspection_lookahead": { on: false, perDay: 6 },
    }[name];
    option(project, name, value);
  },
  at = (time, fn) => {
    d.at(time);
    try {
      return fn();
    } finally {
      d.at(now);
    }
  },
  setOf = (reference, n = 0) =>
    all("SELECT s.* FROM qa_cube_samples s JOIN qa_pour_cards c ON c.id=s.pour_card_id WHERE c.reference=? ORDER BY s.cast_at", reference)[n],
  testOf = (sample, age) => one("SELECT * FROM qa_cube_tests WHERE sample_id=? AND age_days=?", sample.id, age);
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  d = qaDesk(db, { mode: "test", demo: true });
  d.at(now);
});

test("labels: one for each cube and age, printed once as a set, on a sheet and on the small printer", async () => {
  const pc = card("PC-0051");
  assert.deepEqual(plain(one("SELECT count(*) n,min(printed_at) at,min(prints) p FROM qa_cube_labels l JOIN qa_cube_tests t ON t.id=l.test_id JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.pour_card_id=?", pc.id)), { n: 42, at: india("2026-12-14 15:30"), p: 1 });
  const shown = read(getCard, "kiran.j", {}, { id: pc.id }).labels;
  assert.deepEqual([shown.labels, shown.sets, shown.ages], [42, 7, [7, 28]]);
  inside(() => {
    // Printing again makes no second label.
    assert.equal(call(printLabels, "prakash.t", { pourCardId: pc.id }).labels, 42);
    assert.deepEqual(plain(one("SELECT count(*) n,max(prints) p FROM qa_cube_labels l JOIN qa_cube_tests t ON t.id=l.test_id JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.pour_card_id=?", pc.id)), { n: 42, p: 2 });
  });
  for (const size of ["a4", "roll"]) {
    const file = await read(labelSheet, "prakash.t", { pourCardId: pc.id, size });
    assert.equal(file.bytes.subarray(0, 5).toString(), "%PDF-");
    assert.deepEqual(file.faults, []);
  }
  fails(() => call(printLabels, "prakash.t", { pourCardId: card("PC-0052").id }), 409, "No cube set is cast yet");
  fails(() => call(printLabels, "murali.d", { pourCardId: pc.id }), 403);
  fails(() => call(printLabels, "yusuf.m", { pourCardId: pc.id }), 404);
  // A set that was cast while the option was off gets its labels when they are printed.
  inside(() => {
    switchOff(bridge, "qa.opt.cube_qr");
    const s = call(castCubes, "yusuf.m", { projectId: bridge, grade: "M35", location: "Pier P5, shaft", castAt: india("2026-12-18 09:00") });
    assert.deepEqual(cubeLabels(d.s, s.tests[0].id), []);
    fails(() => call(printLabels, "yusuf.m", { sampleId: s.id }), 404, "Page unavailable");
    option(bridge, "qa.opt.cube_qr", true);
    assert.equal(call(printLabels, "yusuf.m", { sampleId: s.id }).labels, 6);
  });
});

test("a cube is scanned before its result; the wrong age, another set and a tested cube are refused", () => {
  const first = setOf("PC-0051"),
    second = setOf("PC-0051", 1),
    week = testOf(first, 7),
    month = testOf(first, 28),
    machine = one("SELECT id FROM qa_lab_equipment WHERE reference='CTM-1'").id,
    codes = cubeLabels(d.s, week.id),
    scan = (code, more = {}, who = "prakash.t") => read(byQr, who, { code, ...more }),
    enter = (labels, who = "prakash.t") =>
      call(enterCubeResult, who, { version: testOf(first, 7).version, strengthsMilli: [27200, 27000, 27400], testedOn: "2026-12-21", equipmentId: machine, labels }, { id: week.id });
  fails(() => scan(codes[0]), 409, "This cube is for another age: its day has not come");
  at("2026-12-21 10:00", () => {
    const x = scan(codes[1]);
    assert.deepEqual([x.cubeNo, x.ageDays, x.sample, x.pourCard, x.grade, x.test], [2, 7, first.reference, "PC-0051", "M30", "cube_" + week.id]);
    fails(() => scan(cubeLabels(d.s, month.id)[0]), 409, "This cube is for another age: its day has not come");
    fails(() => scan(cubeLabels(d.s, month.id)[0], { testId: week.id }), 422, "This cube is for another age");
    fails(() => scan(cubeLabels(d.s, testOf(second, 7).id)[0], { testId: week.id }), 422, "This cube is of another set");
    fails(() => scan("inv_items:1"), 404, "Record not found");
    fails(() => scan(codes[0], {}, "yusuf.m"), 404);
    fails(() => scan(codes[0], {}, "kiran.j"), 403);
    fails(() => scan("", {}, "kiran.j"), 403);
    for (const wrong of [undefined, [], codes.slice(0, 2), ["x", "y", "z"]]) fails(() => enter(wrong), 422, "Scan the cube label");
    fails(() => enter([codes[0], codes[0], codes[2]]), 422, "Scan each cube of the set once");
    fails(() => enter([...codes.slice(0, 2), cubeLabels(d.s, month.id)[2]]), 422, "This cube is for another age");
    inside(() => {
      enter(codes);
      assert.equal(testOf(first, 7).state, "TESTED");
      assert.deepEqual(all("SELECT scanned_by b FROM qa_cube_labels WHERE test_id=?", week.id).map((x) => x.b), Array(3).fill("CLS:prakash.t"));
      fails(() => scan(codes[0]), 409, "This cube is tested already");
    });
    // Cubes at an outside laboratory come back as its report.
    inside(() => {
      call(sendSample, "prakash.t", { version: week.version, laboratoryId: "SSTL", sentOn: "2026-12-21" }, { kind: "cube", id: week.id });
      enter(undefined);
      assert.equal(testOf(first, 7).state, "TESTED");
    });
    inside(() => {
      switchOff(lake, "qa.opt.cube_qr");
      fails(() => scan(codes[0]), 404, "Page unavailable");
      enter(undefined);
      assert.equal(testOf(first, 7).state, "TESTED");
    });
  });
});

test("weather: above the settings it warns, the Project Manager is told, and the permission needs the measures or a reason", () => {
  const limits = { rain: 60, hot: 35, cold: 5 },
    r = (rainPercent, leastMilli, mostMilli) => warningsOf({ rainPercent, leastMilli, mostMilli }, limits);
  assert.deepEqual([r(59, 5000, 35000), r(60, 5000, 35000), r(0, 4999, 20000), r(0, 20000, 35001), r(null, null, null)], [[], ["RAIN"], ["COLD"], ["HOT"], []]);
  const pc = card("PC-0052"),
    w = read(getWeather, "ramesh.p", {}, { id: pc.id });
  assert.deepEqual([w.rainPercent, w.warnings.map((x) => x.key), w.measures.map((m) => [m.key, m.ticked]), w.joint, w.toldTo, w.settled], [70, ["RAIN"], [["COVER", true], ["JOINT", true]], "Planned joint at grid D", "Ramesh P", true]);
  assert.deepEqual([read(getCard, "venkat.s", {}, { id: card("PC-0047").id }).weather].map((x) => [x.mostMilli, x.warnings]), [[31000, []]]);
  const scope = () => ({ ...qaScope(d.deps, d.who("ramesh.p"), lake, "qa.pour_card.view", "ff.qa.p2005") }),
    gate = (words) => weatherGate(scope(), card("PC-0052"), words);
  inside(() => {
    gate();
    const now = one("SELECT * FROM qa_pour_weather WHERE pour_card_id=?", pc.id);
    fails(() => call(tickMeasures, "kiran.j", { version: now.version, measures: ["JOINT"] }, { id: pc.id }), 422, "Say where the pour can stop");
    call(tickMeasures, "kiran.j", { version: now.version, measures: ["COVER"] }, { id: pc.id });
    for (const words of [undefined, "", "ok"]) fails(() => gate(words), 422, "Weather warning: tick the measures, or give the reason in 10 letters or more");
    gate("The rain ends before the pour reaches grid B");
    assert.deepEqual([read(getWeather, "ramesh.p", {}, { id: pc.id })].map((x) => [x.settled, x.reasonBy]), [[true, "Ramesh P"]]);
    // A new reading keeps what is ticked, asks again and tells again.
    const next = call(enterWeather, "kiran.j", { to: india("2026-12-22 15:00"), rainPercent: 10, leastMilli: 30000, mostMilli: 38000 }, { id: pc.id });
    assert.deepEqual([next.warnings.map((x) => x.key), next.settled, next.reason], [["HOT"], false, null]);
    assert.deepEqual(all("SELECT completed_at IS NULL open FROM ui_work_items WHERE id LIKE 'qa-weather:%' ORDER BY created_at,rowid").map((x) => x.open), [0, 1]);
    assert.equal(read(getWeather, "ramesh.p", {}, { id: pc.id }).earlier.length, 1);
  });
  const bad = (body, words) => fails(() => call(enterWeather, "kiran.j", { to: india("2026-12-22 15:00"), rainPercent: 5, mostMilli: 30000, ...body }, { id: pc.id }), 422, words);
  bad({ rainPercent: 101 }, "Check the chance of rain");
  bad({ mostMilli: undefined }, "Check the temperature");
  bad({ leastMilli: 31000 }, "Check the temperature");
  bad({ to: india("2026-12-22 05:00") }, "Check the time of the pour");
  bad({ rainFrom: india("2026-12-22 05:00") }, "Check the hours of the rain");
  fails(() => call(enterWeather, "ravi.t", { rainPercent: 5, mostMilli: 30000 }, { id: pc.id }), 403);
  fails(() => call(enterWeather, "gopal.k", {}, { id: pc.id }), 404);
  fails(() => call(enterWeather, "kiran.j", {}, { id: card("PC-0051").id }), 409, "This pour is over");
  inside(() => {
    switchOff(lake, "qa.opt.pour_weather");
    assert.equal(read(getCard, "kiran.j", {}, { id: pc.id }).weather, null);
    fails(() => read(getWeather, "kiran.j", {}, { id: pc.id }), 404, "Page unavailable");
    gate();
  });
  // The site report of the day counts while nobody entered anything.
  inside(() => {
    db.prepare("DELETE FROM qa_pour_weather").run();
    d.s.save("site_dprs", { project_id: lake, reference: "DPR-TEST", scope: "SITE", day: "2026-12-22", weather: "HEAVY_RAIN", temperature_c: 24 });
    const log = read(getWeather, "ramesh.p", {}, { id: pc.id });
    assert.deepEqual([log.source, log.warnings.map((x) => x.key), log.settled], ["SITE_LOG", ["RAIN"], false]);
  });
});

test("the forecast comes from the service of the settings, and a service that fails stops nothing", async () => {
  const asked = [],
    hours = Array.from({ length: 24 }, (_, i) => `2026-12-20T${String(i).padStart(2, "0")}:00`),
    config = { ...d.deps.config, weatherProvider: "open-meteo", weatherUrl: "https://weather.example/v1/forecast", weatherKey: "secret" },
    deps = (fetch) => ({ ...d.deps, config, fetch }),
    good = async (url) => {
      asked.push(url);
      return { ok: true, json: async () => ({ hourly: { time: hours, temperature_2m: hours.map(() => 24.5), precipitation_probability: hours.map((_, i) => (i === 3 ? 80 : 10)) } }) };
    };
  db.exec("SAVEPOINT f");
  try {
    // With no service nobody is asked.
    assert.equal(await readForecasts(d.deps), 0);
    await assert.rejects(readForecasts(deps(async () => ({ ok: false, status: 500 }))), /answered 500/);
    db.prepare("DELETE FROM qa_pour_weather WHERE pour_card_id=?").run(card("PC-0053").id);
    assert.equal(await readForecasts(deps(good)), 1);
    assert.deepEqual([asked[0].searchParams.get("apikey"), asked[0].searchParams.get("start_date")], ["secret", "2026-12-20"]);
    const w = read(getWeather, "ramesh.p", {}, { id: card("PC-0053").id });
    assert.deepEqual([w.source, w.rainPercent, w.rainFrom, w.rainTo, w.mostMilli, w.toldTo], ["FORECAST", 80, "2026-12-20T03:00:00.000Z", "2026-12-20T04:00:00.000Z", 24500, "Ramesh P"]);
    // Within three hours it does not ask again.
    assert.equal(await readForecasts(deps(good)), 0);
  } finally {
    db.exec("ROLLBACK TO f; RELEASE f");
  }
});

test("curing: each day on its day with a photo; a day without one is missed and the Construction Manager is told", () => {
  const pc = card("PC-0051"),
    x = read(getCuring, "ramya.d", {}, { pourCardId: pc.id }),
    record = (who, body, project = lake) => call(recordDay, who, { method: "PONDING", photoIds: [photo(who, project)], ...body }, { pourCardId: pc.id });
  assert.deepEqual([x.now, x.of, x.first, x.until, x.cement, x.state], [5, 10, "2026-12-14", "2026-12-24", "PPC", "MISSED"]);
  assert.deepEqual(x.days.map((y) => y.state), ["RECORDED", "RECORDED", "RECORDED", "MISSED", "TODAY", ...Array(5).fill("COMING")]);
  assert.equal(x.days[3].toldTo, "Ramya D");
  const task = one("SELECT * FROM ui_work_items WHERE id=?", `qa-curing:${pc.id}:2026-12-17`);
  assert.deepEqual([task.user_id, task.title], ["CLS:ramya.d", "A curing day was missed"]);
  assert.equal(markMissed(d.deps), 0);
  fails(() => record("raju.b", { photoIds: [] }), 422, "Add a photo of the curing");
  fails(() => record("raju.b", { method: "SUN" }), 422, "Choose how it is cured");
  fails(() => record("raju.b", { day: "2026-12-17" }), 409, "A curing day is entered on its day");
  fails(() => record("ramya.d"), 403);
  fails(() => record("mahender.g", {}, bridge), 404);
  const day = () => sections.get("qaCuring")(d.deps, d.who("raju.b"), lake, "2026-12-18");
  assert.equal(day().rows.length, 1);
  inside(() => {
    const done = record("raju.b");
    assert.equal(done.days[4].state, "RECORDED");
    fails(() => record("raju.b"), 409, "This day is entered already");
    assert.equal(day(), 0);
  });
  // What the phone made on the missed day without signal still counts, with its time.
  inside(() => {
    const late = record("raju.b", { offline: { madeAt: india("2026-12-17 17:00") } });
    assert.deepEqual([late.days[3].state, late.days[3].offline, late.missed], ["RECORDED", true, 0]);
    assert.ok(one("SELECT completed_at FROM ui_work_items WHERE id=?", task.id).completed_at);
  });
  // The cement changes the days while it goes on.
  inside(() => {
    fails(() => call(setCement, "kiran.j", { version: pc.version, cement: "LIME" }, { pourCardId: pc.id }), 422, "Choose the cement");
    assert.equal(call(setCement, "kiran.j", { version: pc.version, cement: "OPC" }, { pourCardId: pc.id }).of, 7);
  });
  // The night after the next day without a photo.
  inside(() =>
    at("2026-12-20 00:05", () => {
      assert.equal(markMissed(d.deps), 2);
      assert.equal(markMissed(d.deps), 0);
    }),
  );
  inside(() => {
    switchOff(lake, "qa.opt.curing_log");
    fails(() => read(listCuring, "ramya.d", { projectId: lake }), 404, "Page unavailable");
    fails(() => record("raju.b"), 404, "Page unavailable");
    assert.equal(at("2026-12-20 00:05", () => markMissed(d.deps)), 0);
    assert.equal(day(), 0);
    assert.equal(read(getCard, "kiran.j", {}, { id: pc.id }).curingAsks, false);
  });
});

test("the curing days begin with the end of the pour; without a cement the longer time counts", () => {
  const pc = card("PC-0047"),
    finish = (more = {}) => {
      db.prepare("UPDATE rmc_tickets SET state='RECEIVED',accepted_milli=coalesce(accepted_milli,quantity_milli) WHERE pour_id=? AND state IN ('DISPATCHED','ARRIVED')").run(pc.rmc_requisition_id);
      call(finishPour, "gopal.k", { version: pc.version, at: india("2026-12-18 10:35"), ...more }, { id: pc.id });
      return read(getCuring, "gopal.k", {}, { pourCardId: pc.id });
    };
  fails(() => read(getCuring, "gopal.k", {}, { pourCardId: pc.id }), 409, "The curing days begin when the pour is over");
  assert.deepEqual(read(listCuring, "gopal.k", { projectId: bridge }).next.map((x) => x.reference), ["PC-0047"]);
  assert.deepEqual([undone(() => finish()), undone(() => finish({ cement: "OPC" }))].map((x) => [x.of, x.cement, x.first]), [[10, null, "2026-12-18"], [7, "OPC", "2026-12-18"]]);
  inside(() => {
    switchOff(bridge, "qa.opt.curing_log");
    fails(() => finish(), 404, "Page unavailable");
  });
});

test("the quality file holds every record of the element and nothing of another, and says what is open", async () => {
  const list = read(listElements, "murali.d", { projectId: lake }),
    slab = list.rows.find((r) => r.name === "Tower B, slab 13"),
    x = read(getElement, "murali.d", {}, { elementKey: slab.key }),
    part = (kind) => x.contents.find((c) => c.kind === kind),
    rows = (title) => x.sections.find((s) => s.title === title)?.rows ?? [];
  assert.ok(list.zones.some((z) => z.zone === "Tower B" && z.elements >= 5));
  const own = all("SELECT reference FROM qa_inspection_requests WHERE location='Tower B, slab 13' AND state<>'DRAFT' ORDER BY reference").map((r) => r.reference);
  assert.deepEqual(rows("Requests for inspection (RFI)").map((r) => r.number).sort(), own);
  assert.ok(own.includes("RFI-0136") && own.includes("RFI-0137"));
  assert.match(part("Requests for inspection").record, /RFI-0136 \(closed by its re-inspection\)/);
  assert.equal(part("Drawings").record, "LVR-STR-TB-112 Rev C");
  assert.deepEqual([part("Pour card").record, part("Pour card").word], ["PC-0051", "Poured"]);
  assert.deepEqual([part("Cube samples").record, part("Cube samples").word], ["7 samples", "7-day 21 Dec 2026"]);
  assert.equal(part("Curing").word, "Watch");
  assert.equal(part("NCRs").record, "None");
  assert.ok(x.missing.some((m) => m.words === "PC-0051: curing of 17 Dec 2026 missed"));
  assert.ok(x.missing.some((m) => m.words === "7 samples, 7 days: due 21 Dec 2026"));
  const other = read(getElement, "murali.d", {}, { elementKey: list.rows.find((r) => r.name === "Tower B, slab 12").key });
  assert.equal(other.contents.find((c) => c.kind === "NCRs").record, "NCR-0019");
  assert.ok(!JSON.stringify(other.sections).includes("PC-0051"));
  // Material: only a slip whose request named this place.
  inside(() => {
    const slip = one("SELECT id,requisition_id r,reference FROM inv_issue_slips WHERE project_id=? AND state='POSTED' AND requisition_id IS NOT NULL LIMIT 1", lake);
    const item = one("SELECT id FROM site_work_items WHERE project_id=? LIMIT 1", lake).id;
    db.prepare("UPDATE site_work_items SET location='Tower B, slab 13' WHERE id=?").run(item);
    db.prepare("UPDATE inv_requisitions SET source_work_item_id=? WHERE id=?").run(item, slip.r);
    db.prepare("UPDATE inv_issues SET quality_state='NO_REPORT' WHERE slip_id=?").run(slip.id);
    const y = read(getElement, "murali.d", {}, { elementKey: slab.key });
    assert.deepEqual(y.contents.filter((c) => c.kind === "Material").map((c) => [c.record, c.word]), [[slip.reference, "No test report"]]);
    assert.ok(y.missing.some((m) => m.words.includes("No test report")));
  });
  // The Director has no right to the cubes: the file says so and shows none.
  const director = db.prepare("SELECT u.login FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE a.role_code='DIR' LIMIT 1").get().login,
    seen = read(getElement, director, {}, { elementKey: slab.key });
  assert.deepEqual(seen.contents.filter((c) => c.word === "Not shown").map((c) => c.kind), ["Pour card", "Cube samples", "Curing", "Material"]);
  assert.ok(!JSON.stringify(seen).includes("CUB-"));
  const file = await elementPaper(d.deps, d.who("murali.d"), slab.key);
  assert.deepEqual([file.bytes.subarray(0, 5).toString(), file.faults], ["%PDF-", []]);
  fails(() => read(getElement, "rajesh.v", {}, { elementKey: slab.key }), 403);
  fails(() => read(getElement, "kiran.j", {}, { elementKey: slab.key }), 403);
  for (const k of ["x", "", Buffer.from(JSON.stringify([lake, "nowhere"])).toString("base64url")]) fails(() => read(getElement, "murali.d", {}, { elementKey: k }), 404, "Record not found");
  inside(() => {
    switchOff(lake, "qa.opt.element_quality_file");
    fails(() => read(getElement, "murali.d", {}, { elementKey: slab.key }), 404, "Page unavailable");
    assert.ok(read(listElements, "murali.d", { projectId: "all" }).rows.every((r) => r.projectId === bridge));
  });
});

test("the files of a handover zone come as one ZIP with an index", async () => {
  const z = await read(zoneFile, "murali.d", { projectId: bridge, zone: "Pier P8" }),
    b = z.bytes,
    names = [];
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50; ) {
    const size = b.readUInt32LE(at + 18),
      length = b.readUInt16LE(at + 26);
    names.push(b.subarray(at + 30, at + 30 + length).toString());
    at += 30 + length + size;
  }
  const count = read(listElements, "murali.d", { projectId: bridge }).zones.find((x) => x.zone === "Pier P8").elements;
  assert.deepEqual([names[0], names.length], ["00-index.csv", count + 1]);
  assert.equal(z.type, "application/zip");
  fails(() => read(zoneFile, "murali.d", { projectId: bridge, zone: "Tower B" }), 404);
  fails(() => read(zoneFile, "sunitha.k", { projectId: bridge, zone: "Pier P8" }), 403);
});

test("look-ahead: points and requests by day and engineer, over the capacity, with a hand-over and a moved point", () => {
  const get = (query = {}, who = "murali.d") => read(getLookahead, who, { projectId: lake, ...query }),
    cell = (x, name, day) => x.rows.find((r) => r.name === name).cells.find((c) => c.day === day),
    x = get();
  assert.deepEqual([x.days[0], x.days.length, x.until], ["2026-12-18", 7, "2027-01-07"]);
  assert.deepEqual([cell(x, "Sunitha K", "2026-12-18").items.map((i) => i.reference), cell(x, "Sunitha K", "2026-12-21").count], [["RFI-0144"], 2]);
  const p7 = cell(read(getLookahead, "murali.d", { projectId: bridge }), "Rajesh V", "2026-12-21");
  assert.deepEqual([p7.count, p7.witnesses, p7.witnessNames], [1, 1, ["Sanjay M"]]);
  inside(() => {
    const itpId = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id;
    for (let n = 0; n < 5; n++)
      call(planPoints, "sunitha.k", {
        itpId,
        wbsCode: lake + ".03.004",
        location: "Tower B, beam " + n,
        steps: [{ no: 1, title: "Beam B" + n, plannedOn: "2026-12-21", elements: ["B" + n] }],
      });
    const full = cell(get(), "Sunitha K", "2026-12-21");
    assert.deepEqual([full.count, full.over], [7, true]);
    option(lake, "qa.opt.inspection_lookahead", { on: true, perDay: 7 });
    assert.equal(cell(get(), "Sunitha K", "2026-12-21").over, false);
    // A day that is handed over counts with the other engineer.
    undone(() => {
      call(giveOver, "sunitha.k", { projectId: lake, from: "2026-12-21", to: "2026-12-21", toUserId: "CLS:deepa.s", reason: "On leave" });
      assert.deepEqual([cell(get(), "Sunitha K", "2026-12-21").count, cell(get(), "Deepa S", "2026-12-21").count], [0, 7]);
    });
    const point = full.items.find((i) => i.title === "Beam B0");
    fails(() => call(movePoint, "sunitha.k", { version: point.version, plannedOn: "2026-12-22" }, { id: point.id }), 422, "Give a reason");
    fails(() => call(movePoint, "kiran.j", { version: point.version, plannedOn: "2026-12-22", reason: "Steel is late" }, { id: point.id }), 403);
    call(movePoint, "sunitha.k", { version: point.version, plannedOn: "2026-12-22", reason: "Steel is late" }, { id: point.id });
    assert.deepEqual([cell(get(), "Sunitha K", "2026-12-21").count, cell(get(), "Sunitha K", "2026-12-22").count], [6, 1]);
    // It still holds what it held.
    assert.deepEqual(plain(one("SELECT state,point_type t FROM qa_planned_points WHERE id=?", point.id)), { state: "PLANNED", t: "HOLD" });
  });
  fails(() => get({ from: "2026-12-17" }), 422, "Choose a day of the next three weeks");
  fails(() => get({}, "rajesh.v"), 403);
  fails(() => get({}, "kiran.j"), 403);
  inside(() => {
    switchOff(lake, "qa.opt.inspection_lookahead");
    fails(() => get(), 404, "Page unavailable");
  });
});

test("the audit: marks, findings, the score, and the rating of the subcontractor once", () => {
  const list = read(listAudits, "murali.d", { projectId: "all" }),
    score = (r) => r.parts.map((p) => [p.name, p.scoreBp, p.word]);
  assert.deepEqual(list.rows.map((r) => [r.projectId, r.period, r.state, score(r)]), [
    [lake, "2026-11", "FINAL", [[null, 8200, "Good"], ["Bhavani Constructions", 7800, "Watch"]]],
    [bridge, "2026-11", "FINAL", [[null, 8500, "Good"], ["Krishna Piling Works", 8000, "Good"]]],
  ].map((r, i) => [...r.slice(0, 3), r[3].map((p, n) => [list.rows[i].parts[n].name, p[1], p[2]])]));
  assert.ok(list.rows[0].parts[1].name.startsWith("Bhavani"));
  assert.deepEqual(list.missing.map((m) => [m.projectId, m.period, m.dueOn, m.late]), [[lake, "2026-12", "2026-12-26", false], [bridge, "2026-12", "2026-12-26", false]]);
  assert.equal(scoreOf([{ key: "A" }, { key: "B" }], { A: { marks: 5 } }), null);
  const firm = list.rows[0].parts[1].subcontractorId,
    start = (body = {}, who = "murali.d") => call(startAudit, who, { projectId: lake, auditedOn: "2026-12-18", subcontractorIds: [firm], ...body });
  fails(() => start({ auditedOn: "2026-11-30" }), 409, "This month has its audit already");
  fails(() => start({ auditedOn: "2026-12-19" }), 422, "Check the date");
  fails(() => start({ subcontractorIds: [list.rows[1].parts[1].subcontractorId] }), 422, "Choose the subcontractors");
  fails(() => start({}, "sunitha.k"), 403);
  inside(() => {
    let a = start();
    fails(() => start(), 409, "This month has its audit already");
    assert.deepEqual([a.reference, a.parts.map((p) => p.lines.length)], ["AUD-0003", [auditLines.length, 5]]);
    const mark = (n, marks, more = {}, who = "murali.d") =>
      (a = call(markPart, who, { version: a.parts[n].version, marks: Object.fromEntries(a.parts[n].lines.map((l) => [l.key, { marks }])), photoIds: [photo("murali.d", lake)], ...more }, { id: a.parts[n].id }));
    fails(() => mark(0, 11), 422, "Check the marks");
    fails(() => mark(1, 5, { marks: { TANK: { marks: 5 } } }), 422, "Check the marks");
    fails(() => mark(0, 5, {}, "kiran.j"), 403);
    mark(0, 9);
    fails(() => call(finishAudit, "murali.d", { version: a.version }, { id: a.id }), 422, "Give the marks of every line first");
    mark(1, 6, { photoIds: [] });
    fails(() => call(finishAudit, "murali.d", { version: a.version }, { id: a.id }), 422, "Add a photo to each part of the audit");
    mark(1, 6);
    const find = (body, who = "murali.d") => call(addFinding, who, { lineKey: "CEMENT", words: "Bags on the wet floor", photoIds: [photo(who, lake)], ...body }, { id: a.parts[1].id });
    fails(() => find({ kind: "ACTION" }), 422);
    fails(() => find({ kind: "NCR", severity: "MINOR", location: "Store", photoIds: [] }), 422, "Add a photo of the finding");
    a = find({ kind: "ACTION", ownerId: "CLS:kiran.j", dueOn: "2026-12-20" });
    a = find({ kind: "NCR", severity: "MINOR", location: "Store" });
    const ncr = one("SELECT * FROM qa_ncrs WHERE id=?", a.parts[1].findings[1].ncrId);
    assert.deepEqual([ncr.origin_kind, ncr.origin_id, ncr.responsible_type], ["AUDIT", a.parts[1].findings[1].id, "SUBCONTRACTOR"]);
    a = call(finishAudit, "murali.d", { version: a.version }, { id: a.id });
    assert.deepEqual([a.state, a.parts.map((p) => p.scoreBp), a.open], ["FINAL", [9000, 6000], 2]);
    fails(() => mark(0, 10), 409, "This audit is finished");
    // The person of the action ends it, nobody else.
    const f = a.parts[1].findings[0];
    fails(() => call(endFinding, "raju.b", { version: f.version, evidence: "Moved" }, { id: f.id }), 403);
    call(endFinding, "kiran.j", { version: f.version, evidence: "Moved on planks", photoIds: [] }, { id: f.id });
    assert.equal(read(getAudit, "ramesh.p", {}, { id: a.id }).open, 1);
    assert.match(auditSheet(d.deps, d.who("murali.d"), { id: a.id }).rows[1].score, /^60 %$/);
    // January: the month is rated with the score of the audit, whatever was typed.
    at("2027-01-05 10:00", () => {
      const rate = (more = {}) => runRatings(d.deps, d.who("anil.m"), { projectId: lake, period: "2026-12", entries: [{ subcontractorId: firm, progress: 80, quality: 99, safety: 90, compliance: 90 }], ...more }).rows[0];
      const rating = rate();
      assert.deepEqual([rating.components.quality, rating.components.qualityAudit], [60, { reference: "AUD-0003", score: 60 }]);
      assert.equal(read(getAudit, "murali.d", {}, { id: a.id }).parts[1].rating, "USED");
      fails(() => rate(), 422, "Explain the correction");
    });
  });
  // November was rated before its audit counted: that rating stays.
  assert.equal(read(getAudit, "murali.d", {}, { id: list.rows[0].id }).parts[1].rating, "BEFORE");
  inside(() => {
    switchOff(lake, "qa.opt.monthly_audit");
    fails(() => read(listAudits, "murali.d", { projectId: lake }), 404, "Page unavailable");
    fails(() => start(), 404, "Page unavailable");
  });
});

test("an option that is off in every project takes its page out of the menu", () => {
  const paths = () => workspace(d.deps, d.who("murali.d"), "all").entries.map((e) => e.path),
    pages = { "/qa/curing": "qa.opt.curing_log", "/qa/element-files": "qa.opt.element_quality_file", "/qa/lookahead": "qa.opt.inspection_lookahead", "/qa/audits": "qa.opt.monthly_audit" };
  assert.ok(Object.keys(pages).every((p) => paths().includes(p)));
  for (const [path, name] of Object.entries(pages))
    inside(() => {
      switchOff(lake, name);
      assert.ok(paths().includes(path));
      switchOff(bridge, name);
      assert.ok(!paths().includes(path), path);
    });
});

test("the routes answer 403 without the right, also with no id, and the demo runs twice", async () => {
  const none = await login("swathi.g"),
    quality = await login("murali.d"),
    slab = read(listElements, "murali.d", { projectId: lake }).rows[0].key,
    pc = card("PC-0051").id;
  for (const path of ["qa/cubes/by-qr", "qa/cubes/labels", `qa/pour-cards/${pc}/weather`, "qa/curing", "qa/curing/" + pc, "qa/element-files", "qa/element-files/" + slab, "qa/element-files/zone", "qa/lookahead", "qa/audits", "qa/audits/draft", "qa/audits/x"])
    await none(path, "GET", undefined, 403);
  for (const path of [`qa/curing/${pc}/days`, "qa/audits", "qa/cubes/labels"]) await none(path, "POST", {}, 403);
  assert.ok((await quality("qa/curing?projectId=" + lake)).rows.length);
  assert.ok((await quality("qa/lookahead?projectId=" + bridge)).rows.length);
  assert.ok((await quality("qa/audits?projectId=all")).rows.length);
  assert.ok((await quality(`qa/pour-cards/${card("PC-0052").id}/weather`)).warnings.length);
  const pdf = await quality(`qa/element-files/${slab}?format=pdf`);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  const audit = await quality("qa/reports/quality-audit?format=pdf&id=" + one("SELECT id FROM qa_audits LIMIT 1").id);
  assert.equal(audit.subarray(0, 5).toString(), "%PDF-");
  assert.equal(seedQaAdditionRows(db, { mode: "test", demo: true }), 0);
});
