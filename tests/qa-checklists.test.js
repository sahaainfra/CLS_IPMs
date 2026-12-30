// ERP-110: check lines and tests are switched, added and locked through the
// protocol. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { demoItem, lotsDesk, plan, receipt } from "../seeds/demo/qaLots.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import {
  addExtraLine,
  addLine,
  decideChange,
  dropChange,
  getHistory,
  getList,
  getLists,
  putSetting,
  sendChange,
} from "../src/server/modules/qa/checklists.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { createItp, planPoints, saveChecklist } from "../src/server/modules/qa/itps.js";
import { checkCard, checksFor, raiseCard } from "../src/server/modules/qa/pourCards.js";
import { getCard } from "../src/server/modules/qa/pourPages.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { putPlan } from "../src/server/modules/qa/testPlans.js";
import { withSite } from "../src/server/modules/site/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { transaction } from "../src/server/platform/db/index.js";
import { elsewhere, lineOn, switched } from "../src/shared/qaChecklists.js";
const deps = withQa(withCtr(withSite(withEngg({ ...base, clock })))),
  lake = "LVR-A",
  bridge = "NH44-B",
  columns = lake + ".03.004",
  shut = "ITP-RCC-01_1",
  steel = "ITP-RCC-01_2",
  type = "QA_CHECKLIST_CHANGE",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params }, k),
  read = (fn, who, query, params) => fn(deps, { actor: actor(who), query, params }),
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
  list = (id, project = lake, element = undefined, who = "murali.d") => read(getList, who, { projectId: project, element }, { templateId: id }),
  line = (id, lineKey, element, project) => list(id, project, element).lines.find((l) => l.key === lineKey),
  set = (who, lineKey, body, templateId = shut) =>
    call(putSetting, who, { projectId: lake, reason: "Steel moulds have no joints", ...body }, { templateId, lineKey }),
  add = (who, body, templateId = shut) =>
    call(addLine, who, { projectId: lake, text: "Kicker checked", reason: "Kickers were out of line twice", ...body }, { templateId }),
  decide = (who, change, action = "approve", more = {}) =>
    call(decideChange, who, { action, version: one("SELECT version v FROM qa_line_settings WHERE id=?", change.id).v, ...more }, { id: change.id }),
  waits = () => one("SELECT * FROM qa_line_settings WHERE line_key='JOINTS' AND state='WAITING'"),
  why = "As agreed at the site meeting";
let d, shot = 0;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => d.photo(who, project, "lines-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  // A place of its own with one step of the ITP, and a request for it.
  place = (project, wbsCode, no, name, reference = "ITP-RCC-01") =>
    call(planPoints, project === lake ? "sunitha.k" : "rajesh.v", {
      itpId: one("SELECT id FROM qa_itps WHERE project_id=? AND reference=? AND state='APPROVED'", project, reference).id,
      wbsCode,
      location: name,
      steps: [{ no }],
    })[0],
  raise = (project, wbsCode, no = 1, name = "Place " + ++shot, reference) => {
    const who = project === lake ? "raju.b" : "gopal.k",
      row = call(raiseRequest, who, { projectId: project, pointId: place(project, wbsCode, no, name, reference), requestedFor: later(5), photoIds: photos(who, project, 2) });
    return one("SELECT * FROM qa_inspection_requests WHERE id=?", row.id);
  },
  linesOf = (row) => JSON.parse(row.checklist_json).map((l) => l.key);
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  d = lotsDesk(db, { mode: "test", demo: true });
  d.at("2026-12-18 10:40");
});

