import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { decide as agree } from "./helpers/receipts.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { addElements } from "../src/server/modules/engg/elements.js";
import { withSite } from "../src/server/modules/site/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withRmc } from "../src/server/modules/rmc/index.js";
import { files } from "../src/server/modules/core/files/service.js";
import { registerPourGate, pourGate } from "../src/server/modules/core/pourGate.js";
import { workHolds } from "../src/server/modules/core/workHolds.js";
import { listHoldPoints, reopenPoint, waivePoint } from "../src/server/modules/qa/holdPoints.js";
import { decide } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { checkCard, checkLinesOf, finishPour, putRequest, raiseCard, releaseCard, sendCard, startCuring, startPour } from "../src/server/modules/qa/pourCards.js";
import { draftCard, getCard, listCards } from "../src/server/modules/qa/pourPages.js";
import { plantAnswers } from "../src/server/modules/qa/pourPlant.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { getRequest } from "../src/server/modules/qa/requestPage.js";
import { qaScope } from "../src/server/modules/qa/service.js";
import { castCubes } from "../src/server/modules/qa/tests.js";
import { event } from "../src/server/modules/rmc/delivery.js";
import { access, discard, save as saveRequest, submit } from "../src/server/modules/rmc/operations.js";
import { production } from "../src/server/modules/rmc/plan.js";
import { readPage } from "../src/server/modules/rmc/reads.js";
import { saveQuantities, sendQuantities } from "../src/server/modules/site/quantities.js";
import { postDesk } from "../src/server/modules/site/desk.js";
import { askMaterial, getProposal } from "../src/server/modules/site/requisitions.js";
import { putSelection } from "../src/server/modules/site/selections.js";
import { emit } from "../src/server/platform/events/index.js";
import { transaction } from "../src/server/platform/db/index.js";
import { quantityType } from "../src/shared/siteDesk.js";
const store = mkdtempDisposableSync("/tmp/pour-card-");
test.after(() => store.remove());
const deps = withQa(withCtr(withSite(withEngg(withRmc({ ...base, config: { ...base.config, fileRoot: store.path }, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  card = (reference) => one("SELECT * FROM qa_pour_cards WHERE reference=?", reference),
  request = (reference) => one("SELECT * FROM qa_inspection_requests WHERE reference=?", reference),
  point = (title) => one("SELECT * FROM qa_planned_points WHERE title=?", title),
  pour = (project, code) => one("SELECT * FROM rmc_pours WHERE project_id=? AND source_code=?", project, code),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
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
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } };
let desk, shot = 0;
const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "pour-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  // The inspection of a request from its start to an approval of all or some elements.
  approve = (who, id, more = {}) => {
    const project = one("SELECT project_id p FROM qa_inspection_requests WHERE id=?", id).p,
      x = call(startInspection, who, {}, { id });
    if (x.lines.length)
      call(saveAnswers, who, {
        version: x.version,
        answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.kind === "VALUE" && { valueMilli: l.most }), ...(l.photo && { photoIds: photos(who, project, 1) }) })),
      }, { id: x.id });
    return call(decide, who, { version: one("SELECT version v FROM qa_inspection_requests WHERE id=?", id).v, result: "APPROVED", place: place[project], photoIds: photos(who, project, 3), ...more }, { id });
  },
  ticks = (row) => checkLinesOf(row).map((l) => l.key),
  // The two photos of a receipt, made on the phone of the site.
  photosFor = async (project) => {
    const f = files(deps),
      up = async (name) => (await f.upload(actor("gopal.k"), { projectId: project, name: name + ".png", mime: "image/png", purpose: "DELIVERY", taken_at: later(0), lat: 15830000, lng: 78050000 }, readFileSync("seeds/demo/service-before.png"), key())).id;
    return { ticketPhoto: await up("ticket"), pourPhoto: await up("pour") };
  },
  // The Quality Engineer and the Project Manager, after the maker sent the card.
  permit = (reference, maker = "kiran.j", qce = "sunitha.k", pm = "ramesh.p") => {
    const id = card(reference).id;
    call(sendCard, maker, {}, { id });
    call(checkCard, qce, { version: card(reference).version, checks: ticks(card(reference)) }, { id });
    return call(releaseCard, pm, { version: card(reference).version }, { id });
  },
  schedule = (who, r) => {
    const now = one("SELECT * FROM rmc_pours WHERE id=?", r.id);
    return production(access(deps, actor(who), "requisitions", r.project_id, "rmc.requisition.schedule"), r.id, { version: now.version, plantId: now.plant_id, slot: "07:00" }, "schedule");
  },
  approvedRequest = (id) => db.prepare("UPDATE wf_instances SET status='APPROVED' WHERE doc_id=?").run(id),
  control = (who, project, id) => readPage(access(deps, actor(who), "control", project), {}, null).rows.find((r) => r.id === id);
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = qaDesk(db, { ...deps.config });
});

