import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { actor, db, deps as online, login } from "./helpers/catchup.js";
import { codeOnline, sessionFor } from "./helpers/code.js";
import { password } from "./helpers/auth.js";
import { openBooks } from "./helpers/books.js";
import { all, inside, key, moment, row } from "./helpers/receipts.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { bandsOf } from "../src/server/modules/fin/payLimits.js";
import { cfoDecides } from "../src/server/modules/fin/protocolLimits.js";
import { createChange } from "../src/server/modules/fin/changes.js";
import { files } from "../src/server/modules/core/files/service.js";
import { createVoucher, submitVoucher } from "../src/server/modules/fin/books/vouchers.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { definitions } from "../src/server/modules/fin/protocol.js";
import { acceptConflict, dutyMatrix } from "../src/server/modules/fin/sod.js";
import { activate, returnCovers } from "../src/server/modules/updates/cover.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { applies, chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { changeType } from "../src/shared/finance.js";
import { cfoOption, voucherEntity, voucherType } from "../src/shared/finBooks.js";
import { runType } from "../src/shared/payments.js";
// The approval protocol of Accounts: who makes, checks, approves and releases,
// the dated limits, the stand-in of a person on leave and the pairs of duties
// that one person should not hold.
const lake = "LVR-A",
  day = "2026-12-18",
  deps = withFinance(moment(day + "T06:00Z")),
  s = store(deps, { companyId: "CLS", userId: "system" }),
  naveen = () => actor("naveen.k"),
  lakshmi = () => actor("lakshmi.v"),
  suresh = () => actor("suresh.b"),
  ravi = () => actor("ravi.s"),
  refused = (status, words) => (e) => e.status === status && words.test(e.message);
seedAccountsPeople(db, { mode: "test", demo: true, password });
openBooks();
function act(who, docType, docId, action = "approve", d = deps) {
  const f = workflow(d),
    p = f.protocol(who, { docType, docId });
  return f.transition(who, p.taskId, "act", { action, comment: "Checked the paper" }, key(), sessionFor(d, who, p));
}
function setLimit(kind, code, amountPaise, from) {
  const c = createChange(
    deps,
    naveen(),
    {
      reason: "The limit of the test",
      items: [{ kind, key: code, values: { amountPaise, effectiveFrom: from, state: "ACTIVE" } }],
    },
    key(),
  );
  act(lakshmi(), changeType, c.id);
  act(suresh(), changeType, c.id);
}
const picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
/** An accrual of one amount, with its paper, sent for approval. */
function voucher(amountPaise, who = naveen(), d = deps) {
  const v = createVoucher(
      d,
      who,
      {
        projectId: lake,
        day,
        reason: "ACCRUAL",
        narration: "Accrual of the electricity bill of the site office",
        lines: [
          { account: "560004", debitPaise: amountPaise, wbs: "LVR-A.01", costCode: "SOH-UTIL" },
          { account: "240013", creditPaise: amountPaise },
        ],
      },
      key(),
    ),
    service = files(d),
    f = service.generatedSitePhoto(who, { projectId: lake, name: "bill.png", purpose: "OTHER" }, picture, key());
  service.attach(who, { entityType: voucherEntity, entityId: v.id, fileId: f.id, kind: "PROOF", purpose: "OTHER" }, key());
  return submitVoucher(d, who, v.id, key());
}
const steps = (id, d = deps, who = lakshmi()) =>
    Object.fromEntries(
      workflow(d)
        .protocol(who, { docType: voucherType, docId: id })
        .steps.map((x) => [x.code, x]),
    ),
  stateOf = (id) => row("SELECT state FROM fin_vouchers WHERE id=?", id).state,
  one = (x, code) => x.documents.find((d) => d.code === code),
  stepOf = (d, code) => d.steps.find((x) => x.code === code);