test("the word that covers a place last is the one that counts", () => {
  let l = { key: "A", on: true };
  l = switched(l, { itp: "I", wbs: "P.03" }, false);
  assert.deepEqual([lineOn(l, { itp: "I", wbs: "P.03.004" }), lineOn(l, { itp: "I", wbs: "P.030" }), lineOn(l, { itp: "J", wbs: "P.03" }), lineOn(l, { itp: "I" })], [false, true, true, true]);
  assert.deepEqual(elsewhere(l, { itp: "I" }), ["P.03"]);
  l = switched(l, { itp: "I", wbs: "P.03.004" }, true);
  assert.deepEqual([lineOn(l, { itp: "I", wbs: "P.03.004" }), lineOn(l, { itp: "I", wbs: "P.03.001" })], [true, false]);
  // A word for the wider place takes the narrower ones away.
  l = switched(l, { itp: "I", wbs: null }, true);
  assert.deepEqual([l.at.length, elsewhere(l, { itp: "I" }), switched(l, {}, false).at], [1, [], []]);
});

test("the demo of 18 Dec 2026: versions, locks, sources and what waits", () => {
  const x = list(shut),
    names = x.lines.filter((l) => l.on).map((l) => l.text);
  assert.deepEqual([x.title, x.itp, x.stepNo, x.revision, names.length], ["Staging and shuttering", "ITP-RCC-01", 1, 3, 6]);
  assert.deepEqual(x.lines.filter((l) => l.locked).map((l) => l.text), ["Cover blocks 40 mm fixed", "Shuttering plumb and aligned"]);
  assert.deepEqual(x.lines.map((l) => l.source), ["STANDARD", "STANDARD", "STANDARD", "STANDARD", "PROJECT", "ADDED"]);
  assert.deepEqual([x.lines[5].text, x.lines[5].photo, x.lines[5].addedBy], ["Shutter oil applied, no excess", true, "Sunitha K"]);
  assert.deepEqual([line(shut, "JOINTS", columns).on, line(shut, "JOINTS", columns).asked.action], [true, "OFF"]);
  const { lists, waiting, can } = read(getLists, "murali.d", { projectId: lake });
  assert.deepEqual(waiting.map((w) => [w.reference, w.by, w.action, w.text, w.element, w.with, w.canDecide]), [["CLC-0005", "Ramesh P", "OFF", "Plywood joints taped", columns, ["Murali D"], true]]);
  assert.deepEqual([can.ask, can.approve], [true, true]);
  assert.deepEqual(lists.filter((l) => l.kind === "CHECKLIST").map((l) => [l.id, l.on, l.all]), [[shut, 6, 6], [steel, 4, 4], ["ITP-RCC-01_3", 2, 2], ["ITP-RCC-01_7", 2, 2]]);
  assert.deepEqual([lists.find((l) => l.kind === "POUR").on, lists.filter((l) => l.kind === "TEST" && l.example).length], [9, 6]);
  const there = read(getLists, "gopal.k", { projectId: bridge });
  assert.deepEqual(there.waiting.map((w) => [w.by, w.text, w.list, w.with, w.canDecide]), [["Gopal K", "Weight per metre at site for 8 and 10 mm", "TEST_TMT", ["Murali D"], false]]);
  // The line for the pile caps came with RFI-0213, and the older requests are as they were.
  assert.deepEqual(["RFI-0211", "RFI-0213", "RFI-0142", "RFI-0144"].map((r) => linesOf(request(r)).length), [4, 5, 5, 6]);
  assert.deepEqual([list("ITP-PILE-01_3", bridge).lines.at(-1).on, list(steel, bridge).lines.at(-1).on, list(steel, bridge, bridge + ".03.002").lines.at(-1).on], [false, false, true]);
  const { versions } = read(getHistory, "murali.d", { projectId: lake }, { templateId: shut });
  assert.deepEqual(versions.map((v) => [v.revision, v.by, v.askedBy, v.change?.action ?? null, v.lines, v.inForce]), [
    [3, "Murali D", "Sunitha K", "ADD", 6, true],
    [2, "Murali D", "Murali D", "LOCK", 5, false],
    [1, "Murali D", "Murali D", "LOCK", 5, false],
    [0, "Sunitha K", null, null, 5, false],
  ]);
  assert.equal(versions[0].on.slice(0, 10), "2026-12-16");
});

