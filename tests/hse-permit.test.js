// ERP-118: the permit from its request to its end. What the work fills in, the checks with
// their reasons, the decisions online, the time near the end, the board and the lists.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { advance } from "./helpers/auth.js";
import { activePermit, all, ask, authorise, bridge, call, deps, fails, gates, issue, item, key, lake, later, now, one, permit, photos, spot, start, tc2, undone, work, worker } from "./helpers/permits.js";
import { permitApprovals, permitBoard, scheduledPermits } from "../src/server/modules/hse/permitBoard.js";
import { dayCover, spansOf } from "../src/server/modules/hse/permitDays.js";
import { permitGate } from "../src/server/modules/hse/permitGate.js";
import { permitDraft, permitWork } from "../src/server/modules/hse/permitWork.js";
import { closePermit, extendPermit, decideExtension, getPermit, handBack, listPermits, refusePermit, resumePermit, submitPermit, suspendPermit } from "../src/server/modules/hse/permits.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { setWorkerState } from "../src/server/modules/hse/workers.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { permitView } from "../src/shared/hse.js";
test.before(start);
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}

test("a request from a work item fills everything, and the refused workers are named with the reason", () => {
  undone(() => {
    const slab = item("WI-0101"),
      draft = call(permitDraft, "raju.b", { projectId: lake, workItemId: slab.id }),
      word = (code) => draft.crew.find((w) => w.code === code);
    assert.deepEqual([draft.workItem, draft.types, draft.why, draft.hira, draft.jsa, draft.workOrder, draft.party], ["WI-0101", ["WAH"], [{ code: "WAH", by: "HIRA", value: "HIRA-0021" }], "HIRA-0021", "JSA-0204", "WOP-0001", "Bhavani Constructions"]);
    assert.deepEqual(draft.crew.filter((w) => w.picked).length, 24);
    assert.deepEqual([word("BHV-W-101").words.WAH, word("BHV-W-114").words.WAH, word("BHV-W-114").words.GEN], [[], ["Height training ended on 12 Dec 2026"], []]);
    assert.deepEqual(draft.issuers.map((u) => u.name).includes("Anil R"), true);
    assert.deepEqual(draft.onWay.reference, "PTW-0311");
    assert.deepEqual(draft.scaffolds.filter((s) => s.picked).map((s) => [s.tag, s.words.length]), [["SCF-L-01", 0], ["SCF-L-02", 0]]);
    assert.deepEqual(draft.scaffolds.find((s) => s.tag === "SCF-L-04").words, ["Scaffold SCF-L-04 has a red tag"]);
    const wah = draft.allTypes.find((x) => x.code === "WAH");
    // The notice of two hours, and the end of the shift.
    assert.deepEqual([wah.from, wah.to, wah.maxHours, wah.stops], ["2026-12-18T07:30:00.000Z", "2026-12-18T12:30:00.000Z", 12, []]);
    const before = gates("PERMIT_WORKER"),
      p = ask("raju.b", { workItemId: slab.id });
    assert.deepEqual([p.type, p.title, p.location, p.wbsCode, p.workItem, p.workOrder, p.jsa.reference, p.workers.length], ["WAH", slab.title, slab.location, slab.wbs_code, "WI-0101", "WOP-0001", "JSA-0204", 22]);
    assert.deepEqual(p.refusedWorkers.map((w) => [w.code, w.reason]), ["BHV-W-114", "BHV-W-121"].map((c) => [c, "Height training ended on 12 Dec 2026"]));
    assert.equal(gates("PERMIT_WORKER") - before, 2);
    assert.ok(p.drawings.length && p.drawings.every((d) => d.statusWord === "In use"));
    assert.deepEqual(p.steps.map((s) => [s.key, s.by ?? null]), [["REQUESTED", "Raju B"], ["ISSUED", null], ["AUTHORISED", null], ["ACTIVE", null], ["CLOSED", null]]);
  });
});

