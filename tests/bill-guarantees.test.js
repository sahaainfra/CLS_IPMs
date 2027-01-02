// ERP-140: bank guarantees, retention and security deposit with the client, and the letters
// about them. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getAdvancesSummary } from "../src/server/modules/bill/advances.js";
import { takenSoFar } from "../src/server/modules/bill/deductions.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { ask as askGate } from "../src/server/modules/bill/gates.js";
import { guaranteeNeeds } from "../src/server/modules/bill/guaranteeNeeds.js";
import { completeGuarantee, listGuarantees, recordCharge, recordGuarantee, requestGuarantee } from "../src/server/modules/bill/guarantees.js";
import { openReleases, releasePlan } from "../src/server/modules/bill/guaranteeWords.js";
import { getMoneyWithClient, listReleases, requestRelease, reviewProject } from "../src/server/modules/bill/moneyWithClient.js";
import { contractRules, putSettings } from "../src/server/modules/bill/options.js";
import { editRequest, recordAnswer, recordReleaseReceipt, recordSent, submitRequest, withdrawRequest } from "../src/server/modules/bill/securityRequests.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { money as projectMoney } from "../src/server/modules/proj/money.js";
import { projectData, saveSetup } from "../src/server/modules/proj/setup.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { releaseRule } from "../src/shared/billGuarantees.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  rupees = (n) => n * 100;
const deps = withBill({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: { id }, query: body }),
  scope = (project, who = "harish.n") => billScope(deps, actor(who), project, "bill.home.view", "ff.bill.p2220"),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  paper = (project, who = "harish.n") =>
    files(deps).generatedPdf(actor(who), { projectId: project, name: "paper.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  view = (project, who = "harish.n") => listGuarantees(deps, ask(who, { projectId: project })).projects[0],
  row = (project, number) => view(project).rows.find((x) => x.number === number),
  money = (project) => getMoneyWithClient(deps, ask("harish.n", { projectId: project })).projects[0],
  queued = (event) => all("SELECT doc_no,amount_paise,project_id FROM core_posting_queue WHERE event_name=? ORDER BY rowid", event),
  option = (project, name, value) => putSettings(deps, ask(project === lake ? "ramesh.p" : "venkat.s", { key: "bill.opt." + name, projectId: project, value, reason: "Agreed with the client" }));
const inside = (fn) => {
  db.exec("SAVEPOINT here");
  try {
    return fn();
  } finally {
    db.exec("ROLLBACK TO here;RELEASE here");
  }
};
// Every milestone of the contract is achieved on this day.
const complete = (project, on) => db.prepare("UPDATE proj_milestones SET actual=? WHERE project_id=? AND contractual=1 AND actual IS NULL").run(on, project);
// The server clock on another day, for this block only.
const onDay = (day, fn) => {
  const before = clock();
  advance(Date.parse(day + "T05:10:00Z") - before);
  try {
    return fn();
  } finally {
    advance(before - clock());
  }
};
const pg = "Performance guarantee",
  ma = "Mobilisation advance guarantee";
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));

test("each guarantee has its word: the dates of the completion and the defects period, and the advance", () => {
  const road = row(bridge, pg);
  assert.deepEqual([road.word, road.validTo, road.before, road.bank, road.amountPaise], ["EXTENSION_NEEDED", "2027-09-30", { what: "COMPLETION", on: "2027-12-31" }, "SBI", rupees(25800000)]);
  assert.equal(road.term, "3 % of contract value");
  assert.equal(road.until, "2031-12-31");
  const lakePg = row(lake, pg);
  // The defects period ends on 30 Sep 2028; the bond of the waterproofing is another one.
  assert.deepEqual([lakePg.word, lakePg.validTo, view(lake).dates.defectsEndOn], ["VALID", "2028-11-30", "2028-09-30"]);
  const advanceBg = row(lake, ma);
  assert.deepEqual([advanceBg.word, advanceBg.amountPaise, advanceBg.reduceToPaise, advanceBg.reductionOn], ["CAN_REDUCE", rupees(81400000), rupees(24750000), false]);
  // 110 % of 2,25,00,000.00, to the paisa.
  assert.deepEqual(view(lake).advance, { outstandingPaise: rupees(22500000), coverBp: 11000, neededPaise: rupees(24750000) });
  // Two guarantees of one advance: the one that ends first goes down first, and both
  // together cover 110 % of what is left.
  const two = view(bridge).rows.filter((x) => x.kind === "ADVANCE"),
    left = (x) => x.reduceToPaise ?? x.amountPaise;
  assert.deepEqual(two.map((x) => [x.number, x.word, left(x)]), [[ma + " 1", "CAN_REDUCE", rupees(15180000)], [ma + " 2", "VALID", rupees(47300000)]]);
  assert.equal(left(two[0]) + left(two[1]), view(bridge).advance.neededPaise);
  assert.equal(view(bridge).toActCount, 1);
  assert.equal(view(lake).toActCount, 0);
  // The dashboard reads the same register.
  assert.deepEqual(billingFigures(scope(bridge)).guarantees.map((x) => [x.number, x.word]), [[pg, "EXTENSION_NEEDED"]]);
  assert.deepEqual(billingFigures(scope(lake)).guarantees, []);
});

