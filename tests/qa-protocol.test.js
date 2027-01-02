// ERP-112: every paper of Quality in the approval protocol, its thread, its history, and
// the list of what waits. The demo of 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { openDatabase, transaction } from "../src/server/platform/db/index.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withComments, commentRoutes } from "../src/server/modules/ui/comments.js";
import { files } from "../src/server/modules/core/files/service.js";
import { listApprovals } from "../src/server/modules/qa/approvals.js";
import { signRequest } from "../src/server/modules/qa/consultant.js";
import { askWaiver, decideWaiver, listHoldPoints, reopenPoint, waivePoint } from "../src/server/modules/qa/holdPoints.js";
import { decide } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { planPoints, sendItp, createItp } from "../src/server/modules/qa/itps.js";
import { getNcr } from "../src/server/modules/qa/ncrs.js";
import { decideNcr } from "../src/server/modules/qa/ncrWork.js";
import { putSettings } from "../src/server/modules/qa/options.js";
import { releaseCard } from "../src/server/modules/qa/pourCards.js";
import { addComment, getRequest } from "../src/server/modules/qa/requestPage.js";
import { raiseRequest, reinspect } from "../src/server/modules/qa/requests.js";
import { qaPapers, slaOf } from "../src/shared/qaApprovals.js";
const kept = mkdtempDisposableSync("/tmp/qa-protocol-");
test.after(() => kept.remove());
const deps = withComments(withQa(withCtr(withSite(withEngg({ ...base, config: { ...base.config, fileRoot: kept.path }, clock }))))),
  flow = workflow(deps),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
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
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  idOf = (table, reference) => one(`SELECT id FROM ${table} WHERE reference=?`, reference).id,
  rfi = (reference) => idOf("qa_inspection_requests", reference),
  ncr = (reference) => idOf("qa_ncrs", reference),
  paper = (who, docType, docId) => flow.protocol(actor(who), { docType, docId }),
  list = (who, q = {}) => call(listApprovals, who, { projectId: "all", ...q }),
  rowIn = (answer, reference) => answer.rows.find((r) => r.reference === reference),
  thread = Object.fromEntries(commentRoutes.map(([method, path, , fn]) => [method + path.slice("/ui/comments".length), fn])),
  write = (who, entityType, entityId, body, more = {}) => call(thread.post, who, { entityType, entityId, body, ...more }),
  read = (who, entityType, entityId) => call(thread.get, who, { entityType, entityId });
let desk, shot = 0;
const photos = (who, project, n = 1) =>
    Array.from({ length: n }, () => desk.photo(who, project, "protocol-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  // The WBS code that the other points of this plan stand at.
  wbsOf = (plan) => one("SELECT wbs_code w FROM qa_planned_points WHERE itp_id=? LIMIT 1", plan).w,
  option = (project, k, value) =>
    call(putSettings, project === lake ? "ramesh.p" : "venkat.s", { key: k, projectId: project, value, reason: "For this test" }),
  ask = (project, itp, no, location, more = {}) => {
    const plan = one("SELECT id FROM qa_itps WHERE project_id=? AND reference=?", project, itp).id,
      qce = project === lake ? "sunitha.k" : "rajesh.v", se = project === lake ? "kiran.j" : "gopal.k",
      [pointId] = call(planPoints, qce, { itpId: plan, wbsCode: wbsOf(plan), location, steps: [{ no, elements: more.elements }] });
    return call(raiseRequest, se, { projectId: project, pointId, requestedFor: later(6), photoIds: photos(se, project, 2) });
  },
  look = (who, id, { bad = null, elements } = {}) => {
    const project = one("SELECT project_id p FROM qa_inspection_requests WHERE id=?", id).p,
      x = call(startInspection, who, {}, { id });
    call(saveAnswers, who, {
      version: x.version,
      answers: x.lines.map((l, i) => ({
        key: l.key,
        answer: bad && i === 0 ? "NOT_OK" : "OK",
        ...(bad && i === 0 && { note: bad }),
        ...(l.kind === "VALUE" && { valueMilli: l.most }),
        ...((l.photo || (bad && i === 0)) && { photoIds: photos(who, project, 1) }),
      })),
    }, { id: x.id });
    return call(decide, who, {
      version: one("SELECT version v FROM qa_inspection_requests WHERE id=?", id).v,
      place: place[project],
      photoIds: photos(who, project, 3),
      ...(elements && { elements }),
      ...(bad ? { result: "REJECTED", reasonCode: "OTHER", remark: bad, next: "NCR", severity: "MAJOR" } : { result: "APPROVED" }),
    }, { id });
  };
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  desk = qaDesk(db, { ...deps.config });
});