test("the maker cannot approve, and each step asks for the code of the person", () =>
  inside(() => {
    const v = voucher(900000000),
      f = workflow(deps);
    assert.throws(() => act(naveen(), voucherType, v.id), refused(403, /maker does not check or approve/));
    const { taskId } = f.protocol(lakshmi(), { docType: voucherType, docId: v.id }),
      approve = (session) =>
        f.transition(lakshmi(), taskId, "act", { action: "approve", comment: "" }, key(), session);
    for (const session of [undefined, "a session without a code"])
      assert.throws(() => approve(session), refused(403, /Verify your authenticator code first/));
    assert.equal(stateOf(v.id), "SUBMITTED");
    act(lakshmi(), voucherType, v.id);
    // One person takes one step only.
    assert.throws(() => act(lakshmi(), voucherType, v.id), refused(403, /one step only/));
    act(suresh(), voucherType, v.id);
    assert.equal(stateOf(v.id), "APPROVED");
    // The last approval raises the one alert of this paper.
    const alerts = all("SELECT final_act,approved_by FROM ntf_approval_alerts WHERE doc_id=?", v.id);
    assert.deepEqual(alerts.map((x) => ({ ...x })), [{ final_act: "APPROVED", approved_by: "CLS:suresh.b" }]);
  }));

test("the dated limit decides to the paisa who approves, and an earlier day keeps its own limit", () =>
  inside(() => {
    // Without a dated limit the Accounts settings ask the CFO for every voucher.
    assert.equal(steps(voucher(100).id).CFO.state, "PENDING");
    setLimit("PROTOCOL_LIMIT", "FIN_VOUCHER:CFO", 50000000, "2026-04-01");
    const at = voucher(50000000),
      above = voucher(50000001);
    assert.equal(steps(at.id).CFO.state, "SKIPPED");
    assert.equal(steps(above.id).CFO.state, "PENDING");
    act(lakshmi(), voucherType, at.id);
    act(lakshmi(), voucherType, above.id);
    assert.equal(stateOf(at.id), "APPROVED");
    assert.equal(stateOf(above.id), "SUBMITTED");
    // A new limit keeps the old one for the days before it, and no day goes back.
    setLimit("PROTOCOL_LIMIT", "FIN_VOUCHER:CFO", 20000000, "2027-01-01");
    assert.throws(
      () => setLimit("PROTOCOL_LIMIT", "FIN_VOUCHER:CFO", 30000000, "2026-12-31"),
      refused(422, /on or after 2027-01-01/),
    );
    assert.throws(() => setLimit("PROTOCOL_LIMIT", "FIN_WRITE_OFF:CFO", 100, "2027-01-01"), refused(422, /limit of the list/));
    const next = withFinance(moment("2027-01-01T06:00Z")),
      asks = (d, paise, chain = "FIN_VOUCHER") =>
        cfoDecides(store(d, { companyId: "CLS", userId: "system" }), chain, paise, cfoOption, lake);
    assert.deepEqual([asks(deps, 50000000), asks(next, 20000000), asks(next, 20000001)], [false, false, true]);
    // A company without a limit of its own for a kind of paper asks the settings.
    assert.equal(asks(deps, 1, "FIN_AP_DIRECT"), true);
    // A value that somebody saved in the settings can only ask the CFO earlier.
    s.save("fin_options", { key: cfoOption, project_id: lake, gstin: null, value: JSON.stringify({ fromPaise: 1000000 }) });
    assert.deepEqual([asks(deps, 999999), asks(deps, 1000000)], [false, true]);
    s.save("fin_options", { value: JSON.stringify({ fromPaise: 90000000 }) }, row("SELECT * FROM fin_options WHERE key=?", cfoOption));
    assert.equal(asks(deps, 50000001), true);
    const seen = one(definitions(deps, lakshmi()), "FIN_VOUCHER");
    assert.deepEqual([seen.version, seen.next], [{ no: 1, from: "2026-04-01" }, "2027-01-01"]);
    assert.equal(stepOf(seen, "CFO").limit.abovePaise, 50000000);
    const later = one(definitions(deps, lakshmi(), { on: "2027-01-01" }), "FIN_VOUCHER");
    assert.deepEqual([later.version, later.next], [{ no: 2, from: "2027-01-01" }, null]);
    assert.equal(stepOf(later, "CFO").limit.abovePaise, 20000000);
    assert.throws(() => definitions(deps, lakshmi(), { on: "31-12-2026" }), refused(422, /Check the date/));
  }));