test("the words at the edge of each rule", () =>
  inside(() => {
    const set = (values) => db.prepare(`UPDATE proj_guarantees SET ${Object.keys(values).map((k) => k + "=?")} WHERE project_id=? AND number=?`).run(...Object.values(values), lake, pg),
      word = () => row(lake, pg).word;
    for (const [validTo, expected] of [
      ["2028-09-30", "VALID"],
      ["2028-09-29", "EXTENSION_NEEDED"],
      ["2026-12-18", "EXTENSION_NEEDED"],
      ["2026-12-17", "ENDED"],
      [null, "NO_DATE"],
    ]) {
      set({ valid_to: validTo });
      assert.equal(word(), expected, String(validTo));
    }
    assert.deepEqual(row(lake, pg).before, null);
    set({ valid_to: "2028-01-31" });
    assert.deepEqual(row(lake, pg).before, { what: "DEFECTS", on: "2028-09-30" });
    // An extension of time moves both days.
    db.prepare("UPDATE proj_contracts SET revised_completion='2027-12-31' WHERE project_id=?").run(lake);
    assert.equal(view(lake).dates.completionOn, "2027-12-31");
    // An advance guarantee ends soon 60 days before, not 61.
    const ends = (day) => (db.prepare("UPDATE proj_guarantees SET valid_to=? WHERE project_id=? AND number=?").run(day, lake, ma), row(lake, ma).word);
    assert.equal(ends("2027-02-16"), "EXPIRING");
    assert.equal(ends("2027-02-17"), "CAN_REDUCE");
    assert.equal(ends("2026-12-17"), "ENDED");
    // The advance is recovered in full: the guarantee can come back, also when it has ended.
    db.prepare("UPDATE bill_advances SET recovered_paise=amount_paise WHERE project_id=?").run(lake);
    assert.equal(row(lake, ma).word, "CAN_RETURN");
  }));

test("an instalment that did not come yet is covered too, and a contract without a share gives no hint", () =>
  inside(() => {
    db.prepare("UPDATE bill_advances SET amount_paise=amount_paise/2,recovered_paise=recovered_paise/2 WHERE project_id=?").run(lake);
    // 3,70,00,000 came, 2,57,50,000 is recovered; 3,70,00,000 is still to come.
    assert.equal(view(lake).advance.neededPaise, rupees(53075000));
    db.prepare("UPDATE proj_contracts SET terms=json_set(terms,'$.\"Mobilisation advance\".Guarantee','Bank guarantee') WHERE project_id=?").run(lake);
    assert.deepEqual([row(lake, ma).word, row(lake, ma).reduceToPaise, view(lake).advance.neededPaise], ["VALID", null, null]);
  }));