test("the cards of 18 Dec 2026: what holds each one, its request, its loads and its cubes", () => {
  const rows = call(listCards, "ramesh.p", { projectId: lake }).rows,
    say = (r) => [r.reference, r.stateWord, r.grade, r.volumeMilli, r.cubeSetsPlanned, r.points.map((p) => [p.kind, p.request, p.state])];
  assert.deepEqual(rows.map(say), [
    ["PC-0053", "Held", "M40", 24000, 3, [["REINFORCEMENT", "RFI-0139", "DONE"], ["SHUTTERING", "RFI-0144", "REQUESTED"]]],
    ["PC-0052", "Held", "M30", 199250, 7, [["SHUTTERING", "RFI-0142", "DONE"], ["REINFORCEMENT", null, "PLANNED"], ["EMBEDMENTS", null, "PLANNED"]]],
    ["PC-0051", "Poured", "M30", 199250, 7, rows[2].points.map((p) => [p.kind, p.request, "DONE"])],
  ]);
  assert.deepEqual([rows[0].request.reference, rows[0].request.word, rows[0].request.stop], [
    "PR-12",
    "Locked at the plant",
    "Pour card PC-0053 is not released: Shuttering RFI-0144 waiting with Sunitha K",
  ]);
  assert.equal(rows[1].holdWords, "Reinforcement; Embedments");
  const cap = call(getCard, "venkat.s", {}, { id: card("PC-0047").id });
  assert.deepEqual(
    [cap.stateWord, cap.releasedBy, cap.loads.received, cap.loads.planned, cap.loads.rejected, cap.loads.slumpLeast, cap.loads.slumpMost, cap.request.slump, cap.cubeSetsTaken, cap.cubeSetsPlanned],
    ["Pouring", "Venkat S", 18, 26, 0, 95000, 120000, { least: 75000, most: 125000, minutes: null }, 3, 6],
  );
  // The cubes stand at the loads that they were taken from.
  assert.deepEqual(cap.loads.rows.filter((t) => t.cubeSets).map((t) => t.number), ["P7-02", "P7-09", "P7-16"]);
  const slab = call(getCard, "kiran.j", {}, { id: card("PC-0051").id });
  assert.deepEqual(slab.tests.map((x) => [x.ageDays, x.dueOn, x.sets]), [[7, "2026-12-21", 7], [28, "2027-01-11", 7]]);
  // Before the pour the days are those of the planned time.
  assert.deepEqual(call(getCard, "kiran.j", {}, { id: card("PC-0053").id }).tests.map((x) => x.dueOn), ["2026-12-27", "2027-01-17"]);
  const both = call(listCards, "murali.d", { projectId: "all" });
  assert.deepEqual([both.total, both.counts.pouring, both.rows.length], [4, 1, 4]);
  assert.deepEqual(call(listCards, "murali.d", { projectId: "all", list: "poured" }).rows.map((r) => r.reference), ["PC-0051"]);
});

