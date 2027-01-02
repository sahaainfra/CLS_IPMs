// ERP-118: the hard gate. Start of work, daily labour, measurement, the log of a crane and
// the pour card stand still without an active permit, and go on with one. No option, flag or
// right switches it off, and every refusal is one row in the log of the gates.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db } from "./helpers/catchup.js";
import { activePermit, bridge, call, deps, fails, gates, item, key, lake, later, now, one, start, tc2, undone, work, worker } from "./helpers/permits.js";
import { suspendPermit } from "../src/server/modules/hse/permits.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { getGate, gateLog } from "../src/server/modules/hse/permitGate.js";
import { heldOn, stopMeasure } from "../src/server/modules/hse/permitDays.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { writeEntry } from "../src/server/modules/plant/entries.js";
import { cards, checkCard, checkLinesOf, releaseCard, sendCard, startPour } from "../src/server/modules/qa/pourCards.js";
import { getCard } from "../src/server/modules/qa/pourPages.js";
import { getDeskItem } from "../src/server/modules/site/desk.js";
import { saveLabour, sendLabour } from "../src/server/modules/site/labour.js";
import { saveSheet } from "../src/server/modules/site/measures.js";
import { actOnItem } from "../src/server/modules/site/workItems.js";
import { permitView } from "../src/shared/hse.js";
test.before(start);
const slab15 = (more = {}) =>
    work({ wbsCode: lake + ".04.002", activityId: item("WI-0101").activity_id, workOrderItemId: item("WI-0101").work_order_item_id, unit: "MT", plannedMilli: 4000, location: "Tower B, slab 15", title: "Slab 15 Tower B: TMT fixing at the edge", heightMilli: 45000, ...more }),
  // The permit of the cage yard, asked for at 10:00 for 11:00, active from now on.
  cagePermit = (more = {}) => activePermit("gopal.k", { projectId: bridge, workItemId: item("WI-0207").id, workerIds: ["001", "002", "003"].map((n) => worker("KRP-W-" + n)), ...more }),
  scope = (project) => hseScope(deps, actor("naveen.t"), project, permitView, "ff.hse.p2104");

test("start of work: refused, held on the desk, and it passes with an active permit of that type at that place", () => {
  undone(() => {
    const w = slab15(),
      go = () => actOnItem(deps, { actor: actor("kiran.j"), params: { id: w.id }, body: { action: "start", version: one("SELECT version FROM site_work_items WHERE id=?", w.id).version } }, key()),
      desk = () => getDeskItem(deps, { actor: actor("kiran.j"), params: { id: w.id } }).permit,
      before = gates("WORK");
    fails(go, 409, "Held: no active permit for work at height");
    fails(go, 409, "Held: no active permit for work at height");
    assert.equal(gates("WORK") - before, 2);
    assert.deepEqual([desk().pass, desk().missing, desk().onWay, desk().canAsk], [false, ["WAH"], null, true]);
    // A permit of another type, or at another place, does not count.
    activePermit("kiran.j", { type: "GEN", workItemId: w.id, workerIds: [worker("BHV-W-101")] });
    fails(go, 409, "Held: no active permit for work at height");
    const p = activePermit("kiran.j", { workItemId: w.id, workerIds: [worker("BHV-W-101"), worker("BHV-W-102")] });
    assert.deepEqual([p.type, desk().pass, desk().permits[0].reference], ["WAH", true, p.reference]);
    assert.equal(go().state, "WORKING");
    // The permit ends: the work that goes on is held again.
    now(later(6.1));
    assert.equal(desk().pass, false);
  });
});