test("the alerts come 60, 30 and 7 days before the end, each once", () => {
  const needs = (project, who = "harish.n") =>
      guaranteeNeeds({ deps, actor: actor(who), s: store(deps, actor(who)), projectId: project, day: new Date(clock() + 19800000).toISOString().slice(0, 10) }, (right) =>
        ({ "harish.n": ["bill.guarantee.manage"], "ramesh.p": ["bill.client_bill.submit"] })[who].includes(right),
      ),
    titles = (project) => needs(project).map((n) => [n.title, n.due]);
  assert.deepEqual(titles(lake), []);
  assert.deepEqual(titles(bridge), [[pg + " · Guarantee to extend", null]]);
  const seen = [];
  for (const [day, mark] of [
    ["2027-01-29", null],
    ["2027-01-30", 60],
    ["2027-02-28", 60],
    ["2027-03-01", 30],
    ["2027-03-23", 30],
    ["2027-03-24", 7],
    ["2027-03-31", 7],
    ["2027-04-01", 0],
  ])
    onDay(day, () => {
      const list = needs(lake);
      assert.equal(list.length, mark === null ? 0 : 1, day);
      if (mark !== null) {
        assert.ok(list[0].id.endsWith("-" + mark), day + " " + list[0].id);
        assert.equal(list[0].title, ma + (mark ? " · Guarantee ends" : " · Guarantee has ended"));
        assert.equal(list[0].due, "2027-03-31");
        seen.push(list[0].id);
      }
    });
  assert.equal(new Set(seen).size, 4);
  inside(() => {
    option(bridge, "guarantee_alerts", false);
    assert.deepEqual(needs(bridge), []);
    assert.equal(row(bridge, pg).word, "EXTENSION_NEEDED");
  });
});

test("an extension: draft, approval, our letter, and the paper of the bank changes the register", () =>
  inside(() => {
    const { id } = row(bridge, pg);
    fails(() => requestGuarantee(deps, ask("harish.n", { kind: "RETURN" }, id), key()), 409, "The purpose of this guarantee is not over yet");
    fails(() => requestGuarantee(deps, ask("harish.n", { kind: "REDUCE" }, id), key()), 409);
    fails(() => requestGuarantee(deps, ask("harish.n", { kind: "RENEW", until: "2027-09-30" }, id), key()), 422, "Choose a day after the last day of the guarantee");
    fails(() => requestGuarantee(deps, ask("pavan.r", { kind: "RENEW" }, id), key()), 403);
    fails(() => requestGuarantee(deps, ask("ramesh.p", { kind: "RENEW" }, id), key()), 403);
    const draft = requestGuarantee(deps, ask("harish.n", { kind: "RENEW", until: "2028-03-31", note: "The client asked for it." }, id), key());
    assert.deepEqual([draft.state, draft.until, draft.guarantee, draft.kind], ["DRAFT", "2028-03-31", pg, "RENEW"]);
    assert.match(draft.letter.to.name, /SBI/);
    assert.match(draft.letter.paras.join(" "), /valid to 30 Sept? 2027.*31 Dec 2027.*31 Mar 2028.*The client asked for it\./);
    // Nothing changed yet, and there is one request at a time.
    assert.deepEqual([row(bridge, pg).validTo, row(bridge, pg).request.reference, row(bridge, pg).next], ["2027-09-30", draft.reference, []]);
    fails(() => requestGuarantee(deps, ask("harish.n", { kind: "RENEW" }, id), key()), 409, "A request is on its way already");
    const edited = editRequest(deps, ask("harish.n", { version: draft.version, until: "2028-06-30" }, draft.id), key());
    assert.deepEqual([edited.until, edited.note], ["2028-06-30", null]);
    fails(() => editRequest(deps, ask("harish.n", { version: draft.version }, draft.id), key()), 409, "Record changed");
    fails(() => recordSent(deps, ask("venkat.s", { on: "2026-12-18", letterNo: "L-1" }, draft.id)), 409);
    assert.equal(submitRequest(deps, ask("harish.n", {}, draft.id), key()).state, "IN_APPROVAL");
    act("venkat.s", "BILL_GUARANTEE", draft.id, { action: "return", comment: "Name the contract clause" });
    assert.deepEqual([view(bridge).requests[0].state, view(bridge).requests[0].sentBack], ["DRAFT", "Name the contract clause"]);
    submitRequest(deps, ask("harish.n", {}, draft.id), key());
    fails(() => editRequest(deps, ask("harish.n", { version: 9 }, draft.id), key()), 409);
    act("venkat.s", "BILL_GUARANTEE", draft.id);
    fails(() => recordSent(deps, ask("harish.n", { on: "2026-12-18", letterNo: "L-1" }, draft.id)), 403);
    fails(() => recordSent(deps, ask("venkat.s", { on: "2026-12-19", letterNo: "L-1" }, draft.id)), 422);
    fails(() => recordSent(deps, ask("venkat.s", { on: "2026-12-18", letterNo: "L-1", queuedAt: "2026-12-17" }, draft.id)), 409, "Decisions are made online, as per the protocol");
    assert.equal(recordSent(deps, ask("venkat.s", { on: "2026-12-18", letterNo: "CLS/NH44/112" }, draft.id)).state, "SENT");
    const answer = (more) => recordAnswer(deps, ask("harish.n", { on: "2026-12-18", letterNo: "SBI/77", fileId: paper(bridge), validTo: "2028-06-30", ...more }, draft.id), key());
    fails(() => answer({ fileId: null }), 422, "Attach the paper of the bank or the client");
    fails(() => answer({ validTo: "2027-09-30" }), 422, "The new last day has to be after the old one");
    fails(() => answer({ claimUntil: "2028-01-01" }), 422);
    assert.equal(answer({ claimUntil: "2028-12-31" }).state, "CLOSED");
    const now = row(bridge, pg);
    // Past the completion, still before the end of the defects period.
    assert.deepEqual([now.validTo, now.claimUntil, now.word, now.before.what, now.request], ["2028-06-30", "2028-12-31", "EXTENSION_NEEDED", "DEFECTS", null]);
    fails(() => answer({}), 409);
    // The terms of Step 11 do not undo the paper of the bank, and keep every guarantee.
    const g = { ...scope(bridge, "sravani.t") },
      p = projectData(g),
      old = s.one("SELECT * FROM proj_contracts WHERE project_id=?", bridge);
    saveSetup(g, p, old, p.lifecycle, p.approval);
    assert.equal(row(bridge, pg).validTo, "2028-06-30");
    assert.equal(view(bridge).rows.length, 3);
    assert.equal(one("SELECT valid_to v FROM proj_guarantees WHERE id=?", id).v, "2028-06-30");
  }));