test("no batching before the OK, and the request locks again when an inspection is withdrawn", () => {
  const r = pour(lake, "PR-12"),
    stop = "Pour card PC-0053 is not released: Shuttering RFI-0144 waiting with Sunitha K";
  inside(() => {
    approvedRequest(r.id);
    fails(() => schedule("ravi.t", r), 409, stop);
    // The control room shows the lock before anyone presses.
    assert.deepEqual([control("ravi.t", lake, r.id).lock.stop, control("ravi.t", lake, r.id).lock.reference], [stop, "PC-0053"]);
    approve("sunitha.k", request("RFI-0144").id);
    fails(() => schedule("ravi.t", r), 409, "Pour card PC-0053 has no pouring permission yet");
    // The Project Manager of the other project has no say here, and nothing is decided offline.
    const id = card("PC-0053").id;
    call(sendCard, "kiran.j", {}, { id });
    call(checkCard, "sunitha.k", { version: card("PC-0053").version, checks: ticks(card("PC-0053")) }, { id });
    assert.equal(call(getCard, "ramesh.p", {}, { id }).stateWord, "Ready to release");
    fails(() => call(releaseCard, "venkat.s", { version: card("PC-0053").version }, { id }), 404);
    fails(() => call(releaseCard, "kiran.j", { version: card("PC-0053").version }, { id }), 403);
    fails(() => call(releaseCard, "ramesh.p", { version: card("PC-0053").version, offline: { madeAt: later(0) } }, { id }), 409, "Decisions are made online, as per the protocol");
    call(releaseCard, "ramesh.p", { version: card("PC-0053").version }, { id });
    assert.equal(call(getCard, "kiran.j", {}, { id }).request.word, "Not released to batching");
    schedule("ravi.t", r);
    assert.equal(one("SELECT production_state p FROM rmc_pours WHERE id=?", r.id).p, "SCHEDULED");
    // The Quality Manager withdraws the inspection of the shuttering.
    const p = point("Columns C1 to C24, level 12 shuttering and cover"),
      body = { version: p.version, reason: "The shuttering moved after the inspection" };
    fails(() => call(reopenPoint, "ramesh.p", body, { id: p.id }), 403);
    fails(() => call(reopenPoint, "murali.d", { ...body, reason: "Moved" }, { id: p.id }), 422, "Write the reason in 10 letters or more");
    const open = call(reopenPoint, "murali.d", body, { id: p.id });
    assert.deepEqual([open.state, open.request, open.reopened.by], ["PLANNED", null, "Murali D"]);
    assert.deepEqual([call(getCard, "kiran.j", {}, { id }).stateWord, control("ravi.t", lake, r.id).lock.stop], ["Held", "Pour card PC-0053 is not released: Shuttering not inspected yet"]);
    // Nothing is batched and nothing leaves the plant now.
    const batch = { projectId: lake, day: "2026-12-18", pourId: r.id, quantity: "6", cost: "1", cement: "1", stone20: "1", stone10: "1", sand: "1", admixture: "0" };
    fails(() => saveRequest(access(deps, actor("ravi.t"), "batches", lake, "rmc.batch.create"), batch), 409, "Pour card PC-0053 is not released: Shuttering not inspected yet");
    fails(() => call(startPour, "kiran.j", { at: later(0) }, { id }), 409);
    // The old decision and its time stay, and a new request may be raised.
    const old = call(getRequest, "kiran.j", {}, { id: request("RFI-0144").id });
    assert.deepEqual([old.state, !!old.finalizedAt, old.decisions.length], ["APPROVED", true, 1]);
    const again = call(raiseRequest, "raju.b", { projectId: lake, pointId: p.id, requestedFor: later(5), photoIds: photos("raju.b", lake, 2) });
    approve("sunitha.k", again.id);
    assert.equal(control("ravi.t", lake, r.id).lock.stop, null);
  });
});

test("a newer revision of the drawing opens what was inspected on the old one", () => {
  inside(() => {
    approve("sunitha.k", request("RFI-0144").id);
    const p = () => point("Columns C1 to C24, level 12 shuttering and cover"),
      [ref] = JSON.parse(request("RFI-0144").drawing_refs_json);
    assert.equal(p().state, "DONE");
    const say = (projectId) =>
      emit(deps, actor("ramesh.p"), "engg.revision.superseded", {
        projectId, drawingId: ref.drawingId, revisionId: ref.revisionId, drawingNo: ref.drawingNo, revision: ref.revision, byRevisionId: "next", byRevision: "D", at: later(0),
      });
    say(bridge);
    assert.equal(p().state, "DONE");
    say(lake);
    assert.deepEqual([p().state, p().reopened_reason], ["PLANNED", ref.drawingNo + " Rev D was released"]);
    assert.equal(call(getCard, "kiran.j", {}, { id: card("PC-0053").id }).stateWord, "Held");
    // What is poured stays as it was.
    assert.equal(call(getCard, "kiran.j", {}, { id: card("PC-0051").id }).holds.length, 0);
  });
});

test("a withdrawn drawing opens what was inspected on it, and no newer one is needed", () => {
  inside(() => {
    approve("sunitha.k", request("RFI-0144").id);
    const p = () => point("Columns C1 to C24, level 12 shuttering and cover"),
      [ref] = JSON.parse(request("RFI-0144").drawing_refs_json);
    assert.equal(p().state, "DONE");
    emit(deps, actor("ramesh.p"), "engg.revision.withdrawn", {
      projectId: lake, drawingId: ref.drawingId, revisionId: ref.revisionId, drawingNo: ref.drawingNo, revision: ref.revision, reason: "The bars of the core are wrong", at: later(0),
    });
    assert.deepEqual([p().state, p().reopened_reason], ["PLANNED", `${ref.drawingNo} Rev ${ref.revision} was withdrawn`]);
    assert.equal(call(getCard, "kiran.j", {}, { id: card("PC-0053").id }).stateWord, "Held");
  });
});