test("no flag, option or right lifts the gate", () => {
  undone(() => {
    const w = slab15(),
      go = (who = "kiran.j") => actOnItem(deps, { actor: actor(who), params: { id: w.id }, body: { action: "start", version: w.version } }, key());
    for (const [k, value] of [["hse.opt.permit_from_desk", false], ["hse.opt.high_risk_types", []]])
      call(putSettings, "mahesh.r", { key: k, projectId: lake, value, reason: "Test of the gate" });
    fails(go, 409, "Held: no active permit for work at height");
    assert.equal(call(getGate, "naveen.t", { projectId: lake, workItemId: w.id }).pass, false);
    for (const flag of ["ff.hse.p2101", "ff.hse.p2103", "ff.hse.p2104"]) db.prepare("UPDATE core_feature_flags SET enabled=0 WHERE flag=?").run(flag);
    fails(go, 409, "Held: no active permit for work at height");
  });
});

test("daily labour: the man-days outside an active permit are held, counted, and once in the log", () => {
  undone(() => {
    const cage = item("WI-0207"),
      order = one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0002'").id,
      line = (trade, headcount, parts) => ({ category: "SUBCONTRACTOR", workOrderId: order, trade, headcount, split: parts }),
      body = { projectId: bridge, day: "2026-12-18", lines: [line("Welder", 4, [{ workItemId: cage.id, manDaysMilli: 4000 }]), line("Piling crew", 20, [{ wbsCode: bridge + ".03.002", manDaysMilli: 20000 }])] },
      before = gates("LABOUR"),
      paper = call(saveLabour, "gopal.k", body),
      part = (trade) => paper.lines.find((l) => l.trade === trade).split[0];
    assert.deepEqual([paper.heldMilli, part("Welder").heldMilli, part("Welder").heldTypes, part("Piling crew").heldMilli], [4000, 4000, ["HOT"], undefined]);
    assert.equal(heldOn(scope(bridge), "2026-12-18"), 4000);
    // Saved again, it is the same refusal.
    const same = call(saveLabour, "gopal.k", { version: paper.version, lines: body.lines }, { id: paper.id });
    assert.equal(gates("LABOUR") - before, 1);
    const row = call(gateLog, "farhan.s", { projectId: bridge }).rows.find((x) => x.gate === "LABOUR");
    assert.deepEqual([row.item, row.type, row.reason], ["WI-0207", "HOT", "Labour held for a permit: hot work, 18 Dec 2026"]);
    // Six hours of a permit that names three welders: 2.25 of the 4 man-days are work.
    cagePermit();
    call(sendLabour, "gopal.k", {}, { id: same.id });
    assert.equal(heldOn(scope(bridge), "2026-12-18"), 1750);
  });
});

test("daily measurement and joint measurement: no quantity of a day without an active permit", () => {
  undone(() => {
    const w = slab15(),
      row = { workItemId: w.id, workOrderItemId: w.work_order_item_id, quantityMilli: 1200, proof: "MB 4", reason: "First bay" },
      save = (r = row) => call(saveSheet, "kiran.j", { projectId: lake, day: "2026-12-18", rows: [r] }),
      words = "No active permit for work at height on 18 Dec 2026. This work is not measured",
      before = gates("MEASURE");
    fails(save, 422, words);
    // Without the number of the work it is the same work at the same place.
    const { workItemId: _, ...bare } = row;
    fails(() => save({ ...bare, activityId: w.activity_id, location: w.location }), 422, words);
    assert.equal(gates("MEASURE") - before, 2);
    // Nor does another word for the place: the work of the activity on that day is held.
    const other = { activity_id: w.activity_id, wbs_code: w.wbs_code, location: "Lakeview site · Tower B, slab 16", quantity_milli: 1200 };
    fails(() => stopMeasure(scope(lake), other, "2026-12-18"), 422, words);
    // The joint measurement of Subcontracts asks the same for its days.
    const line = { activity_id: w.activity_id, wbs_code: w.wbs_code, location: "Lakeview site · Tower B, slab 15", quantity_milli: 1200 };
    fails(() => stopMeasure(scope(lake), line, "2026-12-16", "2026-12-18"), 422, "No active permit for work at height on 16 Dec 2026 – 18 Dec 2026. This work is not measured");
    activePermit("kiran.j", { workItemId: w.id, workerIds: [worker("BHV-W-101")] });
    stopMeasure(scope(lake), line, "2026-12-16", "2026-12-18");
    stopMeasure(scope(lake), other, "2026-12-18");
    // Days that begin before the first HIRA do not open the gate for the days after it.
    const late = slab15({ location: "Tower B, slab 17", heightMilli: undefined });
    db.prepare("UPDATE hse_hira SET approved_at='2026-12-10T05:00:00.000Z' WHERE project_id=? AND state='APPROVED'").run(lake);
    fails(() => stopMeasure(scope(lake), { ...line, location: late.location }, "2026-12-01", "2026-12-18"), 422);
    assert.equal(save().rows.find((r) => r.work_item_id === w.id).quantity_milli, 1200);
  });
});