test("a change of the contract terms keeps the advance guarantees and the bank of the performance guarantee", () =>
  inside(() => {
    const g = scope(lake, "sravani.t"),
      p = projectData(g);
    p.contract.guaranteeValidTo = "2028-12-31";
    saveSetup(g, p, s.one("SELECT * FROM proj_contracts WHERE project_id=?", lake), p.lifecycle, p.approval);
    assert.deepEqual(view(lake).rows.map((x) => [x.number, x.bank, x.validTo]), [[ma, "SBI", "2027-03-31"], [pg, "SBI", "2028-12-31"]]);
  }));

test("the reduction of the advance guarantee waits for its option, and is drafted by the daily review", () =>
  inside(() => {
    const { id } = row(lake, ma),
      reduce = () => requestGuarantee(deps, ask("harish.n", { kind: "REDUCE" }, id), key());
    fails(reduce, 409, "The reduction of the advance guarantee is switched off for this contract");
    assert.deepEqual(reviewProject(scope(lake)), []);
    option(lake, "bg_reduction", true);
    assert.deepEqual(row(lake, ma).next, ["REDUCE", "RENEW"]);
    const [draft, ...more] = reviewProject(scope(lake));
    assert.deepEqual([more.length, draft.kind, draft.amountPaise, draft.before.amountPaise], [0, "REDUCE", rupees(24750000), rupees(81400000)]);
    assert.match(draft.letter.paras.join(" "), /₹2,25,00,000\.00.*₹2,47,50,000\.00/);
    assert.deepEqual(reviewProject(scope(lake)), []);
    // A draft that was withdrawn does not come back by itself.
    withdrawRequest(deps, ask("harish.n", {}, draft.id), key());
    assert.deepEqual(reviewProject(scope(lake)), []);
    const again = reduce();
    submitRequest(deps, ask("harish.n", {}, again.id), key());
    act("ramesh.p", "BILL_GUARANTEE", again.id);
    recordSent(deps, ask("ramesh.p", { on: "2026-12-18", letterNo: "L-2" }, again.id));
    const answer = (amountPaise) => recordAnswer(deps, ask("harish.n", { on: "2026-12-18", letterNo: "B-2", fileId: paper(lake), amountPaise }, again.id), key());
    fails(() => answer(rupees(81400000)), 422, "The new amount has to be smaller than the old one");
    answer(rupees(24750000));
    assert.deepEqual([row(lake, ma).amountPaise, row(lake, ma).validTo, row(lake, ma).word], [rupees(24750000), "2027-03-31", "VALID"]);
  }));