test("a waiver: the Quality Manager with a reason, never for reinforcement or bore cleaning", () => {
  const steel = point("Slab 14 reinforcement"), inserts = point("Slab 14 embedments"),
    reason = "No inserts in this slab, the electrical drawing shows none";
  fails(() => call(waivePoint, "murali.d", { version: steel.version, reason }, { id: steel.id }), 422, "This hold point can never be waived");
  fails(() => call(waivePoint, "ramesh.p", { version: inserts.version, reason }, { id: inserts.id }), 403);
  fails(() => call(waivePoint, "murali.d", { version: inserts.version }, { id: inserts.id }), 422, "Write the reason");
  fails(() => call(waivePoint, "murali.d", { version: inserts.version + 1, reason }, { id: inserts.id }), 409);
  const waiting = point("Columns C1 to C24, level 12 shuttering and cover");
  fails(() => call(waivePoint, "murali.d", { version: waiting.version, reason }, { id: waiting.id }), 409, "Only a point that nobody asked for can be waived");
  const gate = one("SELECT * FROM qa_planned_points WHERE kind='PRE_POUR' AND location='Tower B, slab 14'");
  fails(() => call(waivePoint, "murali.d", { version: gate.version, reason }, { id: gate.id }), 422, "The pour card answers this step");
  inside(() => {
    call(waivePoint, "murali.d", { version: inserts.version, reason }, { id: inserts.id });
    assert.equal(call(getCard, "kiran.j", {}, { id: card("PC-0052").id }).holdWords, "Reinforcement");
    const [slab] = call(listHoldPoints, "murali.d", { projectId: lake, q: "slab 14" }).rows,
      step = slab.steps.find((x) => x.id === inserts.id);
    assert.deepEqual([slab.card.reference, slab.steps.length, step.stateWord, step.waived.by, step.waived.reason, step.canReopen], ["PC-0052", 7, "Waived", "Murali D", reason, true]);
  });
  const done = call(listHoldPoints, "kiran.j", { projectId: lake, state: "PLANNED", from: "2026-12-18", to: "2026-12-21" });
  assert.deepEqual(done.rows.map((r) => r.location), ["Tower B, slab 14"]);
  assert.ok(done.rows[0].steps.every((x) => !x.canWaive));
  fails(() => call(listHoldPoints, "kiran.j", { projectId: lake, from: "2026-12-21", to: "2026-12-18" }), 422);
});

test("an exempt grade needs no card, every other grade needs one before batching", () => {
  inside(() => {
    const r = pour(lake, "SL-11B");
    fails(() => schedule("ravi.t", r), 409, "Make the pour card first");
    db.prepare("UPDATE rmc_pours SET grade='PCC M10' WHERE id=?").run(r.id);
    schedule("ravi.t", r);
    // A request that was batched before the cards came goes on.
    const old = one("SELECT * FROM rmc_pours WHERE project_id=? AND production_state='IN_PROGRESS'", lake);
    const g = access(deps, actor("ravi.t"), "requisitions", lake);
    assert.equal(pourGate.gate(g, old, { started: true }).stop, null);
    assert.equal(pourGate.gate(g, old).stop, "Make the pour card first");
  });
  // With nobody who knows the cards nothing is released.
  registerPourGate(null);
  try {
    fails(() => schedule("ravi.t", pour(lake, "SL-11B")), 409, "The pour cards cannot be read now");
  } finally {
    registerPourGate(plantAnswers);
  }
});