test("the height of the work picks the type and says why; a crane of the item comes with it", () => {
  undone(() => {
    const d = call(permitDraft, "kiran.j", { projectId: lake, workItemId: item("WI-0106").id });
    assert.deepEqual([d.types, d.why, d.day], [["WAH"], [{ code: "WAH", by: "HEIGHT", value: "42 m" }], "2026-12-19"]);
    assert.deepEqual(d.allTypes.find((x) => x.code === "WAH").from, "2026-12-19T02:30:00.000Z");
    const lift = work({ wbsCode: lake + ".03.004", location: "Tower B, core", machineIds: [tc2] }),
      l = call(permitDraft, "kiran.j", { projectId: lake, workItemId: lift.id });
    assert.deepEqual([l.types, l.why[0].by, l.machines.filter((m) => m.picked).map((m) => m.tag)], [["LFT"], "MACHINE", ["TC-2"]]);
    const p = ask("kiran.j", { workItemId: lift.id, workerIds: [worker("CLS-W-001")] });
    assert.deepEqual([p.type, p.machines.map((m) => m.tag)], ["LFT", ["TC-2"]]);
    // The list of the work says which permit is needed and which one is on its way.
    const row = call(permitWork, "kiran.j", { projectId: lake }).rows.find((x) => x.id === lift.id);
    assert.deepEqual([row.types, row.permit.reference, row.permit.stateWord], [["LFT"], p.reference, "Waiting to be issued"]);
  });
});

test("crane with papers that are over, a red scaffold and a removed worker are refused, each with one row in the log", () => {
  undone(() => {
    const before = gates();
    db.prepare("UPDATE plant_documents SET valid_to='2026-12-12' WHERE machine_id=? AND type='THIRD_PARTY_INSPECTION'").run(tc2);
    fails(() => ask("kiran.j", { workItemId: item("WI-0102").id, machineIds: [tc2], workerIds: [worker("CLS-W-001")] }), 422, "TC-2: the third-party inspection ended on 12 Dec 2026");
    fails(() => ask("raju.b", { workItemId: item("WI-0101").id, scaffoldTags: ["SCF-L-04"] }), 422, "Scaffold SCF-L-04 has a red tag");
    assert.equal(gates() - before, 2);
    const w = one("SELECT id,version FROM hse_workers WHERE code='BHV-W-101'");
    call(setWorkerState, "anil.r", { state: "REMOVED", reason: "Entered a barricaded zone twice", version: w.version }, { id: w.id });
    const p = ask("raju.b", { workItemId: item("WI-0101").id, workerIds: [w.id, worker("BHV-W-102")] });
    assert.deepEqual(p.refusedWorkers.map((x) => [x.code, x.reason]), [["BHV-W-101", "On the removal list"]]);
  });
});

test("decisions are online only, high risk waits for the Construction Manager, and a line may not apply", () => {
  undone(() => {
    const p = ask("raju.b", { workItemId: item("WI-0101").id });
    fails(() => issue("anil.r", p.id, { offline: { madeAt: later(0) } }), 409);
    // Only a line that need not be in place may be not applicable.
    fails(() => issue("anil.r", p.id, { answers: { HARNESS: "NA", EDGE: true, ACCESS: true, BELOW: true } }), 422, "Answer every line of the checklist first");
    const issued = issue("anil.r", p.id, { answers: { HARNESS: true, EDGE: true, ACCESS: "NA", BELOW: true } });
    assert.deepEqual([issued.state, issued.answers.ACCESS, issued.can.issue, issued.can.close], ["ISSUED", "NA", false, false]);
    assert.deepEqual([call(getPermit, "ramya.d", {}, { id: p.id }).can.authorise, call(getPermit, "raju.b", {}, { id: p.id }).can.authorise], [true, false]);
    fails(() => call(closePermit, "anil.r", { place: spot[lake], offline: { madeAt: later(0) } }, { id: p.id }), 409);
    const ok = authorise("ramya.d", p.id);
    assert.deepEqual([ok.state, ok.steps.find((s) => s.key === "AUTHORISED").by, ok.steps.find((s) => s.key === "ISSUED").designation], ["SCHEDULED", "Ramya D", "Health, Safety and Environment Engineer"]);
    const general = ask("raju.b", { type: "GEN", title: "Cleaning", location: "Ramp", workerIds: [worker("BHV-W-101")] });
    assert.equal(issue("anil.r", general.id).state, "SCHEDULED");
  });
});