test("a guarantee whose purpose is over is asked back, and leaves every list", () =>
  inside(() => {
    db.prepare("UPDATE bill_advances SET recovered_paise=amount_paise WHERE project_id=?").run(lake);
    const { id } = row(lake, ma);
    fails(() => requestGuarantee(deps, ask("harish.n", { kind: "RENEW" }, id), key()), 409, "The purpose of this guarantee is over. Ask for its return");
    const r = requestGuarantee(deps, ask("harish.n", { kind: "RETURN" }, id), key());
    submitRequest(deps, ask("harish.n", {}, r.id), key());
    act("ramesh.p", "BILL_GUARANTEE", r.id);
    recordSent(deps, ask("ramesh.p", { on: "2026-12-18", letterNo: "L-3" }, r.id));
    recordAnswer(deps, ask("harish.n", { on: "2026-12-18", letterNo: "C-3", fileId: paper(lake) }, r.id), key());
    assert.deepEqual(view(lake).rows.map((x) => x.number), [pg]);
    assert.deepEqual(view(lake).returned.map((x) => [x.number, x.returnedOn]), [[ma, "2026-12-18"]]);
    assert.equal(view(lake).requests[0].guarantee, ma);
  }));

test("how much of our money is with the client, and when it comes back", () => {
  const m = getMoneyWithClient(deps, ask("harish.n", {}));
  assert.equal(m.totalPaise, rupees(73450000));
  assert.equal(m.totalPaise, m.retentionPaise + m.securityPaise + m.withheldPaise);
  assert.deepEqual([m.retentionPaise, m.securityPaise, m.withheldPaise], [rupees(57540000), rupees(7310000), rupees(8600000)]);
  const [a, b] = [money(lake), money(bridge)];
  assert.deepEqual([a.retention.heldPaise, a.security, a.withheldPaise], [rupees(42920000), null, 0]);
  assert.deepEqual([b.retention.heldPaise, b.security.heldPaise, b.withheldPaise], [rupees(14620000), rupees(7310000), rupees(8600000)]);
  // The parts of every project add up to its total, and the same figures stand on the dashboard.
  for (const p of [a, b]) {
    assert.equal(p.expected.reduce((n, x) => n + x.amountPaise, 0), p.totalPaise);
    const f = billingFigures(scope(p.projectId));
    assert.equal(f.retentionPaise + f.securityPaise + f.withheldPaise, p.totalPaise);
  }
  // Lakeview: half on completion, half after the DLP. NH-44: against a guarantee after
  // completion, the deposit after the DLP, the milestone money with the completion in time.
  assert.deepEqual(a.expected.map((x) => [x.kind, x.part, x.on, x.amountPaise]), [
    ["RETENTION", "COMPLETION", "2027-09-30", rupees(21460000)],
    ["RETENTION", "DEFECTS", "2028-09-30", rupees(21460000)],
  ]);
  assert.deepEqual(b.expected.map((x) => [x.kind, x.part, x.on, x.inExchange ?? null]), [
    ["RETENTION", "COMPLETION", "2027-12-31", true],
    ["WITHHELD", null, "2027-12-31", null],
    ["SECURITY", "DEFECTS", "2031-12-31", false],
  ]);
});

test("a project whose contract is not approved yet is left out, and the others stay", () =>
  inside(() => {
    db.prepare("UPDATE proj_contracts SET approval='SUBMITTED' WHERE project_id=?").run(bridge);
    assert.deepEqual(listGuarantees(deps, ask("harish.n", {})).projects.map((p) => p.projectId), [lake]);
    assert.equal(getMoneyWithClient(deps, ask("harish.n", {})).totalPaise, rupees(42920000));
  }));