test("each chain stands as data, the same in the code and in the migrations", () => {
  const roles = (chain) => JSON.parse(one("SELECT steps FROM wf_definitions WHERE chain=? AND active=1 AND company_id IS NULL", chain).steps).map((s) => s.role);
  for (const type of Object.keys(qaPapers)) {
    assert.ok(chains[type], type);
    assert.deepEqual(roles(type), chains[type].map((s) => s.role), type);
    assert.equal(deps.workflowResolvers[type].lateHours, qaPapers[type].lateHours);
  }
  assert.deepEqual(
    Object.fromEntries(["QA_ITP", "QA_INSPECTION_REQUEST", "QA_POUR_CARD", "QA_NCR_CLOSURE", "QA_NCR_CONCESSION", "QA_CUBE_TEST", "QA_CHECKLIST_CHANGE", "QA_POINT_WAIVER"].map((t) => [t, roles(t)])),
    {
      QA_ITP: ["QCMGR"],
      QA_INSPECTION_REQUEST: ["QCE"],
      QA_POUR_CARD: ["QCE", "PM"],
      QA_NCR_CLOSURE: ["QCMGR", "PM"],
      QA_NCR_CONCESSION: ["PM"],
      QA_CUBE_TEST: ["QCE", "QCMGR"],
      QA_CHECKLIST_CHANGE: ["QCMGR", "PD"],
      QA_POINT_WAIVER: ["QCMGR"],
    },
  );
});

test("what waits on 18 Dec 2026, with its person, its time and the word of it", () => {
  const mine = list("murali.d", { waitingWith: "me" }),
    say = (r) => [r.reference, r.step, r.names, r.sla, r.project];
  assert.deepEqual(
    ["NCR-0019", "NCR-0022", "NCR-0020"].map((x) => say(rowIn(mine, x))),
    [
      ["NCR-0019", "Quality Manager", ["Murali D"], "LATE", lake],
      ["NCR-0022", "Quality Manager", ["Murali D"], "ON_TIME", bridge],
      ["NCR-0020", "Severity and decision", ["Murali D"], "TEST", bridge],
    ],
  );
  // 72 hours for a closure, since 13 Dec.
  assert.deepEqual([rowIn(mine, "NCR-0019").since.slice(0, 10), rowIn(mine, "NCR-0019").due.slice(0, 10)], ["2026-12-13", "2026-12-16"]);
  assert.deepEqual(rowIn(mine, "NCR-0020").note, ["TRQ-0031", "Core test, pier P6 shaft", "2026-12-22"]);
  const sunitha = rowIn(list("sunitha.k", { waitingWith: "me", projectId: lake }), "RFI-0144");
  assert.deepEqual([...say(sunitha), sunitha.due], ["RFI-0144", "Quality Engineer", ["Sunitha K"], "ON_TIME", lake, "2026-12-18T06:30:00.000Z"]);
  assert.match(sunitha.blocked, /^The next step of the work waits until Sunitha K approves$/);
  // The list of everybody holds the same papers, and only of the projects of the reader.
  const open = list("ramesh.p");
  assert.deepEqual([...new Set(open.rows.map((r) => r.project))], [lake]);
  assert.ok(rowIn(open, "RFI-0144") && rowIn(open, "NCR-0019") && !rowIn(open, "NCR-0020"));
  assert.equal(open.counts.open, open.total);
  // What is late stands first.
  assert.equal(open.rows[0].sla, "LATE");
  const done = list("ramesh.p", { status: "done" });
  assert.ok(rowIn(done, "RFI-0139").decidedAt && !rowIn(done, "RFI-0139").sla);
  fails(() => list("murali.d", { status: "soon" }), 422);
  fails(() => list("murali.d", { offset: -1 }), 422);
});