test("the log of a crane: no lift without a lifting permit that names the crane", () => {
  undone(() => {
    const log = (more = {}) =>
        writeEntry(deps, actor("harish.m"), "logs", { projectId: lake, machineId: tc2, day: "2026-12-18", note: "Column shutters", shift: "Day", opening: "4600", closing: "4604", available: "8", ...more }, "create", key()),
      before = gates("MACHINE");
    fails(log, 422, "TC-2 did not lift: No active permit for heavy lift by crane on 18 Dec 2026");
    assert.deepEqual([gates("MACHINE") - before, one("SELECT machine_id FROM hse_gate_log WHERE gate='MACHINE' ORDER BY at DESC LIMIT 1").machine_id], [1, tc2]);
    // A shift in which it did not work needs none.
    undone(() => assert.equal(log({ closing: "4600", idle: "8", idleReason: "Rain" }).state, "DRAFT"));
    const lift = { projectId: lake, machineId: tc2 };
    assert.equal(call(getGate, "kiran.j", lift).pass, false);
    const p = activePermit("kiran.j", { type: "LFT", workItemId: item("WI-0102").id, machineIds: [tc2], workerIds: [worker("CLS-W-001")] });
    assert.deepEqual([call(getGate, "kiran.j", lift).pass, call(getGate, "kiran.j", lift).permits[0].reference], [true, p.reference]);
    assert.equal(log().state, "DRAFT");
  });
});

test("the pour card: its permits are a line of the server, and neither the release nor the pour passes without them", () => {
  undone(() => {
    const id = one("SELECT id FROM qa_pour_cards WHERE reference='PC-0052'").id,
      card = () => one(`SELECT * FROM ${cards} WHERE id=?`, id),
      line = () => call(getCard, "ramesh.p", {}, { id }).permitLine,
      release = () => call(releaseCard, "ramesh.p", { version: card().version }, { id });
    assert.deepEqual([line().pass, line().needed], [false, ["WAH"]]);
    db.prepare("UPDATE qa_planned_points SET state='DONE' WHERE id IN (SELECT point_id FROM qa_pour_card_points WHERE pour_card_id=?)").run(id);
    call(sendCard, "kiran.j", {}, { id });
    call(checkCard, "sunitha.k", { version: card().version, checks: checkLinesOf(card()).map((l) => l.key) }, { id });
    const before = gates("POUR");
    fails(release, 409, "Pour card PC-0052: held: no active permit for work at height");
    assert.equal(gates("POUR") - before, 1);
    // The pour is planned for 22 Dec, 06:00: the permit is there for that time.
    const p = activePermit("raju.b", { workItemId: item("WI-0101").id, from: "2026-12-22T00:00:00.000Z", to: "2026-12-22T10:00:00.000Z" });
    assert.deepEqual([line().pass, line().permits[0].reference], [true, p.reference]);
    assert.equal(release().state, "RELEASED");
    now("2026-12-22T00:35:00Z");
    undone(() => {
      call(suspendPermit, "anil.r", { reason: "Strong wind" }, { id: p.id });
      fails(() => call(startPour, "kiran.j", { at: later(0) }, { id }), 409, "Pour card PC-0052: held: no active permit for work at height");
    });
    assert.equal(call(startPour, "kiran.j", { at: later(0) }, { id }).state, "POURING");
  });
});