test("the sentence of the contract is read only where it is certain, and an odd paisa is never lost", () => {
  for (const [text, parts, inExchange] of [
    ["Half on completion, half after the DLP", ["COMPLETION", "DEFECTS"], false],
    ["50 % on completion and 50 % after the defects period", ["COMPLETION", "DEFECTS"], false],
    ["Against bank guarantee after completion", ["COMPLETION"], true],
    ["After the DLP", ["DEFECTS"], false],
  ])
    assert.deepEqual([releaseRule(text).parts.map((p) => p.part), releaseRule(text).inExchange], [parts, inExchange], text);
  for (const text of ["30 % on completion, rest after the DLP", "As the client decides", "", null]) assert.equal(releaseRule(text), null, String(text));
  const dates = { completionOn: "2027-09-30", completedOn: "2027-09-20", defectsEndOn: "2028-09-20", defectsOver: false },
    plan = (amount, released, over = false) => releasePlan("Half on completion, half after the DLP", { ...dates, defectsOver: over }, amount, released);
  assert.deepEqual([plan(101, 0).duePaise, plan(101, 0).parts.map((p) => p.amountPaise)], [51, [51, 50]]);
  assert.deepEqual([plan(101, 51).duePaise, plan(101, 51, true).duePaise], [0, 50]);
  // The client released less than the half: the rest of it stays due.
  assert.deepEqual([plan(100, 20).duePaise, plan(100, 20).duePart], [30, "COMPLETION"]);
});

test("a release is asked only after its condition, and its receipt closes it", () =>
  inside(() => {
    const body = { projectId: lake, kind: "RETENTION" },
      request = (more = {}, who = "harish.n") => requestRelease(deps, ask(who, { ...body, ...more }), key());
    fails(() => request(), 409, "By the contract this money does not come back yet");
    fails(() => request({ kind: "SECURITY" }), 422);
    fails(() => request({}, "pavan.r"), 403);
    complete(lake, "2026-12-17");
    // The last milestone of all was achieved on the 18th.
    assert.equal(view(lake).dates.completedOn, "2026-12-18");
    const draft = request();
    assert.deepEqual([draft.part, draft.amountPaise, draft.state], ["COMPLETION", rupees(21460000), "DRAFT"]);
    fails(() => submitRequest(deps, ask("harish.n", {}, draft.id), key()), 422, "Attach the completion certificate of the client");
    editRequest(deps, ask("harish.n", { version: draft.version, certificateFileId: paper(lake) }, draft.id), key());
    submitRequest(deps, ask("harish.n", {}, draft.id), key());
    act("ramesh.p", "BILL_GUARANTEE", draft.id);
    recordSent(deps, ask("ramesh.p", { on: "2026-12-18", letterNo: "L-9" }, draft.id));
    const before = { due: projectMoney(scope(lake, "ramesh.p")).duePaise, room: takenSoFar(scope(lake)).retentionPaise };
    fails(() => recordReleaseReceipt(deps, ask("naveen.k", { amountPaise: 1, bankRef: "U1", receivedOn: "2026-12-18" }, draft.id), key()), 409, "The client has not released this money yet");
    const answer = (releasedPaise) => recordAnswer(deps, ask("harish.n", { on: "2026-12-18", letterNo: "LDL/90", fileId: paper(lake), releasedPaise }, draft.id), key());
    fails(() => answer(rupees(21460001)), 422);
    answer(rupees(20000000));
    assert.deepEqual(queued("bill.post.retention_release").map((q) => [q.doc_no, q.amount_paise]), [[draft.reference, rupees(20000000)]]);
    const held = money(lake).retention;
    assert.deepEqual([held.deductedPaise, held.releasedPaise, held.heldPaise, held.release.duePaise], [rupees(42920000), rupees(20000000), rupees(22920000), rupees(1460000)]);
    assert.equal(billingFigures(scope(lake)).retentionPaise, rupees(22920000));
    const shown = getAdvancesSummary(deps, ask("harish.n", { projectId: lake })).projects[0].retention;
    assert.deepEqual([shown.heldPaise, shown.releasedPaise, shown.rows.reduce((n, r) => n + r.amountPaise, 0) - shown.deductedPaise], [shown.deductedPaise - rupees(20000000), rupees(20000000), 0]);
    // Released money is due from the client, and the limit of the contract does not open again.
    assert.equal(projectMoney(scope(lake, "ramesh.p")).duePaise, before.due + rupees(20000000));
    assert.equal(takenSoFar(scope(lake)).retentionPaise, before.room);
    assert.deepEqual(openReleases(scope(lake)).map((x) => [x.reference, x.openPaise]), [[draft.reference, rupees(20000000)]]);
    const receipt = (amountPaise, bankRef, who = "naveen.k") => recordReleaseReceipt(deps, ask(who, { amountPaise, bankRef, receivedOn: "2026-12-18" }, draft.id), key());
    fails(() => receipt(1, "UTR-A", "harish.n"), 403);
    fails(() => receipt(rupees(20000001), "UTR-A"), 422);
    receipt(rupees(15000000), "UTR-A");
    fails(() => receipt(rupees(1), "UTR-A"), 409, "This bank reference is recorded already");
    const last = receipt(rupees(5000000), "UTR-B");
    assert.deepEqual([last.state, last.openPaise, last.receipts.map((x) => x.state)], ["RELEASED", 0, ["SUBMITTED", "SUBMITTED"]]);
    fails(() => receipt(1, "UTR-C"), 422);
    assert.equal(openReleases(scope(lake))[0].openPaise, 0);
    const [first, second] = last.receipts;
    act("lakshmi.v", "BILL_RECEIPT", first.id);
    assert.equal(listReleases(deps, ask("harish.n", { projectId: lake })).projects[0].rows[0].state, "RELEASED");
    act("lakshmi.v", "BILL_RECEIPT", second.id);
    assert.equal(listReleases(deps, ask("harish.n", { projectId: lake })).projects[0].rows[0].state, "CLOSED");
    assert.equal(projectMoney(scope(lake, "ramesh.p")).duePaise, before.due);
    assert.deepEqual(queued("bill.post.receipt_memo").slice(-2).map((q) => q.amount_paise), [rupees(15000000), rupees(5000000)]);
  }));