test("due soon is the last quarter, and for an RFI the time after the one asked for", () => {
  const at = (h) => new Date(Date.UTC(2026, 11, 18, h)).toISOString(),
    x = { since: at(0), due: at(8) };
  assert.deepEqual([at(5), at(6), at(8), at(9)].map((now) => slaOf(x, now)), ["ON_TIME", "SOON", "SOON", "LATE"]);
  assert.deepEqual([at(3), at(4)].map((now) => slaOf({ ...x, soon: at(4) }, now)), ["ON_TIME", "SOON"]);
  assert.equal(slaOf({ since: at(0), due: null }, at(1)), null);
});

test("without the right the server answers 403, and another project stays closed", async () => {
  const store = await login("naresh.p"),
    sunitha = await login("sunitha.k");
  await store("qa/approvals", "GET", undefined, 403);
  await store("qa/approvals?projectId=LVR-A", "GET", undefined, 403);
  await sunitha("qa/approvals?projectId=NH44-B", "GET", undefined, 403);
  const answer = await sunitha("qa/approvals?projectId=LVR-A&waitingWith=me");
  assert.ok((answer.data ?? answer).rows.some((r) => r.reference === "RFI-0144"));
  const shown = await sunitha("workflow/protocol?" + new URLSearchParams({ docType: "QA_INSPECTION_REQUEST", docId: rfi("RFI-0144") }));
  assert.equal((shown.data ?? shown).docNo, "RFI-0144");
  // A record of the other project answers nothing of itself.
  await sunitha("workflow/protocol?" + new URLSearchParams({ docType: "QA_NCR_CLOSURE", docId: ncr("NCR-0022") }), "GET", undefined, 403);
  await sunitha("ui/comments?" + new URLSearchParams({ entityType: "qa_ncrs", entityId: ncr("NCR-0022") }), "GET", undefined, 404);
});

test("RFI-0213: raised, approved at the pile cap, signed in the portal, hold lifted", () => {
  const p = paper("rajesh.v", "QA_INSPECTION_REQUEST", rfi("RFI-0213"));
  assert.deepEqual([p.generatedBy.name, p.generatedBy.at], ["Gopal K", "2026-12-16T02:30:00.000Z"]);
  const [qce] = p.steps,
    [client, hold] = p.after;
  assert.deepEqual([qce.by, qce.at, qce.marks.map((m) => m.key)], ["Rajesh V", "2026-12-16T09:20:00.000Z", ["At the site, {n} m away", "Online"]]);
  assert.deepEqual([client.by, client.at, client.word, client.marks[0].key], ["Sanjay M", "2026-12-16T10:00:00.000Z", "Signed", "In the client's portal"]);
  assert.match(client.title, /^Resident Engineer/);
  assert.deepEqual([hold.code, hold.word, hold.at], ["HOLD", "Lifted", "2026-12-16T10:00:00.000Z"]);
  // The end of the attempt is the signature, with its person.
  assert.deepEqual([p.signOff.attempt, p.signOff.outcome, p.signOff.finalizedBy, p.signOff.finalizedAt], [1, "Approved", "Sanjay M", "2026-12-16T10:00:00.000Z"]);
  assert.ok(p.linked.some((x) => x.reference === "PC-0047"));
  assert.ok(p.carried.drawings.some((d) => d.drawingNo === "NH44-STR-PC-07"));
  // The maker, the designation and the history of both steps.
  assert.deepEqual(p.history.map((h) => [h.by, h.designation, h.action]), [
    ["Gopal K", "Site Engineer", "submit"],
    ["Rajesh V", p.history[1].designation, "approve"],
  ]);
});