test("a payment above one crore waits for the Director", () =>
  inside(() => {
    setLimit("PAY_LIMIT", "BAND_CFO", 100000000, "2026-04-01");
    setLimit("PAY_LIMIT", "BAND_DIR", 1000000000, "2026-04-01");
    const decide = (paise) =>
      chains[runType]
        .filter((x) => applies(x, { makerRole: "ACC", ...bandsOf(s, paise, day) }))
        .map((x) => x.role);
    assert.deepEqual(decide(100000000), ["ACCMGR"]);
    assert.deepEqual(decide(100000001), ["ACCMGR", "CFO"]);
    assert.deepEqual(decide(1000000000), ["ACCMGR", "CFO"]);
    assert.deepEqual(decide(1000000001), ["ACCMGR", "CFO", "DIR"]);
    const run = one(definitions(deps, lakshmi()), runType);
    assert.deepEqual(
      run.steps.map((x) => [x.role, x.kind, x.limit?.abovePaise ?? null]),
      [["ACCMGR", "CHECK", null], ["CFO", "APPROVE", 100000000], ["DIR", "APPROVE", 1000000000]],
    );
    assert.deepEqual(run.releasers.map((x) => x.role).sort(), ["ACCMGR", "CFO"]);
  }));

// A leave of Suresh B with Ravi S as his cover, for two days.
function leave(from, until, substitute = "CLS:ravi.s") {
  const id = s.save("hr_covers", {
    project_id: lake,
    request_id: "leave-" + key(),
    person: "CLS:suresh.b",
    substitute,
    start_on: from,
    end_on: until,
    state: "Accepted",
    notes: "{}",
  });
  atomic(db, () => activate(deps, suresh(), s.find("hr_covers", id)));
  return id;
}
test("the stand-in of a person on leave decides only on the days of the leave, and every step says so", () =>
  inside(() => {
    // Two papers that come after the leave was approved.
    const cover = leave("2026-12-19", "2026-12-20"),
      on = (time) => withFinance(moment(time)),
      first = on("2026-12-18T18:20Z"),
      during = on("2026-12-18T18:40Z"),
      end = on("2026-12-20T18:20Z"),
      after = on("2026-12-20T18:40Z"),
      a = voucher(70000000),
      b = voucher(80000000);
    for (const v of [a, b]) act(lakshmi(), voucherType, v.id);
    // 23:50 in India on the 18th: not yet.
    assert.deepEqual(steps(a.id, first).CFO.names, ["Suresh B"]);
    assert.throws(() => act(ravi(), voucherType, a.id, "approve", first), refused(403, /Not eligible/));
    // 00:10 on the 19th: the Director decides in his place, and he does not.
    const open = steps(a.id, during).CFO;
    assert.deepEqual(open.names, ["Ravi S"]);
    assert.equal(open.words, "Ravi S stands in for Suresh B until 20 Dec 2026");
    assert.throws(() => act(suresh(), voucherType, a.id, "approve", during), refused(403, /Not eligible/));
    assert.deepEqual(
      definitions(during, lakshmi()).standIns.map((x) => [x.holder, x.cover, x.role, x.project, x.until]),
      [["Suresh B", "Ravi S", "CFO", lake, "2026-12-20"]],
    );
    act(ravi(), voucherType, a.id, "approve", during);
    assert.equal(stateOf(a.id), "APPROVED");
    assert.equal(steps(a.id, after).CFO.words, "In place of Suresh B");
    // 23:50 on the 20th still counts, 00:10 on the 21st does not.
    assert.deepEqual(steps(b.id, end).CFO.names, ["Ravi S"]);
    assert.deepEqual(steps(b.id, after).CFO.names, ["Suresh B"]);
    assert.throws(() => act(ravi(), voucherType, b.id, "approve", after), refused(403, /Not eligible/));
    // The other papers of the company do not go to the stand-in.
    assert.equal(
      row("SELECT count(*) n FROM wf_delegations WHERE cover_id=? AND instance_id IS NULL AND (doc_type IS NULL OR doc_type NOT LIKE 'FIN_%' OR place<>?)", cover, lake).n,
      0,
    );
    // The return summary counts what was decided, once.
    const back = on("2026-12-21T05:00Z");
    returnCovers(back, suresh());
    const done = s.find("hr_covers", cover);
    assert.equal(done.state, "Returned");
    assert.equal(JSON.parse(done.summary).decisions.length, 1);
    assert.equal(definitions(back, lakshmi()).standIns.length, 0);
    act(suresh(), voucherType, b.id, "approve", back);
    assert.equal(stateOf(b.id), "APPROVED");
  }));