test("a locked line is never switched off, and only the Quality Manager locks", () => {
  fails(() => set("sunitha.k", "COVER", { on: false }), 422, "This line is locked by the Quality Manager");
  fails(() => set("murali.d", "COVER", { on: false }), 422, "This line is locked by the Quality Manager");
  fails(() => set("sunitha.k", "CLEAN", { locked: true }), 403, "Quality access denied");
  fails(() => set("murali.d", "COVER", { locked: true }), 409);
  fails(() => call(putSetting, "murali.d", { projectId: lake, on: false, reason: why }, { templateId: "TEST_TMT", lineKey: "TENSILE" }), 422, "This line is locked by the Quality Manager");
  inside(() => {
    const { list: x } = set("murali.d", "CLEAN", { locked: true });
    assert.deepEqual([x.revision, x.lines.find((l) => l.key === "CLEAN").locked], [4, true]);
    set("murali.d", "CLEAN", { locked: false });
    set("murali.d", "CLEAN", { on: false, element: columns });
    // A lock would say that a line stands where it does not.
    fails(() => set("murali.d", "CLEAN", { locked: true }), 422, "Switch the line on everywhere before you lock it");
  });
  // A line that was locked while a switch-off waited stays on.
  inside(() => {
    set("murali.d", "JOINTS", { locked: true });
    fails(() => decide("murali.d", waits()), 422, "This line is locked by the Quality Manager");
  });
});

test("a switch-off waits, and then counts only for its project and its part of the work", () => {
  inside(() => {
    assert.ok(linesOf(raise(lake, columns)).includes("JOINTS"), "it stays on while it waits");
    const before = raise(lake, columns),
      done = decide("murali.d", waits());
    assert.deepEqual([done.state, list(shut).revision], ["APPROVED", 4]);
    assert.deepEqual([line(shut, "JOINTS").on, line(shut, "JOINTS").others.map((o) => o.code), line(shut, "JOINTS", columns).on], [true, [columns], false]);
    assert.ok(!linesOf(raise(lake, columns)).includes("JOINTS"));
    assert.ok(linesOf(raise(lake, lake + ".04.002")).includes("JOINTS"));
    assert.ok(linesOf(raise(bridge, bridge + ".03.002")).includes("JOINTS"));
    // The request that was raised before keeps its line and its version.
    const kept = one("SELECT * FROM qa_inspection_requests WHERE id=?", before.id);
    assert.deepEqual([linesOf(kept).includes("JOINTS"), one("SELECT revision r FROM qa_checklists WHERE id=?", kept.checklist_id).r], [true, 3]);
    // And back on, through the same way.
    const { change } = set("sunitha.k", "JOINTS", { on: true, element: columns, reason: "Plywood moulds came back" });
    assert.deepEqual([change.state, line(shut, "JOINTS", columns).on], ["WAITING", false]);
    decide("murali.d", change);
    assert.deepEqual([line(shut, "JOINTS", columns).on, line(shut, "JOINTS").others], [true, []]);
  });
  fails(() => set("ramesh.p", "JOINTS", { on: false, element: columns }), 409, "A change of this line waits already");
  fails(() => set("sunitha.k", "CLEAN", { on: false, reason: "short" }), 422, "Give the reason in 10 letters or more");
  fails(() => set("sunitha.k", "CLEAN", { on: true }), 409, "This line is on already");
  fails(() => set("sunitha.k", "CLEAN", {}), 422, "Switch the line on or off");
  fails(() => set("sunitha.k", "NOTHING", { on: false }), 404);
  fails(() => set("sunitha.k", "CLEAN", { on: false, element: bridge + ".03.002" }), 422, "Check the WBS code");
  // The last line of a list is not switched off.
  inside(() => {
    set("murali.d", "SLEEVES", { on: false }, "ITP-RCC-01_3");
    fails(() => set("murali.d", "FIXED", { on: false }, "ITP-RCC-01_3"), 422, "The last line of a list stays on");
  });
});