test("a request for concrete goes on a card of its own project and grade, once", () => {
  inside(() => {
    const g = access(deps, actor("kiran.j"), "requisitions", lake, "rmc.requisition.create"),
      c = readPage(g, {}, null).choices,
      body = { projectId: lake, plantId: c.plants[0].id, siteId: c.sites[0].id, mixId: c.mixes.find((m) => m.grade === "M30").id, day: "2026-12-22", time: "06:00", quantity: "199.25", location: "Slab 14, Tower B", placement: "Pump", slump: "110" };
    assert.deepEqual(c.cards.map((x) => [x.label, x.grade]), [["PC-0052 · Slab 14 Tower B", "M30"]]);
    fails(() => saveRequest(g, { ...body, pourCardId: card("PC-0047").id }), 422, "Choose a pour card of this project");
    fails(() => saveRequest(g, { ...body, pourCardId: card("PC-0053").id }), 409, "This pour card has a concrete request already");
    fails(() => saveRequest(g, { ...body, mixId: c.mixes.find((m) => m.grade === "M40").id, pourCardId: card("PC-0052").id }), 422, "The pour card is for another grade");
    // Raised and sent while the card is held: only the batching waits.
    const { id } = saveRequest(g, { ...body, pourCardId: card("PC-0052").id, submit: true });
    assert.equal(card("PC-0052").rmc_requisition_id, id);
    approvedRequest(id);
    fails(() => schedule("ravi.t", { id, project_id: lake }), 409, "Pour card PC-0052 is not released: Reinforcement not inspected yet; Embedments not inspected yet");
    fails(() => call(putRequest, "kiran.j", { version: card("PC-0052").version, requisitionId: id }, { id: card("PC-0052").id }), 409, "This pour card has a concrete request already");
    // A refused request gives its card free for the next one.
    undone(() => {
      db.prepare("UPDATE wf_instances SET status='REJECTED' WHERE doc_id=?").run(id);
      const next = saveRequest(g, { ...body, pourCardId: card("PC-0052").id });
      assert.equal(card("PC-0052").rmc_requisition_id, next.id);
    });
    // The request changed its grade after it was put on the card.
    undone(() => {
      db.prepare("UPDATE rmc_pours SET grade='M40' WHERE id=?").run(id);
      fails(() => schedule("ravi.t", { id, project_id: lake }), 409, "The pour card is for another grade");
    });
    // A draft that is given up frees its card.
    db.prepare("UPDATE qa_pour_cards SET rmc_requisition_id=NULL WHERE reference='PC-0052'").run();
    const draft = saveRequest(g, { ...body, pourCardId: card("PC-0052").id });
    fails(() => discard({ ...g, s: access(deps, actor("harish.m"), "requisitions", lake, "rmc.requisition.create").s }, draft.id), 403);
    discard(g, draft.id);
    assert.equal(card("PC-0052").rmc_requisition_id, null);
  });
  const form = call(draftCard, "kiran.j", { projectId: lake, volumeMilli: 24000 });
  assert.equal(form.cubeSets, 3);
  // The requests without a card; the one of the columns has its card.
  assert.deepEqual(form.requests.map((r) => r.reference).sort(), ["CRQ-0001", "CRQ-0002", "PR-13", "SL-11B"]);
  assert.ok(form.places.every((p) => p.location !== "Tower B, slab 14"));
  fails(() => call(raiseCard, "kiran.j", { projectId: lake, title: "Lift core", grade: "M30", volumeMilli: 28000, plannedAt: later(60), wbsCode: lake + ".03.004", location: "Tower B · Columns, level 12", requisitionId: pour(lake, "PR-13").id }), 422, "The concrete request is for another grade");
});