test("a stand-in who may not open the papers of Accounts takes none of them", () =>
  inside(() => {
    const cover = leave("2026-12-19", "2026-12-20", "CLS:kiran.j");
    assert.equal(row("SELECT count(*) n FROM wf_delegations WHERE doc_type IS NOT NULL AND cover_id=?", cover).n, 0);
  }));

test("a pair of duties that one person holds is a Conflict until the Director accepts it in writing", () =>
  inside(() => {
    const find = (pair, login = "lakshmi.v", who = ravi()) =>
        dutyMatrix(deps, who).people.find((x) => x.pair === pair && x.userId === "CLS:" + login),
      role = dutyMatrix(deps, ravi()).roles.find((x) => x.role === "ACCMGR"),
      accept = (who, more = {}) =>
        acceptConflict(deps, who, { userId: "CLS:lakshmi.v", pair: "PAYMENT", reason: "One Accounts Manager in the company", ...more });
    assert.deepEqual(role.duties, { PAYMENT: "CONFLICT", BANK: "SECOND", PERIOD: "CONFLICT" });
    const open = find("PAYMENT");
    assert.deepEqual([open.state, open.acceptance, open.canAccept], ["OPEN", null, true]);
    assert.equal(find("PAYMENT", "lakshmi.v", lakshmi()).canAccept, false);
    // Nobody else is in the list: the CFO approves and releases, and makes none.
    assert.equal(find("PAYMENT", "suresh.b"), undefined);
    assert.equal(find("PAYMENT", "naveen.k"), undefined);
    assert.throws(() => accept(suresh()), refused(403, /Finance access denied/));
    assert.throws(() => accept(ravi(), { reason: "ok" }), refused(422, /at least 10 characters/));
    assert.throws(() => accept(ravi(), { pair: "OTHER" }), refused(422, /pair of duties/));
    assert.throws(() => accept(ravi(), { userId: "CLS:suresh.b" }), refused(404, /does not hold both/));
    const done = accept(ravi());
    assert.deepEqual([done.state, done.acceptance.by, done.acceptance.on], ["ACCEPTED", "Ravi S", day]);
    assert.throws(() => accept(ravi()), refused(409, /accepted already/));
    assert.equal(
      row("SELECT count(*) n FROM core_audit WHERE entity='fin_sod_acceptances'").n,
      1,
    );
    // A second role that makes the same conflict asks for it again.
    db.prepare(
      "INSERT INTO iam_assignments(id,company_id,created_at,created_by,updated_at,updated_by,user_id,role_code,project_id) VALUES('extra','CLS',?,'test',?,'test','CLS:lakshmi.v','ACC',NULL)",
    ).run(day, day);
    assert.equal(find("PAYMENT").state, "OPEN");
    // The Procurement Manager who also gets an office in Accounts can change a bank account and pay it.
    db.prepare(
      "INSERT INTO iam_assignments(id,company_id,created_at,created_by,updated_at,updated_by,user_id,role_code,project_id) VALUES('extra2','CLS',?,'test',?,'test','CLS:rajesh.b','ACC','LVR-A')",
    ).run(day, day);
    assert.equal(find("BANK", "rajesh.b").state, "OPEN");
    // An office that ended counts no more.
    db.prepare("UPDATE iam_assignments SET expires_on='2026-12-17' WHERE id='extra2'").run();
    assert.equal(find("BANK", "rajesh.b"), undefined);
    // Two duties in two different projects are no conflict.
    db.prepare("UPDATE iam_assignments SET expires_on=NULL WHERE id='extra2'").run();
    db.prepare("UPDATE iam_assignments SET project_id='NH44-B' WHERE user_id='CLS:rajesh.b' AND id<>'extra2'").run();
    assert.equal(find("BANK", "rajesh.b"), undefined);
  }));