test("the approval: nobody approves the own change, it comes back with a word, and is sent again or dropped", () => {
  inside(() => {
    const { change } = add("sunitha.k", { hold: true });
    assert.deepEqual([change.state, change.with, list(shut).revision, list(shut).lines.length], ["WAITING", ["Murali D"], 3, 6]);
    fails(() => decide("sunitha.k", change), 403);
    fails(() => decide("ramesh.p", change), 403);
    fails(() => decide("murali.d", change, "approve", { offline: { at: later(0) } }), 409, "Decisions are made online, as per the protocol");
    fails(() => decide("murali.d", change, "return"), 422);
    fails(() => add("sunitha.k", { text: "kicker checked" }), 409, "This line waits for approval already");
    const back = decide("murali.d", change, "return", { comment: "Say at which element" });
    assert.deepEqual([back.state, back.sentBack], ["RETURNED", "Say at which element"]);
    fails(() => call(sendChange, "ramesh.p", {}, { id: change.id }), 403, "Only the maker can do this");
    inside(() => {
      call(dropChange, "sunitha.k", {}, { id: change.id });
      assert.equal(read(getLists, "sunitha.k", { projectId: lake }).waiting.some((w) => w.id === change.id), false);
    });
    call(sendChange, "sunitha.k", { reason: "Columns of every level, kickers were out twice" }, { id: change.id });
    // The same paper from My approvals.
    const flow = workflow(deps), { taskId } = flow.protocol(actor("murali.d"), { docType: type, docId: change.id });
    flow.transition(actor("murali.d"), taskId, "act", { action: "approve" }, key());
    const now = list(shut);
    assert.deepEqual([now.revision, now.lines.at(-1).text, now.lines.at(-1).hold, now.lines.at(-1).source], [4, "Kicker checked", true, "ADDED"]);
    assert.equal(all("SELECT 1 FROM core_audit WHERE entity='qa_line_settings' AND json_extract(after_json,'$.id')=?", change.id).length >= 4, true);
    fails(() => decide("murali.d", change), 409);
  });
});

test("an added line makes a new version; requests that are there keep theirs", () => {
  inside(() => {
    const before = raise(lake, columns);
    // The Quality Manager decides about the project at once.
    const { change, list: x } = add("murali.d", { text: "Verticality of the kicker", kind: "VALUE", unit: "mm", most: 5000, photo: true, element: columns });
    assert.deepEqual([change.state, x.revision, x.lines.at(-1).on], ["APPROVED", 4, true]);
    assert.deepEqual([line(shut, "OWN_2").on, linesOf(raise(lake, columns)).at(-1), linesOf(raise(lake, lake + ".04.002")).at(-1)], [false, "OWN_2", "OWN_1"]);
    assert.equal(linesOf(one("SELECT * FROM qa_inspection_requests WHERE id=?", before.id)).at(-1), "OWN_1");
    assert.equal(linesOf(request("RFI-0144")).length, 6);
    fails(() => add("murali.d", { text: "verticality of the kicker" }), 409, "This line is on the list already");
    fails(() => add("sunitha.k", { text: "Depth", kind: "VALUE", unit: "mm" }), 422, "Check the limits of a check line");
    fails(() => add("sunitha.k", { text: "Depth", kind: "MOOD" }), 422);
    fails(() => add("sunitha.k", { text: "" }), 422, "Write the check line");
    // Somebody else cannot lock a line by adding it.
    assert.equal(add("sunitha.k", { text: "Bracing seen", locked: true }).change.line.locked, false);
  });
  // The option of the project switches own lines off.
  inside(() => {
    call(putSettings, "ramesh.p", { key: "qa.opt.checklist_custom_lines", projectId: lake, value: false, reason: "Not at this project" });
    fails(() => add("sunitha.k", {}), 422, "Own check lines are switched off for this project");
    assert.equal(read(getLists, "sunitha.k", { projectId: lake }).can.ask, false);
  });
});