test("the client signs only where the option asks for it", () =>
  inside(() => {
    const first = ask(bridge, "ITP-PILE-01", 2, "Pier P31", {});
    const before = paper("rajesh.v", "QA_INSPECTION_REQUEST", first.id).after.map((x) => x.code);
    option(bridge, "qa.opt.consultant_witness", false);
    const second = ask(bridge, "ITP-PILE-01", 2, "Pier P32", {});
    assert.deepEqual(paper("rajesh.v", "QA_INSPECTION_REQUEST", second.id).after.map((x) => x.code), ["HOLD"]);
    if (!before.includes("CLIENT")) return;
    // While the client has not signed, the attempt has no end and the list says for whom it waits.
    look("rajesh.v", first.id);
    const p = paper("rajesh.v", "QA_INSPECTION_REQUEST", first.id),
      client = p.after.find((x) => x.code === "CLIENT");
    assert.deepEqual([client.state, client.names, p.signOff.finalizedAt, p.statusWord], ["WAITING", ["Sanjay M"], null, "Waiting for the client's witness"]);
    const row = rowIn(list("rajesh.v", { projectId: bridge }), p.docNo);
    assert.deepEqual([row.step, row.names], ["Signature of the client", ["Sanjay M"]]);
    call(signRequest, "sanjay.m", { version: one("SELECT version v FROM qa_inspection_requests WHERE id=?", first.id).v, result: "SIGNED", designation: "Resident Engineer", organisation: "Kurnool Highway Consultants", place: place[bridge] }, { id: first.id });
    assert.equal(paper("rajesh.v", "QA_INSPECTION_REQUEST", first.id).signOff.finalizedBy, "Sanjay M");
  }));

test("the Project Manager closes a Major NCR only while the option asks for it", () => {
  const steps = (who, id) => paper(who, "QA_NCR_CLOSURE", id).steps.map((x) => x.state);
  assert.deepEqual(steps("murali.d", ncr("NCR-0019")), ["WAITING", "PENDING"]);
  // NCR-0020 waits for its decision; the steps of its closure stand already.
  const open = paper("murali.d", "QA_NCR_CLOSURE", ncr("NCR-0020"));
  assert.deepEqual([open.before[0].state, open.before[0].names, open.statusWord, open.steps.map((x) => x.state)], ["WAITING", ["Murali D"], "Open", ["PENDING", "PENDING"]]);
  inside(() => {
    option(bridge, "qa.opt.ncr_pm_closure", false);
    assert.deepEqual(steps("murali.d", ncr("NCR-0020")), ["PENDING", "SKIPPED"]);
  });
  const decided = paper("murali.d", "QA_NCR_CLOSURE", ncr("NCR-0019")).before[0];
  assert.deepEqual([decided.state, decided.by], ["APPROVED", "Murali D"]);
});

test("sent back with a remark of ten letters, and again in cycle 2; the maker never approves", () =>
  inside(() => {
    const id = ncr("NCR-0019"),
      end = (who, action, comment) => call(decideNcr, who, { action, comment, version: one("SELECT version v FROM qa_ncrs WHERE id=?", id).v }, { id });
    fails(() => end("murali.d", "return", "Again"), 422);
    fails(() => end("sunitha.k", "approve"), 403);
    end("murali.d", "return", "Show the whole face of the beam");
    const back = paper("sunitha.k", "QA_NCR_CLOSURE", id);
    assert.deepEqual([back.status, back.canResubmit, back.leastRemark], ["RETURNED", true, 10]);
    assert.match(back.blocked, /until Sunitha K sends it again$/);
    assert.equal(rowIn(list("murali.d", { projectId: lake }), "NCR-0019").remark, "Show the whole face of the beam");
    flow.transition(actor("sunitha.k"), back.instanceId, "resubmit", {}, key());
    const again = paper("murali.d", "QA_NCR_CLOSURE", id);
    assert.deepEqual([again.cycle, again.status, again.canAct.includes("approve")], [2, "SUBMITTED", true]);
    assert.deepEqual(again.history.filter((h) => h.cycle === 1).map((h) => h.action), ["submit", "return"]);
  }));