test("refused with an observation in the same step, and asked for again with every check anew", () => {
  undone(() => {
    const p = ask("raju.b", { workItemId: item("WI-0101").id }),
      before = one("SELECT count(*) n FROM hse_observations").n;
    const x = call(refusePermit, "anil.r", { reason: "Toe board missing at grid C", observation: { severity: "HIGH", photoIds: photos("anil.r", lake, 1), place: spot[lake] } }, { id: p.id });
    assert.deepEqual([x.state, x.refusedReason, one("SELECT count(*) n FROM hse_observations").n - before], ["REFUSED", "Toe board missing at grid C", 1]);
    const seen = one("SELECT * FROM hse_observations WHERE permit_id=?", p.id);
    assert.deepEqual([seen.finding, seen.location, seen.severity, seen.state], ["Toe board missing at grid C", "Tower B, slab 14", "HIGH", "OPEN"]);
    fails(() => call(submitPermit, "kiran.j", { from: later(3), to: later(6) }, { id: p.id }), 403, "The supervisor of the permit asks for it again");
    const again = call(submitPermit, "raju.b", { from: later(3), to: later(6) }, { id: p.id });
    assert.deepEqual([again.state, again.type, again.workers.length, again.refusedWorkers.length, again.reference !== x.reference], ["REQUESTED", "WAH", 22, 2, true]);
    assert.equal(call(getPermit, "raju.b", {}, { id: p.id }).again.reference, again.reference);
    fails(() => call(submitPermit, "raju.b", { from: later(3), to: later(6) }, { id: p.id }), 409, "This permit is asked for again already");
    fails(() => call(submitPermit, "raju.b", { from: later(3), to: later(6) }, { id: again.id }), 409, "Only a refused permit is asked for again");
  });
  undone(() => {
    // The same request with the same key makes one permit and one number.
    const k = key(),
      body = { workItemId: item("WI-0101").id, from: later(3), to: later(6) };
    db.exec("SAVEPOINT k");
    assert.equal(ask("raju.b", body, k).reference, "PTW-0313");
    db.exec("ROLLBACK TO k; RELEASE k");
    assert.equal(ask("raju.b", body, k).reference, "PTW-0313");
  });
});

test("half an hour before the end the supervisor and the Safety Engineer are warned, once for each end", () => {
  undone(() => {
    const { id } = permit("PTW-0311"),
      tasks = () => all("SELECT user_id,title,completed_at IS NOT NULL FROM ui_work_items WHERE id LIKE 'hse-permit-end:" + id + "%' ORDER BY user_id");
    scheduledPermits(deps);
    assert.deepEqual(tasks(), []);
    now("2026-12-18T12:01:00Z");
    scheduledPermits(deps);
    scheduledPermits(deps);
    assert.deepEqual(tasks(), [["CLS:anil.r", "PTW-0311 · Ends at 18:00", 0], ["CLS:raju.b", "PTW-0311 · Ends at 18:00", 0]]);
    assert.equal(call(permitBoard, "ramya.d", { projectId: lake }).sites[0].columns.ending[0].reference, "PTW-0311");
    call(extendPermit, "raju.b", { to: "2026-12-18T13:30:00.000Z", reason: "One bay left" }, { id });
    call(decideExtension, "anil.r", { action: "approve" }, { id });
    call(decideExtension, "ramya.d", { action: "approve" }, { id });
    now("2026-12-18T13:05:00Z");
    scheduledPermits(deps);
    assert.deepEqual(tasks().map((x) => x[1]), ["PTW-0311 · Ends at 19:00", "PTW-0311 · Ends at 19:00"]);
    call(handBack, "raju.b", { safe: true, crewOut: true }, { id });
    assert.deepEqual(tasks().map((x) => x[2]), [1, 1]);
  });
});