test("a release against a guarantee needs one that is in force and large enough", () =>
  inside(() => {
    complete(bridge, "2026-12-17");
    const draft = requestRelease(deps, ask("harish.n", { projectId: bridge, kind: "RETENTION", certificateFileId: paper(bridge) }), key());
    assert.equal(draft.amountPaise, rupees(14620000));
    fails(() => submitRequest(deps, ask("harish.n", {}, draft.id), key()), 422, "The contract asks for a bank guarantee in exchange. Enter it first and choose it");
    const give = (more) =>
      recordGuarantee(deps, ask("harish.n", { projectId: bridge, kind: "RETENTION", number: "SBI/BG/" + key().slice(0, 4), bank: "SBI", amountPaise: rupees(14620000), issuedOn: "2026-12-15", validTo: "2031-12-31", fileId: paper(bridge), ...more }), key());
    fails(() => give({ fileId: null }), 422, "Attach the guarantee of the bank");
    fails(() => give({ validTo: "2026-12-10" }), 422);
    fails(() => give({ kind: "OTHER" }), 422);
    const small = give({ amountPaise: rupees(14619999) }),
      enough = give({ number: "SBI/BG/9" });
    fails(() => give({ number: "SBI/BG/9" }), 409, "A guarantee with this number is recorded already");
    assert.deepEqual([enough.word, enough.term], ["VALID", "Against bank guarantee after completion"]);
    const edit = (guaranteeId) => editRequest(deps, ask("harish.n", { version: one("SELECT version v FROM bill_security_requests WHERE id=?", draft.id).v, guaranteeId }, draft.id), key());
    fails(() => edit(small.id), 422, "The bank guarantee is smaller than the money to release");
    fails(() => edit(row(bridge, pg).id), 422, "Choose a guarantee that was given for this release");
    // A guarantee that covers another release already has nothing left for this one.
    db.prepare("INSERT INTO bill_security_requests(id,company_id,project_id,created_at,created_by,updated_at,updated_by,contract_id,reference,kind,guarantee_id,amount_paise,letter_json,state,released_paise,answered_on) SELECT 'other',company_id,project_id,created_at,created_by,updated_at,updated_by,contract_id,'GRQ-9999','SECURITY',?,1,'{}','RELEASED',1,'2026-12-18' FROM bill_security_requests WHERE id=?").run(enough.id, draft.id);
    fails(() => edit(enough.id), 422, "The bank guarantee is smaller than the money to release");
    db.prepare("DELETE FROM bill_security_requests WHERE id='other'").run();
    assert.match(edit(enough.id).letter.paras.join(" "), /In exchange we give you the bank guarantee SBI\/BG\/9 of SBI/);
    assert.equal(submitRequest(deps, ask("harish.n", {}, draft.id), key()).state, "IN_APPROVAL");
  }));