test("a person who is away is stood in for, and the list names the stand-in", () =>
  inside(() => {
    const day = (h) => new Date(clock() + h * 3600000).toISOString();
    db.prepare(
      "INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_at,created_by,updated_at,updated_by) SELECT 'qa-away','CLS','QCMGR',a.id,b.id,?,?,?,a.id,?,a.id FROM iam_users a,iam_users b WHERE a.login='murali.d' AND b.login='deepa.s'",
    ).run(day(-1), day(24), day(-1), day(-1));
    const p = paper("deepa.s", "QA_NCR_CLOSURE", ncr("NCR-0019"));
    assert.ok(p.waitingWith.names.includes("Deepa S"));
    assert.deepEqual({ ...p.waitingWith.cover }, { holder: "Murali D", cover: "Deepa S" });
    assert.ok(rowIn(list("deepa.s", { waitingWith: "me" }), "NCR-0019"));
  }));

test("a decision from the queue of a phone is refused at every door, and nothing moves", () => {
  const id = ncr("NCR-0019"),
    offline = { madeAt: later(0) },
    { taskId } = paper("murali.d", "QA_NCR_CLOSURE", id),
    before = one("SELECT status,version FROM qa_ncrs WHERE id=?", id);
  fails(() => flow.transition(actor("murali.d"), taskId, "act", { action: "approve", offline }, key()), 409, "Decisions are made online, as per the protocol");
  fails(() => call(decideNcr, "murali.d", { action: "approve", offline }, { id }), 409);
  fails(() => call(releaseCard, "ramesh.p", { offline }, { id: idOf("qa_pour_cards", "PC-0053") }), 409);
  const change = one("SELECT w.doc_id id FROM wf_instances w WHERE w.doc_no='CLC-0005'").id,
    task = paper("murali.d", "QA_CHECKLIST_CHANGE", change).taskId;
  fails(() => flow.transition(actor("murali.d"), task, "act", { action: "approve", offline }, key()), 409);
  assert.deepEqual(one("SELECT status,version FROM qa_ncrs WHERE id=?", id), before);
});

test("an entry made without signal is marked in the history", () =>
  inside(() => {
    const plan = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id,
      [pointId] = call(planPoints, "sunitha.k", { itpId: plan, wbsCode: wbsOf(plan), location: "Tower C, slab 2", steps: [{ no: 1 }] }),
      made = later(-1),
      x = call(raiseRequest, "kiran.j", { projectId: lake, pointId, requestedFor: later(6), photoIds: photos("kiran.j", lake, 2), offline: { madeAt: made } }),
      [sent] = paper("sunitha.k", "QA_INSPECTION_REQUEST", x.id).history;
    assert.deepEqual([sent.action, sent.offline, sent.madeAt], ["submit", true, made]);
    assert.equal(rowIn(list("sunitha.k", { projectId: lake }), x.reference).offline, true);
  }));