test("a permit that is over and not handed back stops the next one of that supervisor at that place", () => {
  undone(() => {
    now("2026-12-18T14:40:00Z");
    const night = { workItemId: item("WI-0101").id, from: later(3), to: later(6) };
    fails(() => ask("raju.b", night), 422, "Hand back and close PTW-0311 first");
    assert.equal(call(getPermit, "raju.b", {}, { id: permit("PTW-0311").id }).handbackLate, true);
    call(handBack, "raju.b", { safe: true, crewOut: true }, { id: permit("PTW-0311").id });
    call(closePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 2) }, { id: permit("PTW-0311").id });
    assert.equal(ask("raju.b", night).state, "REQUESTED");
  });
});

test("the time between a suspension and the fresh checks was not under the permit", () => {
  undone(() => {
    const { id } = permit("PTW-0311"),
      g = hseScope(deps, actor("anil.r"), lake, permitView, "ff.hse.p2104"),
      slab = item("WI-0101"),
      of = { item: slab, workItemId: slab.id },
      minutes = () => spansOf(permit("PTW-0311"), "2026-12-17T18:30:00.000Z", "2026-12-18T18:30:00.000Z").map(([a, b]) => (Date.parse(b) - Date.parse(a)) / 60000);
    const whole = minutes()[0],
      room = dayCover(g, of, "2026-12-18").roomMilli;
    assert.ok(whole > 480 && room === 22000, whole + " " + room);
    call(suspendPermit, "anil.r", { reason: "Strong wind" }, { id });
    assert.equal(permitGate(g, of).pass, false);
    now("2026-12-18T09:10:00Z");
    call(resumePermit, "anil.r", { place: spot[lake], photoIds: photos("anil.r", lake, 2) }, { id });
    assert.equal(minutes().reduce((a, b) => a + b, 0), whole - 240);
    assert.equal(permitGate(g, of).pass, true);
    assert.equal(permitGate(g, of, "2026-12-18T08:00:00.000Z").pass, false);
    assert.ok(dayCover(g, of, "2026-12-18").roomMilli < room);
  });
});

test("the board of both sites, the work that is held, and what waits for each person", () => {
  undone(() => {
    const board = call(permitBoard, "naveen.t", { projectId: "all" }),
      names = (site) => Object.fromEntries(Object.entries(board.sites.find((s) => s.code === site).columns).map(([k, rows]) => [k, rows.map((x) => x.reference)]));
    assert.deepEqual(names(lake), { active: ["PTW-0311"], waiting: ["PTW-0312"], ending: [], open: [], refused: [] });
    assert.deepEqual(names(bridge), { active: ["PTW-0208"], waiting: ["PTW-0210"], ending: [], open: ["PTW-0205"], refused: ["PTW-0209"] });
    const held = board.sites.flatMap((s) => s.held).map((w) => [w.reference, w.missing.join(), w.permit?.reference ?? null]);
    // The pit of pier P8 has no permit, the welding waits for PTW-0210. The columns go on: only
    // their crane waits for PTW-0312, and its lift is held at the log of the crane.
    assert.deepEqual(held, [["WI-0201", "EXC", null], ["WI-0207", "HOT", "PTW-0210"]]);
    const past = call(permitBoard, "naveen.t", { projectId: lake, date: "2026-12-17" }).sites[0];
    assert.deepEqual([past.columns.active.map((x) => x.reference), past.held], [["PTW-0309"], []]);
    const waits = (who, projectId) => call(permitApprovals, who, { projectId }).rows.map((x) => [x.what, x.reference]);
    assert.deepEqual([waits("ramya.d", lake), waits("farhan.s", bridge), waits("raju.b", lake)], [[["AUTHORISE", "PTW-0312"]], [["ISSUE", "PTW-0210"]], []]);
    call(handBack, "mahender.g", { safe: true, crewOut: true }, { id: permit("PTW-0205").id });
    assert.deepEqual(waits("farhan.s", bridge), [["CLOSE", "PTW-0205"], ["ISSUE", "PTW-0210"]]);
  });
});