test("a company standard needs the Project Director and reaches every project", () => {
  inside(() => {
    const { change } = add("sunitha.k", { text: "Release agent approved", company: true });
    decide("murali.d", change);
    const row = () => read(getLists, "murali.d", { projectId: lake }).waiting.find((w) => w.id === change.id);
    assert.deepEqual([row().state, row().companyWide, list(shut).revision], ["WAITING", true, 3]);
    const [director] = row().with, who = one("SELECT id FROM iam_users WHERE name=?", director).id.split(":")[1];
    decide(who, change);
    const [here, there] = [list(shut), list(shut, bridge)];
    assert.deepEqual([here, there].map((x) => [x.revision, x.lines.at(-1).text, x.lines.at(-1).source, x.lines.at(-1).on]), [[4, "Release agent approved", "STANDARD", true], [1, "Release agent approved", "STANDARD", true]]);
    // The Quality Manager's own one goes to the Director only.
    const own = add("murali.d", { text: "Mould number written", company: true }).change;
    assert.deepEqual([own.state, own.with], ["WAITING", [director]]);
    // A list that a project makes later has the line of the company.
    db.prepare("UPDATE qa_checklists SET deleted_at='x' WHERE project_id=? AND reference='CL-SHUT'").run(bridge);
    const id = call(saveChecklist, "rajesh.v", { projectId: bridge, reference: "CL-SHUT", title: "Shuttering", lines: [{ key: "A", text: "Firm" }] });
    assert.deepEqual(JSON.parse(one("SELECT lines_json l FROM qa_checklists WHERE id=?", id).l).map((l) => l.text), ["Firm", "Release agent approved"]);
    fails(() => call(saveChecklist, "rajesh.v", { projectId: bridge, reference: "CL-SHUT", title: "Shuttering", version: 1, lines: [{ key: "A", text: "Firm" }] }), 403);
    fails(() => call(saveChecklist, "rajesh.v", { projectId: bridge, reference: "POUR-CARD", title: "Pour", lines: [{ key: "A", text: "Firm" }] }), 422, "Check the code of the checklist");
    fails(() => call(createItp, "rajesh.v", { projectId: bridge, reference: "ITP-X-01", title: "X", steps: [{ title: "A", kind: "SHUTTERING", type: "HOLD", checklistId: "none" }] }), 422);
  });
});

test("an extra line of one inspection stays there and is a proposal for the Quality Manager", () => {
  inside(() => {
    const row = request("RFI-0144"),
      x = call(startInspection, "sunitha.k", {}, { id: row.id }),
      extra = (body, who = "sunitha.k") =>
        call(addExtraLine, who, { version: x.version, text: "Shear stud welds checked", reason: "Studs were welded this morning", photo: true, ...body }, { id: x.id });
    fails(() => extra({ reason: "none" }), 422, "Give the reason in 10 letters or more");
    fails(() => extra({}, "deepa.s"), 403);
    fails(() => extra({ text: "Plywood joints taped" }), 409, "This line is on the list already");
    const page = extra({});
    assert.deepEqual([page.lines.length, page.lines.at(-1).key, page.lines.at(-1).extra, page.left], [7, "EXTRA_1", true, 7]);
    assert.deepEqual([list(shut).revision, list(shut).lines.length, linesOf(raise(lake, columns)).length], [3, 6, 6]);
    fails(() => call(saveAnswers, "sunitha.k", { version: x.version, answers: [{ key: "EXTRA_1" }] }, { id: x.id }), 422, "Add a photo to: Shear stud welds checked");
    const proposal = read(getLists, "murali.d", { projectId: lake }).waiting.find((w) => w.state === "PROPOSED");
    assert.deepEqual([proposal.request, proposal.by, proposal.canDecide, proposal.with], ["RFI-0144", "Sunitha K", true, []]);
    fails(() => decide("ramesh.p", proposal), 403);
    fails(() => decide("murali.d", proposal, "return"), 422, "Give a reason");
    inside(() => {
      decide("murali.d", proposal, "return", { comment: "Only for the steel columns of this level" });
      assert.deepEqual([list(shut).revision, one("SELECT state FROM qa_line_settings WHERE id=?", proposal.id).state], [3, "DISMISSED"]);
    });
    decide("murali.d", proposal);
    assert.deepEqual([list(shut).revision, linesOf(raise(lake, columns)).at(-1), linesOf(raise(lake, lake + ".04.002")).at(-1)], [4, "OWN_2", "OWN_1"]);
    assert.equal(linesOf(request("RFI-0144")).length, 7);
  });
});