test("a load outside the slump or the time goes back, its cost to the plant, and the card reads the ticket", async () => {
  // The plant's own tickets of the demo arrive until 11:50.
  advance(2 * 3600000);
  const pairs = [await photosFor(bridge), await photosFor(bridge)];
  inside(() => {
    const id = card("PC-0047").id, r = pour(bridge, "PC-P7"),
      g = access(deps, actor("gopal.k"), "receipt", bridge, "rmc.ticket.receive"),
      [a, b] = all("SELECT * FROM rmc_tickets WHERE pour_id=? AND state='ARRIVED' ORDER BY source_code", r.id),
      body = (t, more) => ({ projectId: bridge, version: one("SELECT version v FROM rmc_tickets WHERE id=?", t.id).v, accepted: "7", returned: "0", wasted: "0", cubes: "0", slump: "100", at: later(0), ...pairs[t === a ? 0 : 1], ...more });
    fails(() => event(g, a.id, body(a, { slump: "140" }), "RECEIVED"), 422, "The slump is outside 75 to 125 mm. Reject this load");
    fails(() => event(g, a.id, body(a, { slump: "70" }), "RECEIVED"), 422, "The slump is outside 75 to 125 mm. Reject this load");
    call(putSettings, "venkat.s", { key: "qa.opt.load_check", projectId: bridge, value: { slump: 25, minutes: 20 }, reason: "For this test" });
    fails(() => event(g, a.id, body(a), "RECEIVED"), 422);
    call(putSettings, "venkat.s", { key: "qa.opt.load_check", projectId: bridge, value: { slump: 25, minutes: 600 }, reason: "For this test" });
    fails(() => event(g, a.id, body(a, { slump: "140", reason: "" }), "REJECTED"), 422);
    event(g, a.id, body(a, { slump: "140", reason: "Slump 140 mm" }), "REJECTED");
    const batch = one("SELECT * FROM rmc_batches WHERE id=?", a.batch_id),
      posted = all("SELECT * FROM core_posting_queue WHERE event_name='qa.post.plant_concrete_rejection'");
    assert.deepEqual(posted.map((x) => [x.doc_id, x.amount_paise, x.wbs_code, x.project_id]), [[a.id, Math.round((batch.cost_paise * a.quantity_milli) / batch.quantity_milli), null, bridge]]);
    event(g, b.id, body(b, { accepted: "6.5", returned: "0.5", slump: "120" }), "RECEIVED");
    const now = call(getCard, "gopal.k", {}, { id });
    assert.deepEqual([now.loads.received, now.loads.rejected, now.loads.acceptedMilli], [19, 1, 18 * 5500 + 6500]);
    const seen = now.loads.rows.find((t) => t.id === a.id);
    assert.deepEqual([seen.word, seen.slumpMilli, seen.slumpOut, seen.reason, seen.costMissing], ["Sent back", 140000, true, "Slump 140 mm", false]);
    // The cubes of a load of this pour, never of another one.
    const foreign = one("SELECT id FROM rmc_tickets WHERE project_id=? AND pour_id<>? LIMIT 1", bridge, r.id);
    if (foreign) fails(() => call(castCubes, "yusuf.m", { projectId: bridge, pourCardId: id, ticketId: foreign.id, castAt: later(0) }), 422);
    call(castCubes, "yusuf.m", { projectId: bridge, pourCardId: id, ticketId: b.id, castAt: later(0) });
    assert.equal(call(getCard, "gopal.k", {}, { id }).cubeSetsTaken, 4);
    // The end of the pour: the volume is that of the tickets.
    fails(() => call(finishPour, "gopal.k", { at: later(0) }, { id }), 409, "Receive the open tickets first");
    db.prepare("UPDATE rmc_tickets SET state='CANCELLED' WHERE pour_id=? AND state='DISPATCHED'").run(r.id);
    const end = call(finishPour, "gopal.k", { at: later(0), volumeMilli: 1 }, { id });
    assert.deepEqual([end.state, end.actualMilli], ["POURED", 18 * 5500 + 6500]);
    const told = JSON.parse(one("SELECT payload p FROM wf_outbox WHERE event='qa.pourcard.poured' AND json_extract(payload,'$.docNo')='PC-0047'").p);
    assert.deepEqual([told.volumeMilli, told.ticketsReceived, told.ticketsRejected, told.cubeSets], [105500, 19, 1, 4]);
    fails(() => call(startCuring, "gopal.k", {}, { id }), 422);
    assert.ok(call(startCuring, "gopal.k", { at: later(0) }, { id }).curingFrom);
    fails(() => call(startCuring, "gopal.k", { at: later(0) }, { id }), 409, "The curing is entered already");
  });
});

test("the concrete of a place counts in the measurement once it is poured", () => {
  const g = qaScope(deps, actor("ramesh.p"), lake, "qa.pour_card.view", "ff.qa.p2005"),
    row = (unit, location) => ({ id: unit + location, wbsCode: "LVR-A.04.002", activityId: null, location, unit });
  inside(() => {
    db.prepare("UPDATE qa_planned_points SET state='DONE' WHERE location='Tower B, slab 14'").run();
    const waits = workHolds(g, [row("m³", "Tower B, slab 14"), row("MT", "Tower B, slab 14"), row("m³", "Tower B, slab 13")]);
    assert.deepEqual([...waits].map(([id, x]) => [id, x.word, x.reason]), [["m³Tower B, slab 14", "Waiting for the pour", "PC-0052"]]);
    db.prepare("UPDATE qa_pour_cards SET state='POURED' WHERE reference='PC-0052'").run();
    assert.equal(workHolds(g, [row("m³", "Tower B, slab 14")]).size, 0);
  });
});