test("the register of both sites: by state, type and words, and the form from My work", () => {
  const list = (more) => call(listPermits, "naveen.t", { projectId: "all", ...more }).rows.map((x) => x.reference);
  assert.equal(list().length, 7);
  assert.deepEqual([list({ type: "HOT" }).sort(), list({ search: "slab 14" }).sort(), list({ state: "EXPIRED" })], [["PTW-0209", "PTW-0210"], ["PTW-0309", "PTW-0311"], ["PTW-0205"]]);
  fails(() => list({ type: "ABC" }), 422, "Choose the permit type");
  undone(() => {
    const w = work({ wbsCode: bridge + ".03.002", location: "Pier P9, pile cap", depthMilli: 2500, title: "Excavation of the cap P9" }, bridge),
      row = workRows(deps, actor("gopal.k"), bridge).find((r) => r.title.startsWith(w.reference));
    assert.deepEqual([row.detail, row.link], ["Permit to ask for · Deep excavation", `/hse/permit-request?project=${bridge}&q=${encodeURIComponent(`w~${w.id}~EXC~`)}`]);
  });
});

test("every route of these pages: refused without the right, and another project does not exist", async () => {
  const no = await as("naresh.p"),
    raju = await as("raju.b"),
    anil = await as("anil.r"),
    { id } = permit("PTW-0208");
  for (const path of ["hse/permits", "hse/permits/draft", "hse/permit-work", "hse/permits/board", "hse/permit-approvals", "hse/gate-log", "hse/permit-gate", "hse/permits/" + id, `hse/permits/${id}/check`])
    await no(path, "GET", undefined, 403);
  for (const step of ["submit", "issue", "authorise", "refuse", "close"]) await no(`hse/permits/${id}/${step}`, "POST", {}, 403);
  // The Safety Engineer does not ask, the supervisor does not issue.
  await anil("hse/permit-work", "GET", undefined, 403);
  await raju(`hse/permits/${permit("PTW-0312").id}/issue`, "POST", {}, 403);
  await raju("hse/permits/board?projectId=" + bridge, "GET", undefined, 403);
  await raju("hse/permits/" + id, "GET", undefined, 404);
  assert.deepEqual((await raju("hse/permits/board")).sites.map((s) => s.code), [lake]);
  assert.equal((await raju(`hse/permits/draft?projectId=${lake}&workItemId=${item("WI-0101").id}`)).types[0], "WAH");
  // The same request twice over HTTP makes one permit.
  const body = { projectId: lake, workItemId: item("WI-0101").id, from: later(4), to: later(6) },
    k = key(),
    [a, b] = [await raju("hse/permits", "POST", body, 201, k), await raju("hse/permits", "POST", body, 201, k)];
  assert.equal(a.reference, b.reference);
  assert.equal((await raju(`hse/permits/${a.id}/check`)).workers.length, 0);
});

test("a permit that is active now is issued and authorised in the same hour when it is urgent", () => {
  undone(() => {
    fails(() => ask("raju.b", { workItemId: item("WI-0101").id, from: later(0), to: later(3) }), 422, "Give 2 hours of notice, or say why it is urgent");
    const p = activePermit("raju.b", { workItemId: item("WI-0101").id });
    assert.deepEqual([p.state, p.urgentReason, p.minutesLeft > 300], ["ACTIVE", "The crew is waiting", true]);
  });
});