test("elements of one attempt: a sibling that waits keeps the end open, the next attempt keeps the first", () =>
  inside(() => {
    const x = ask(lake, "ITP-RCC-01", 1, "Tower D, columns", { elements: ["C01", "C02", "C03"] }),
      outcome = () => paper("sunitha.k", "QA_INSPECTION_REQUEST", x.id).signOff;
    look("sunitha.k", x.id, { elements: ["C01", "C03"] });
    assert.deepEqual([outcome().cleared, outcome().of, outcome().finalizedAt], [2, 3, null]);
    assert.deepEqual(outcome().elements.map((e) => [e.element, e.state, e.by]), [["C01", "CLEARED", "Sunitha K"], ["C02", "OPEN", null], ["C03", "CLEARED", "Sunitha K"]]);
    look("sunitha.k", x.id, { elements: ["C02"], bad: "The box of C02 is out of plumb" });
    const first = paper("sunitha.k", "QA_INSPECTION_REQUEST", x.id);
    assert.deepEqual([first.signOff.outcome, first.signOff.cleared, !!first.signOff.finalizedAt], ["Rejected", 2, true]);
    // The NCR of the rejection stands beside it, for who may open NCRs only.
    const raised = first.linked.find((l) => l.docType === "QA_NCR_CLOSURE");
    assert.match(raised.reference, /^NCR-/);
    assert.ok(!paper("raju.b", "QA_INSPECTION_REQUEST", x.id).linked.some((l) => l.docType === "QA_NCR_CLOSURE") || call(getNcr, "raju.b", {}, { id: raised.id }));
    const again = call(reinspect, "kiran.j", { requestedFor: later(8), photoIds: photos("kiran.j", lake, 2), elements: ["C02"] }, { id: x.id });
    look("sunitha.k", again.id);
    const second = paper("sunitha.k", "QA_INSPECTION_REQUEST", again.id).signOff;
    assert.deepEqual([second.attempt, second.before.reference, second.elements.map((e) => e.element), second.outcome], [2, x.reference, ["C02"], "Approved"]);
    // The first outcome keeps its date and its word.
    assert.deepEqual([outcome().finalizedAt, outcome().outcome, outcome().after.reference], [first.signOff.finalizedAt, "Rejected", again.reference]);
  }));

test("a pour card shows the inspections before it, its two steps and the release of the plant", () => {
  const p = paper("ramesh.p", "QA_POUR_CARD", idOf("qa_pour_cards", "PC-0051"));
  assert.deepEqual([p.before[0].word, p.steps.map((x) => x.role), p.steps.every((x) => x.marks[0].key === "Online")], ["All approved", ["QCE", "PM"], true]);
  const waits = paper("ramesh.p", "QA_POUR_CARD", idOf("qa_pour_cards", "PC-0052"));
  assert.equal(waits.before[0].state, "WAITING");
});

test("a Quality Engineer asks for a waiver, the Quality Manager decides", () =>
  inside(() => {
    const plan = one("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'", lake).id,
      plans = JSON.parse(one("SELECT steps_json s FROM qa_itps WHERE id=?", plan).s),
      at = (kind) => plans.find((s) => s.kind === kind).no,
      [pointId, steel] = call(planPoints, "sunitha.k", { itpId: plan, wbsCode: wbsOf(plan), location: "Tower E, slab 1", steps: [{ no: at("SHUTTERING") }, { no: at("REINFORCEMENT") }] }),
      version = (id) => one("SELECT version v FROM qa_planned_points WHERE id=?", id).v,
      askFor = (id, more = {}) => call(askWaiver, "sunitha.k", { pointId: id, version: version(id), reason: "The client poured this slab himself", ...more }),
      point = () => one("SELECT state,waived_by,waived_reason FROM qa_planned_points WHERE id=?", pointId);
    fails(() => askFor(steel), 422, "This hold point can never be waived");
    fails(() => askFor(pointId, { reason: "No need" }), 422);
    fails(() => askFor(pointId, { offline: {} }), 409);
    fails(() => call(askWaiver, "kiran.j", { pointId, version: version(pointId), reason: "The client poured this slab himself" }), 403);
    const asked = askFor(pointId).waiver;
    assert.match(asked.reference, /^PWV-\d+$/);
    assert.deepEqual([point().state, asked.waitingWith], ["PLANNED", ["Murali D"]]);
    fails(() => askFor(pointId), 409);
    fails(() => call(waivePoint, "murali.d", { version: version(pointId), reason: "The client poured it" }, { id: pointId }), 409);
    fails(() => call(decideWaiver, "sunitha.k", { action: "approve" }, { id: asked.id }), 403);
    assert.ok(rowIn(list("murali.d", { waitingWith: "me" }), asked.reference));
    call(decideWaiver, "murali.d", { action: "return", comment: "Write who of the client was there" }, { id: asked.id });
    assert.equal(point().state, "PLANNED");
    flow.transition(actor("sunitha.k"), paper("sunitha.k", "QA_POINT_WAIVER", asked.id).instanceId, "resubmit", {}, key());
    const seen = call(listHoldPoints, "murali.d", { projectId: lake, q: "Tower E" }).rows[0].steps.find((s) => s.id === pointId);
    assert.deepEqual([seen.waiver.canDecide, seen.canWaive, seen.canAskWaiver], [true, false, false]);
    call(decideWaiver, "murali.d", { action: "approve" }, { id: asked.id });
    assert.deepEqual([point().state, point().waived_by, point().waived_reason], ["WAIVED", "CLS:murali.d", "The client poured this slab himself"]);
    // Opened again, the point may be asked for once more with a number of its own.
    call(reopenPoint, "murali.d", { version: version(pointId), reason: "The pour did not take place" }, { id: pointId });
    assert.notEqual(askFor(pointId).waiver.reference, asked.reference);
  }));