test("a Director does not accept a conflict of their own", () =>
  inside(() => {
    for (const project of [lake, "NH44-B"])
      db.prepare(
        "INSERT INTO iam_assignments(id,company_id,created_at,created_by,updated_at,updated_by,user_id,role_code,project_id) VALUES(?,'CLS',?,'test',?,'test','CLS:ravi.s','ACC',?)",
      ).run("own-" + project, day, day, project);
    const mine = dutyMatrix(deps, ravi()).people.find((x) => x.userId === "CLS:ravi.s" && x.pair === "PAYMENT");
    assert.equal(mine.canAccept, false);
    assert.throws(
      () => acceptConflict(deps, ravi(), { userId: "CLS:ravi.s", pair: "PAYMENT", reason: "I accept it for myself" }),
      refused(403, /of their own/),
    );
  }));

test("the chains of the page are those of the engine, with their names and the sign-off block of the reports", () => {
  const x = definitions(deps, lakshmi());
  for (const d of x.documents) {
    assert.deepEqual(d.steps.map((y) => [y.code, y.role]), chains[d.code].map((y) => [y.code, y.role]), d.code);
    assert.ok(d.makers.length, d.code);
    // The maker of a paper that is not built yet is no step of its own chain.
    if (!d.inUse) assert.ok(d.makers.every((m) => d.steps.every((y) => y.role !== m.role)), d.code);
  }
  assert.deepEqual(
    x.documents.filter((d) => !d.inUse).map((d) => d.code),
    ["FIN_IMPREST", "FIN_CLIENT_CREDIT", "FIN_WRITE_OFF", "FIN_REVENUE", "FIN_PERIOD_CLOSE", "FIN_PERIOD_REOPEN"],
  );
  assert.ok(x.documents.filter((d) => d.inUse).every((d) => d.codeAsked));
  assert.equal(one(x, "MDM_PARTNER_CHANGE").coolingDays, 7);
  assert.deepEqual(
    x.reports.map((r) => [r.key, r.generatedBy.map((y) => y.role), r.approvedBy.role, r.authorisedBy.role]),
    [
      ["finance", ["FINEX"], "ACCMGR", "CFO"],
      ["finmaster", ["ACC"], "ACCMGR", "CFO"],
      ["hobudget", ["ACC"], "ACCMGR", "DIR"],
    ],
  );
});

test("the routes answer 403 without the right, and a replay writes once", async () => {
  const engineer = await login("kiran.j"),
    cfo = await login("suresh.b"),
    director = await login("ravi.s");
  await engineer("fin/protocol/definitions", "GET", undefined, 403);
  await engineer("fin/protocol/sod", "GET", undefined, 403);
  assert.equal((await cfo("fin/protocol/definitions")).documents.length, 12); // ERP-171: margin money, commission and EMD
  const body = { userId: "CLS:lakshmi.v", pair: "PERIOD", reason: "The CFO approves every closing of a period" };
  await cfo("fin/protocol/sod/acceptances", "POST", body, 403);
  assert.ok((await cfo("fin/protocol/sod")).people.every((x) => !x.canAccept));
  const again = key(),
    first = await director("fin/protocol/sod/acceptances", "POST", body, 201, again);
  assert.deepEqual(await director("fin/protocol/sod/acceptances", "POST", body, 201, again), first);
  await director("fin/protocol/sod/acceptances", "POST", body, 409);
  assert.equal(row("SELECT count(*) n FROM fin_sod_acceptances").n, 1);
});

test("a change of a bank account asks for the code over the network too", async () => {
  const resolver = deps.workflowResolvers.MDM_PARTNER_CHANGE;
  assert.equal(resolver.stepUp({ context: '{"bank":true}' }), true);
  assert.equal(resolver.stepUp({ context: '{"bank":false}' }), false);
  const v = voucher(4200),
    manager = await login("lakshmi.v"),
    p = await manager("workflow/protocol?docType=" + voucherType + "&docId=" + v.id),
    path = "workflow/tasks/" + p.taskId + "/act",
    body = { action: "approve", comment: "Checked" };
  assert.equal(p.review.stepUp, true);
  await manager(path, "POST", body, 403);
  codeOnline(online, lakshmi(), p);
  assert.equal((await manager(path, "POST", body)).waitingWith.role, "CFO");
});