// ---------- the whole way: drawing, elements, inspections, concrete, pour card, plant ----------
test("three columns: two cleared ones are asked for, the third follows, and the plant reads every element again", () => {
  inside(() => {
    const level = "Tower B, First Floor",
      revision = one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='C'"),
      wbs = ["LVR-A.04.001", "LVR-A.04.002", "LVR-A.04.003"],
      made = call(addElements, "swathi.k", { elements: wbs.map((wbsCode, n) => ({ code: "C0" + (n + 1), name: "Column C0" + (n + 1), wbsCode, location: level })) }, { id: revision.id }),
      sheet = call(saveQuantities, "pavan.r", {
        projectId: lake, revisionId: revision.id, basis: "BBS-112",
        lines: [1200, 1350, 1450].map((milli, n) => ({ elementId: made.ids[n], kind: "CONCRETE", material: "Ready concrete", grade: "M30", unit: "m³", milli })),
      });
    call(sendQuantities, "pavan.r", {}, { id: sheet.id });
    agree(deps, "ramesh.p", quantityType, sheet.id);
    const work = call(postDesk, "ramya.d", {
      action: "assign", projectId: lake, kind: "PLAN", title: "Columns C01 to C03", ownerId: "CLS:kiran.j", wbsCode: "LVR-A.04", location: level, drawingRefs: [{ revisionId: revision.id }], dueOn: "2026-12-19", day: "2026-12-19",
    }).id;
    const day = "2026-12-19",
      pick = () => call(putSelection, "kiran.j", { workItemId: work, day, version: one("SELECT version v FROM site_selections WHERE work_item_id=? AND day=?", work, day)?.v ?? 0, revisionId: revision.id, elements: made.ids }),
      form = () => call(getProposal, "kiran.j", { day }, { id: work }),
      keys = () => Object.fromEntries(form().concrete.rows.map((c) => [c.elementCode, c.key])),
      ask = (codes, k) => call(askMaterial, "kiran.j", { day, needBy: day, concrete: codes.map((c) => keys()[c]) }, { id: work }, k),
      states = () => form().concrete.rows.map((c) => [c.elementCode, c.restMilli, c.cleared]);
    pick();
    // No approved step at this place: nothing is cleared.
    assert.deepEqual([form().concrete.canAsk, states()], [true, [["C01", 1200, false], ["C02", 1350, false], ["C03", 1450, false]]]);
    fails(() => ask(["C01"]), 422, "C01 is not cleared by an inspection");
    const elements = ["C01", "C02", "C03"],
      [steel, shutter] = call(planPoints, "sunitha.k", {
        itpId: one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id, wbsCode: "LVR-A.04", location: level,
        steps: [2, 1].map((no) => ({ no, title: "First floor columns step " + no, elements })),
      }),
      raise = (pointId, names, more = {}) => call(raiseRequest, "kiran.j", { projectId: lake, pointId, elements: names, workItemId: work, requestedFor: later(5), photoIds: photos("kiran.j", lake, 2), ...more });
    approve("sunitha.k", raise(steel, elements).id);
    // Steel is not shuttering.
    assert.ok(states().every((x) => !x[2]));
    const formwork = raise(shutter, elements);
    approve("sunitha.k", formwork.id, { elements: ["C01", "C03"] });
    assert.deepEqual(states(), [["C01", 1200, true], ["C02", 1350, false], ["C03", 1450, true]]);
    const before = one("SELECT count(*) n FROM rmc_pours").n;
    fails(() => ask(["C01", "C02", "C03"]), 422, "C02 is not cleared by an inspection");
    assert.equal(one("SELECT count(*) n FROM rmc_pours").n, before);
    const k = key(), [first] = ask(["C01", "C03"], k).concrete, row = one("SELECT * FROM rmc_pours WHERE id=?", first.id);
    assert.deepEqual([first.quantityMilli, first.elements, row.grade, row.source_work_item_id, row.production_state], [2650, ["C01", "C03"], "M30", work, "PENDING"]);
    assert.equal(all("SELECT 1 FROM wf_instances WHERE doc_id=?", first.id).length, 0);
    fails(() => ask(["C01"]), 409);
    assert.deepEqual(states(), [["C01", 0, true], ["C02", 1350, false], ["C03", 0, true]]);
    // The person fills in the plant and the time. The quantity stays that of the elements.
    const g = access(deps, actor("kiran.j"), "requisitions", lake, "rmc.requisition.create"),
      c = readPage(g, {}, null).choices,
      body = { projectId: lake, version: row.version, plantId: c.plants[0].id, siteId: c.sites[0].id, mixId: c.mixes.find((m) => m.grade === "M30").id, day, time: "08:00", quantity: "2.65", location: "First floor columns", placement: "Pump", slump: "110" };
    fails(() => saveRequest(g, { ...body, quantity: "4" }, first.id, true), 422, "The grade and the quantity come from the elements");
    saveRequest(g, body, first.id, true);
    submit(g, first.id);
    approvedRequest(first.id);
    fails(() => schedule("ravi.t", { id: first.id, project_id: lake }), 409, "Make the pour card first");
    const pc = call(raiseCard, "kiran.j", { projectId: lake, title: "First floor columns", grade: "M30", volumeMilli: 4000, plannedAt: later(24), wbsCode: "LVR-A.04", location: level, requisitionId: first.id });
    // C02 waits: the card of the place is held.
    fails(() => schedule("ravi.t", { id: first.id, project_id: lake }), 409, `Pour card ${pc.reference} is not released: Shuttering ${formwork.reference} waiting with Deepa S, Sunitha K`);
    approve("sunitha.k", formwork.id);
    assert.deepEqual(states(), [["C01", 0, true], ["C02", 1350, true], ["C03", 0, true]]);
    const [second] = ask(["C02"]).concrete;
    assert.equal(second.quantityMilli, 1350);
    permit(pc.reference);
    // The drawing of the elements moves on between the permission and the batching.
    undone(() => {
      db.prepare("UPDATE engg_drawing_revisions SET superseded_at=? WHERE id=?").run(later(0), revision.id);
      fails(() => schedule("ravi.t", { id: first.id, project_id: lake }), 409, "C01: a newer revision of the drawing is in use");
    });
    undone(() => {
      db.prepare("UPDATE engg_drawing_revisions SET state='WITHDRAWN',withdrawn_at=?,withdrawn_reason='Wrong bars' WHERE id=?").run(later(0), revision.id);
      fails(() => schedule("ravi.t", { id: first.id, project_id: lake }), 409, "C01: its drawing was withdrawn");
    });
    schedule("ravi.t", { id: first.id, project_id: lake });
    // A draft that is given up can be asked for again.
    discard(g, second.id);
    assert.deepEqual(states()[1], ["C02", 1350, true]);
  });
});