test("a pour card keeps the checks of its day, with the value and the photo they need", () => {
  inside(() => {
    const raiseOne = (n) => {
      place(lake, columns, 1, "Pour place " + n);
      return call(raiseCard, "kiran.j", { projectId: lake, title: "Pour " + n, grade: "M40", volumeMilli: 9000, plannedAt: later(30), location: "Pour place " + n, wbsCode: columns });
    };
    const old = raiseOne(1);
    const set1 = (key, more) => call(putSetting, "murali.d", { projectId: lake, on: false, reason: why, ...more }, { templateId: "POUR-CARD", lineKey: key });
    fails(() => set1("COVER"), 422, "This line is locked by the Quality Manager");
    set1("PUMP", { element: columns });
    call(addLine, "murali.d", { projectId: lake, text: "Slump at the pour", kind: "VALUE", unit: "mm", least: 100000, most: 150000, photo: true, reason: why }, { templateId: "POUR-CARD" });
    const fresh = raiseOne(2);
    const has = (id) => getCard(deps, { actor: actor("murali.d"), params: { id } }).checksNeeded;
    assert.deepEqual([has(old.id).includes("PUMP"), has(old.id).includes("OWN_1"), has(fresh.id).includes("PUMP"), has(fresh.id).includes("OWN_1")], [true, false, false, true]);
    // The points of the card are not the matter here: it is put before the check.
    db.prepare("UPDATE qa_pour_cards SET state='SUBMITTED' WHERE id=?").run(fresh.id);
    const row = one("SELECT * FROM qa_pour_cards WHERE id=?", fresh.id),
      ticks = (value) => checksFor(row).map((k) => (k === "OWN_1" ? { key: k, ...value } : k)),
      tick = (value) => call(checkCard, "sunitha.k", { version: row.version, checks: ticks(value) }, { id: row.id });
    fails(() => tick({ valueMilli: 160000, photoIds: photos("sunitha.k", lake, 1) }), 422, "Outside the limit: Slump at the pour");
    fails(() => tick({ valueMilli: 120000 }), 422, "Add a photo to: Slump at the pour");
    fails(() => call(checkCard, "sunitha.k", { version: row.version, checks: ["NOTHING"] }, { id: row.id }), 422, "Tick the checks");
  });
  // Cards from before this prompt have the standard checks.
  assert.equal(checksFor({ planned_at: "2026-12-18T05:00:00.000Z", check_lines_json: null }).length, 8);
});