test("the daily review drafts a release on the day its condition is met, once", () =>
  inside(() => {
    assert.deepEqual(reviewProject(scope(bridge)), []);
    complete(bridge, "2026-12-17");
    assert.deepEqual(reviewProject(scope(bridge)).map((r) => [r.kind, r.amountPaise, r.state]), [["RETENTION", rupees(14620000), "DRAFT"]]);
    assert.deepEqual(reviewProject(scope(bridge)), []);
  }));

test("a guarantee that has ended stops a bill only while the contract needs it", () =>
  inside(() => {
    const gate = () => askGate(scope(lake), "GUARANTEES", {}).found;
    assert.equal(gate().word, "ELIGIBLE");
    db.prepare("UPDATE proj_guarantees SET valid_to='2026-12-17' WHERE project_id=? AND number=?").run(lake, ma);
    assert.deepEqual(gate(), { no: ma, reason: "A guarantee has ended" });
    db.prepare("UPDATE bill_advances SET recovered_paise=amount_paise WHERE project_id=?").run(lake);
    assert.equal(gate().word, "ELIGIBLE");
  }));

test("the charges of the bank and the missing facts of a guarantee", () =>
  inside(() => {
    const x = row(lake, pg),
      charge = (more = {}) => recordCharge(deps, ask("harish.n", { on: "2026-12-10", amountPaise: 1450000, bankRef: "CHG-1", ...more }, x.id), key());
    assert.equal(charge().chargesPaise, 1450000);
    fails(() => charge(), 409, "This bank reference is recorded already");
    assert.deepEqual(queued("bill.post.guarantee_charges").map((q) => q.amount_paise), [1450000]);
    fails(() => completeGuarantee(deps, ask("harish.n", { version: x.version, bank: "SBI", validTo: "2030-01-01" }, x.id), key()), 422, "The last day changes with the paper of the bank, by a request");
    const done = completeGuarantee(deps, ask("harish.n", { version: x.version, bank: "SBI, Madhapur", issuedOn: "2025-03-05", claimUntil: "2029-02-28" }, x.id), key());
    assert.deepEqual([done.bank, done.issuedOn, done.claimUntil, done.validTo], ["SBI, Madhapur", "2025-03-05", "2029-02-28", "2028-11-30"]);
  }));

test("the routes answer from the server, in the scope of the person", async () => {
  const manager = await login("harish.n"),
    data = await manager("bill/guarantees?projectId=NH44-B");
  assert.equal(data.projects[0].rows[0].word, "EXTENSION_NEEDED");
  assert.equal((await manager("bill/money-with-client?projectId=all")).totalPaise, rupees(73450000));
  assert.deepEqual((await manager("bill/releases")).projects.map((p) => p.rows), [[], []]);
  const worker = await login("suresh.k");
  for (const path of ["bill/guarantees", "bill/money-with-client", "bill/releases"]) await worker(path, "GET", undefined, 403);
  const qs = await login("pavan.r");
  await qs("bill/guarantees?projectId=NH44-B", "GET", undefined, 403);
  assert.equal((await qs("bill/guarantees?projectId=LVR-A")).projects[0].can.manage, false);
  const { id } = data.projects[0].rows[0];
  await qs(`bill/guarantees/${id}/request`, "POST", { kind: "RENEW" }, 403);
  // The same call with the same key makes one draft.
  const again = key(),
    first = await manager(`bill/guarantees/${id}/request`, "POST", { kind: "RENEW" }, 201, again),
    second = await manager(`bill/guarantees/${id}/request`, "POST", { kind: "RENEW" }, 201, again);
  assert.equal(first.id, second.id);
  assert.equal(all("SELECT 1 FROM bill_security_requests").length, 1);
  const pdf = await manager(`bill/guarantee-requests/${first.id}/print?view=pages`);
  assert.ok(JSON.stringify(pdf.pages).includes("Extension of performance guarantee"));
  await qs(`bill/guarantee-requests/${first.id}/print`, "GET", undefined, 403);
  await manager(`bill/guarantee-requests/${first.id}/withdraw`, "POST", {}, 200);
});