test("the client's witness holds the card until the signature", () => {
  inside(() => {
    const itp = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", bridge).id,
      wbsCode = card("PC-0047").wbs_code, location = "Pier P9, pile cap",
      [steel] = call(planPoints, "rajesh.v", { itpId: itp, wbsCode, location, steps: [{ no: 2 }] }),
      asked = call(raiseRequest, "mahender.g", { projectId: bridge, pointId: steel, requestedFor: later(6), photoIds: photos("mahender.g", bridge, 2) });
    const pc = call(raiseCard, "gopal.k", { projectId: bridge, title: "Pile cap P9", grade: "M35", volumeMilli: 10000, plannedAt: later(20), wbsCode, location });
    approve("rajesh.v", asked.id);
    const held = call(getCard, "gopal.k", {}, { id: pc.id });
    assert.deepEqual([held.stateWord, held.holds[0].why], ["Held", "Waiting for the client's witness"]);
    fails(() => call(sendCard, "gopal.k", {}, { id: pc.id }), 409);
  });
});

test("the routes answer over HTTP with their rights", async () => {
  const kiran = await login("kiran.j"), ravi = await login("ravi.t"), naresh = await login("naresh.p"),
    q = "?projectId=" + lake;
  for (const path of ["qa/hold-points", "qa/pour-cards", "qa/pour-cards/draft", "qa/pour-cards/" + card("PC-0053").id]) {
    await naresh(path + q, "GET", undefined, 403);
    await kiran(path + q);
  }
  await kiran("qa/pour-cards/" + card("PC-0047").id, "GET", undefined, 404);
  await kiran("qa/hold-points?projectId=" + bridge, "GET", undefined, 403);
  await kiran("qa/pour-cards/" + card("PC-0053").id + "/release", "POST", {}, 403);
  await kiran("qa/hold-points/" + point("Slab 14 embedments").id + "/waive", "POST", { reason: "No inserts at all" }, 403);
  const id = card("PC-0053").id;
  assert.match((await kiran("qa/pour-cards/" + id)).holdWords, /RFI-0144/);
  await kiran("qa/pour-cards/" + id + "/submit", "POST", {}, 409);
  assert.match((await ravi("rmc/control" + q)).rows.find((x) => x.lock.reference === "PC-0053").lock.stop, /^Pour card PC-0053 is not released/);
  const slab = pour(lake, "SL-11B");
  await ravi("rmc/requisitions/" + slab.id + "/schedule", "POST", { projectId: lake, version: slab.version, plantId: slab.plant_id, slot: "07:00" }, 409);
});