test("a new test of a material is made for new lots only", () => {
  inside(() => {
    const item = demoItem(d, lake, "STL-00991", "TMT Fe550D 8 mm, test", "MT", "STL"),
      tmt = plan("TMT"),
      own = { projectId: lake, text: "Weight per metre at site for 8 and 10 mm", frequency: "LOT", place: "SITE", dueDays: 1, unit: "kg/m", least: 390, reason: "Thin bars came light in the last loads" };
    call(putPlan, "murali.d", { projectId: lake, ...tmt, categoryCode: "STL", reason: "Agreed with the client for this project" });
    const load = () => receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: item.code ?? "STL-00991", milli: 5000, vendor: "DTT", challanNo: "L/" + ++shot }),
      tests = (l) => all("SELECT title FROM qa_tests WHERE lot_id=? ORDER BY rowid", l.id).map((t) => t.title),
      before = load(),
      { change } = call(addLine, "sunitha.k", own, { templateId: "TEST_TMT" }, key());
    assert.equal(tests(load()).length, 3, "the test waits for its approval");
    decide("murali.d", change);
    assert.deepEqual([tests(load()).at(-1), tests(load()).length, tests(before).length], [own.text, 4, 3]);
    const history = read(getHistory, "murali.d", { projectId: lake }, { templateId: "TEST_TMT" }).versions;
    assert.deepEqual(history.map((v) => [v.revision, v.askedBy, v.lines]), [[1, "Sunitha K", 4], [0, null, 3]]);
    fails(() => call(addLine, "sunitha.k", { ...own, text: "Bend at site", frequency: "RUN" }, { templateId: "TEST_TMT" }), 422, "Give the quantity or the days of this test");
    fails(() => call(putSetting, "sunitha.k", { projectId: lake, on: false, element: columns, reason: why }, { templateId: "TEST_TMT", lineKey: "WEIGHT" }), 422, "A test counts for the whole project");
  });
  // A plan that is still an example keeps the approved test until it is in force.
  inside(() => {
    const open = one("SELECT id FROM qa_line_settings WHERE list_kind='TEST' AND state='WAITING'");
    decide("murali.d", open);
    const x = list("TEST_TMT", bridge);
    assert.deepEqual([x.example, x.revision, x.lines.at(-1).source, one("SELECT count(*) n FROM qa_test_plans WHERE project_id=?", bridge).n], [true, 0, "ADDED", 0]);
  });
});

test("the routes: every one answers, with the right and in the own project", async () => {
  const [quality, supervisor, engineer] = [await login("sunitha.k"), await login("raju.b"), await login("gopal.k")],
    path = "qa/checklists/" + shut,
    body = { projectId: lake, text: "Wedges tight", reason: "Two wedges were loose at slab 13" };
  const lists = await quality("qa/checklists?projectId=" + lake);
  assert.ok(lists.lists.length > 5);
  assert.equal((await quality(path + "?projectId=" + lake + "&element=" + columns)).element, columns);
  assert.equal((await quality(path + "/history?projectId=" + lake)).versions.length, 4);
  for (const route of ["qa/checklists", path, path + "/history"]) {
    await supervisor(route, "GET", undefined, 403);
    await supervisor(route + "?projectId=" + lake, "GET", undefined, 403);
    await engineer(route + "?projectId=" + lake, "GET", undefined, 403);
  }
  await quality("qa/checklists/ITP-RCC-01_4?projectId=" + lake, "GET", undefined, 404);
  await quality("qa/checklists/TEST_CUBES?projectId=" + lake, "GET", undefined, 404);
  await supervisor(path + "/lines", "POST", body, 403);
  await supervisor(path + "/lines/CLEAN/setting", "PUT", { ...body, on: false }, 403);
  await engineer(path + "/lines", "POST", body, 403);
  // Pressed twice, it is one change.
  const same = key(),
    made = await quality(path + "/lines", "POST", body, 201, same);
  assert.equal((await quality(path + "/lines", "POST", body, 201, same)).change.id, made.change.id);
  assert.deepEqual([made.change.state, made.list.id], ["WAITING", shut]);
  const off = await quality(path + "/lines/CLEAN/setting", "PUT", { projectId: lake, on: false, element: columns, reason: why });
  assert.equal(off.change.reference, "CLC-0008");
  await engineer("qa/checklist-changes/" + off.change.id + "/decide", "POST", { action: "approve", version: 1 }, 404);
  await supervisor("qa/inspections/none/lines", "POST", body, 403);
});