test("an inspection and test plan is read and decided in the approvals", () =>
  inside(() => {
    const id = call(createItp, "sunitha.k", { projectId: lake, reference: "ITP-TEST-09", title: "Plinth beams", steps: [{ title: "Shuttering of the beam", kind: "SHUTTERING", type: "HOLD" }] });
    call(sendItp, "sunitha.k", { version: one("SELECT version v FROM qa_itps WHERE id=?", id).v }, { id });
    const row = rowIn(list("murali.d", { waitingWith: "me" }), "ITP-TEST-09"),
      p = paper("murali.d", "QA_ITP", id);
    assert.match(row.link, /^\/qa\/approvals\?id=.*q=QA_ITP/);
    assert.equal(p.plan.length, 1);
    assert.match(p.blocked, /^No planned points and not usable until Murali D approves$/);
  }));

test("every record of the demo opens its approval, sent or not", () => {
  const seen = {};
  for (const [docType, { entity }] of Object.entries(qaPapers)) {
    const rows = db.prepare(`SELECT id,project_id FROM ${entity} WHERE deleted_at IS NULL ORDER BY created_at LIMIT 12`).all();
    for (const r of rows) {
      const p = paper("murali.d", docType, r.id);
      assert.ok(p.steps.length && p.card, docType);
      seen[entity] = (seen[entity] ?? 0) + 1;
    }
  }
  assert.ok(seen.qa_external_samples >= 4 && seen.qa_contract_rules >= 2, JSON.stringify(seen));
});

test("the thread of a record: people, files and links, and no word of it decides", () =>
  inside(() => {
    const id = rfi("RFI-0144"),
      state = () => JSON.stringify(one("SELECT state,version,result FROM qa_inspection_requests WHERE id=?", id)),
      before = state(),
      steps = one("SELECT count(*) n FROM wf_history").n,
      said = write("kiran.j", "qa_inspection_requests", id, "Approved from my side, see NCR-0019 and PC-0053 @Sunitha K", { mentions: ["CLS:sunitha.k"], fileIds: photos("kiran.j", lake) });
    assert.equal(said.rows.length, 1);
    assert.match(said.links["NCR-0019"], /^\/qa\/ncrs\?id=/);
    assert.equal(said.rows[0].files.length, 1);
    assert.deepEqual([state(), one("SELECT count(*) n FROM wf_history").n], [before, steps]);
    assert.ok(read("sunitha.k", "qa_inspection_requests", id).called);
    assert.equal(paper("sunitha.k", "QA_INSPECTION_REQUEST", id).said, 1);
    assert.equal(rowIn(list("sunitha.k", { waitingWith: "me" }), "RFI-0144").said, 1);
    // The older door writes into the same thread, with its mark of an entry without signal.
    call(addComment, "raju.b", { words: "The staircase side is ready first", offline: { madeAt: later(-2) } }, { id });
    const all = read("sunitha.k", "qa_inspection_requests", id).rows;
    assert.deepEqual(all.map((x) => [x.by, !!x.madeAt]).toSorted(), [["Kiran J", false], ["Raju B", true]]);
    assert.equal(call(getRequest, "sunitha.k", {}, { id }).comments.length, 2);
    // A record of the other project is no link, and its thread does not open.
    assert.equal(write("kiran.j", "qa_inspection_requests", id, "Like NCR-0022").links["NCR-0022"], undefined);
    fails(() => read("sunitha.k", "qa_ncrs", ncr("NCR-0022")), 404);
    fails(() => read("naresh.p", "qa_inspection_requests", id), 404);
    fails(() => write("kiran.j", "qa_inspection_requests", id, "@Gopal K", { mentions: ["CLS:gopal.k"] }), 422);
  }));

test("the Quality group: the people of the project, and a link for each record it names", () =>
  inside(() => {
    const said = write("raju.b", "qa_group", lake, "RFI-0144 is ready at level 12, PC-0053 after it");
    assert.deepEqual(Object.keys(said.links).toSorted(), ["PC-0053", "RFI-0144"]);
    const people = call(thread["get/people"], "raju.b", { entityType: "qa_group", entityId: lake }).map((p) => p.name);
    for (const name of ["Kiran J", "Sunitha K", "Murali D", "Ramya D", "Ramesh P"]) assert.ok(people.includes(name), name);
    fails(() => read("gopal.k", "qa_group", lake), 403);
    fails(() => read("naresh.p", "qa_group", lake), 403);
  }));

test("the whole history of an NCR: its saves, its steps and its actions, before and after", () => {
  const rows = files(deps).history(actor("murali.d"), { entityType: "qa_ncrs", entityId: ncr("NCR-0019") }),
    all = rows.data;
  assert.ok(all.length > 3);
  assert.ok(all.some((r) => r.entityType === "wf_instances"));
  assert.ok(all.some((r) => r.before && r.after && r.before.status !== r.after.status));
});

test("the migration goes back and comes again, and the older messages come along", () => {
  const path = kept.path + "/copy.db";
  db.prepare("VACUUM INTO ?").run(path);
  const copy = openDatabase(path),
    sql = (way) => readFileSync(`migrations/20270105111200_qa_approvals.${way}.sql`, "utf8"),
    at = "2026-12-18T05:00:00.000Z";
  copy.exec(
    `INSERT INTO qa_ncr_comments(id,company_id,project_id,created_at,created_by,updated_at,updated_by,ncr_id,words) VALUES ('old-word','CLS','${lake}','${at}','CLS:kiran.j','${at}','CLS:kiran.j','${ncr("NCR-0019")}','Photos are in the file')`,
  );
  copy.exec("PRAGMA foreign_keys=OFF");
  copy.exec("DELETE FROM ui_record_comments WHERE entity_type='qa_ncrs'");
  copy.exec(sql("down"));
  assert.equal(copy.prepare("SELECT permission p FROM ui_navigation_entries WHERE id='/qa/approvals'").get().p, "qa.portal.view");
  copy.exec(sql("up"));
  const moved = copy.prepare("SELECT body,entity_id,entered_offline FROM ui_record_comments WHERE id='old-word'").get();
  assert.deepEqual({ ...moved }, { body: "Photos are in the file", entity_id: ncr("NCR-0019"), entered_offline: 0 });
  assert.equal(copy.prepare("SELECT permission p FROM ui_navigation_entries WHERE id='/qa/approvals'").get().p, "qa.home.view");
  assert.equal(copy.prepare("SELECT count(*) n FROM qa_ncr_comments WHERE id='old-word'").get().n, 1);
  copy.close();
});
