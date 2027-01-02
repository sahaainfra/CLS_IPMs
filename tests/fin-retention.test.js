// ERP-169: retention, deposits and withheld money on both sides. The demo stands on
// 18 Dec 2026, 10:40. Every figure is compared with the module that keeps it.
import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import { openBooks, run, sent } from "./helpers/books.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getMoneyWithClient } from "../src/server/modules/bill/moneyWithClient.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { book, heldOf } from "../src/server/modules/ctr/statements.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { presentValue } from "../src/server/modules/fin/retention/held.js";
import { readRetention, releaseHeld } from "../src/server/modules/fin/retention/page.js";
const deps = withFinance(withCtr(withBill(moment("2026-12-18T05:10Z")))),
  later = (at) => withFinance(withCtr(withBill(moment(at)))),
  lake = "LVR-A",
  bridge = "NH44-B",
  rupees = (n) => Math.round(n * 100),
  cfo = actor("suresh.b"),
  page = (q = {}, who = cfo, d = deps) => readRetention(d, who, q),
  find = (rows, project, kind) => rows.find((r) => r.projectId === project && r.kind === kind),
  complete = (project, on) => db.prepare("UPDATE proj_milestones SET actual=? WHERE project_id=? AND contractual=1 AND actual IS NULL").run(on, project),
  paper = (who, project) => files(deps).generatedPdf(actor(who), { projectId: project, name: "paper.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id;

test("held by clients: each balance is the one of Client billing, to the paisa", () => {
  const { client } = page(),
    money = getMoneyWithClient(deps, { actor: actor("harish.n"), query: {} });
  assert.deepEqual(
    client.rows.map((r) => [r.projectId, r.kind, r.no, r.heldPaise, r.releasedPaise, r.balancePaise, r.word]),
    [
      [lake, "RETENTION", null, rupees(42920000), 0, rupees(42920000), "NOT_DUE"],
      [bridge, "RETENTION", null, rupees(14620000), 0, rupees(14620000), "NOT_DUE"],
      [bridge, "SECURITY", null, rupees(7310000), 0, rupees(7310000), "NOT_DUE"],
      [bridge, "WITHHELD", "WHD-0001 M-04", rupees(8600000), 0, rupees(8600000), "REFUNDABLE"],
    ],
  );
  assert.equal(client.balancePaise, money.totalPaise);
  assert.equal(client.balancePaise, rupees(73450000));
  assert.equal(client.withheldPaise, rupees(8600000));
  // The picture of the page has retention and deposit in one figure.
  assert.equal(client.balancePaise - client.withheldPaise, rupees(64850000));
  for (const p of [lake, bridge]) {
    const f = billingFigures(billScope(deps, actor("harish.n"), p, "bill.home.view", "ff.bill.p2220"));
    assert.equal(client.rows.filter((r) => r.projectId === p).reduce((n, r) => n + r.balancePaise, 0), f.retentionPaise + f.securityPaise + f.withheldPaise);
  }
});

test("held by us: each balance is the one of Subcontracts, with the planned day", () => {
  const { ours } = page();
  assert.deepEqual(
    ours.rows.map((r) => [r.contractNo, r.party.name, r.heldPaise, r.balancePaise, r.on, r.planned, r.word, r.days]),
    [
      // No defects months stand in an order of before the ERP: the end of the client's period.
      ["WOP-0001", "Bhavani Constructions", rupees(790975), rupees(790975), "2028-09-30", true, "NOT_DUE", 652],
      ["WOP-0002", "Krishna Piling", rupees(547085), rupees(547085), "2031-12-31", true, "NOT_DUE", 1839],
      ["WOP-0003", row("SELECT c.name FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id WHERE o.reference='WOP-0003'").name, rupees(112400), rupees(112400), "2026-12-31", false, "SOON", 13],
    ],
  );
  let held = 0;
  for (const p of [lake, bridge]) {
    const x = book(deps, actor("pavan.r").projects?.includes?.(p) ? actor("pavan.r") : actor(p === lake ? "ramesh.p" : "venkat.s"), p, { from: "2000-01-01", to: "2026-12-18" }),
      of = heldOf(x);
    held += of.retention + of.security;
  }
  assert.equal(ours.balancePaise, held);
});

test("the days follow the completion and the defects period, and an extension moves them", () => {
  const days = () => page().client.rows.map((r) => r.parts.map((p) => [p.part, p.on]));
  assert.deepEqual(days(), [
    [["COMPLETION", "2027-09-30"], ["DEFECTS", "2028-09-30"]],
    [["COMPLETION", "2027-12-31"]],
    [["DEFECTS", "2031-12-31"]],
    [["COMPLETION", "2027-12-31"]],
  ]);
  inside(() => {
    complete(lake, "2026-12-17");
    const r = find(page().client.rows, lake, "RETENTION");
    // The first half is due; the second one 12 months after the work was completed.
    assert.deepEqual([r.word, r.duePaise, r.on], ["DUE", rupees(21460000), "2027-12-18"]);
    assert.equal(find(page({}, cfo, later("2027-10-25T05:10Z")).client.rows, lake, "RETENTION").word, "DUE");
  });
  // 60 days before a day it is due soon, 61 days before it is not.
  const word = (at) => page({}, cfo, later(at)).client.rows[0];
  assert.deepEqual([word("2027-07-31T05:10Z").word, word("2027-08-01T05:10Z").word, word("2027-08-01T05:10Z").days], ["NOT_DUE", "SOON", 60]);
  // The day has passed and the work is not completed: no promise of a day.
  assert.equal(word("2027-10-01T05:10Z").word, "NOT_DUE");
});

test("a release of the client's money with our guarantee makes both records, or neither", () =>
  inside(() => {
    complete(bridge, "2026-12-17");
    const held = () => find(page({}, actor("harish.n")).client.rows, bridge, "RETENTION"),
      r = held(),
      bg = (more = {}) => ({ bank: "SBI", number: "SBI/BG/31", amountPaise: rupees(14620000), issuedOn: "2026-12-15", validTo: "2031-12-31", fileId: paper("harish.n", bridge), ...more }),
      ask = (body, who = "harish.n") => releaseHeld(deps, actor(who), r.id, body, key()),
      counts = () => [all("SELECT 1 FROM proj_guarantees WHERE kind='RETENTION'").length, all("SELECT 1 FROM bill_security_requests").length];
    assert.deepEqual([r.word, r.canRelease, find(page().client.rows, bridge, "RETENTION").canRelease], ["GUARANTEE", true, false]);
    // A call that fails is taken back as a whole, as the server does it.
    const no = (body, status, message, who) => inside(() => refuses(() => ask(body, who), status, message));
    no({ certificateFileId: paper("harish.n", bridge) }, 422, /bank guarantee in exchange/);
    no({ certificateFileId: paper("harish.n", bridge), guarantee: bg({ amountPaise: 100 }) }, 422, /smaller/);
    no({ guarantee: bg() }, 422, /completion certificate/);
    no({ certificateFileId: paper("harish.n", bridge), guarantee: bg() }, 403, /denied/, "venkat.s");
    assert.deepEqual(counts(), [0, 0]);
    const done = ask({ certificateFileId: paper("harish.n", bridge), guarantee: bg() });
    assert.deepEqual([done.side, done.state, counts()], ["client", "IN_APPROVAL", [1, 1]]);
    assert.deepEqual([held().request.reference, held().canRelease], [done.reference, false]);
    refuses(() => ask({}), 409, /on its way/);
  }));

test("what the client released leaves the balance and stands as released", () =>
  inside(() => {
    db.prepare(
      "INSERT INTO bill_security_requests(id,company_id,project_id,created_at,created_by,updated_at,updated_by,contract_id,reference,kind,amount_paise,letter_json,state,released_paise,answered_on) SELECT 'x','CLS',project_id,created_at,created_by,updated_at,updated_by,id,'GRQ-0900','RETENTION',?,'{}','CLOSED',?,'2026-12-18' FROM proj_contracts WHERE project_id=?",
    ).run(rupees(1000000), rupees(1000000), lake);
    const r = find(page().client.rows, lake, "RETENTION");
    assert.deepEqual([r.heldPaise, r.releasedPaise, r.balancePaise], [rupees(42920000), rupees(1000000), rupees(41920000)]);
    assert.equal(r.parts.reduce((n, p) => n + p.amountPaise, 0), r.balancePaise);
    db.prepare("UPDATE bill_withheld SET state='LOST'").run();
    const { client } = page();
    assert.equal(find(client.rows, bridge, "WITHHELD").word, "LOST");
    assert.equal(client.withheldPaise, 0);
  }));

test("our own money held: a release goes to the approval of Subcontracts", () =>
  inside(() => {
    const d = later("2027-01-04T05:10Z"),
      rows = () => page({ side: "ours" }, actor("mounika.s"), d).ours.rows,
      r = rows().find((x) => x.contractNo === "WOP-0003");
    assert.deepEqual([r.word, r.duePaise, r.canRelease], ["DUE", rupees(112400), true]);
    refuses(() => releaseHeld(d, actor("lakshmi.v"), r.id, { reason: "Defects period over" }, key()), 403, /denied|./);
    // Subcontracts has the last word: it refuses what is open on the order, or takes it.
    let done = null,
      why = null;
    try {
      db.exec("SAVEPOINT ours");
      done = releaseHeld(d, actor("mounika.s"), r.id, { reason: "Defects period over" }, key());
    } catch (e) {
      db.exec("ROLLBACK TO ours");
      why = e.message;
    }
    if (done) {
      assert.deepEqual([done.side, done.state], ["ours", "SUBMITTED"]);
      assert.equal(rows().find((x) => x.id === r.id).request.reference, done.reference);
    } else {
      assert.match(why, /NCR|Recovery|no-dues/);
      assert.equal(all("SELECT 1 FROM ctr_retention_releases").length, 0);
    }
  }));

test("milestone money does not go by this way, and a wrong id opens nothing", () => {
  const who = actor("harish.n"),
    held = find(page({}, who).client.rows, bridge, "WITHHELD");
  refuses(() => releaseHeld(deps, who, held.id, {}, key()), 409, /Client billing/);
  refuses(() => releaseHeld(deps, who, "client:NH44-B:OTHER", {}, key()), 404, /not found/);
  refuses(() => releaseHeld(deps, who, find(page({}, who).client.rows, lake, "RETENTION").id, {}, key()), 409, /does not come back yet/);
});

test("each balance stands beside its ledger account, by party and project", () =>
  inside(() => {
    const of = (match, project, kind) => match.find((m) => m.projectId === project && m.kind === kind);
    const first = page().client.match;
    // The bills of before the ERP are not in the books, so the whole balance is missing there.
    assert.deepEqual([of(first, lake, "RETENTION").word, of(first, lake, "RETENTION").differencePaise], ["DIFFERENCE", -rupees(42920000)]);
    openBooks();
    sent("bill.post.client_bill_certified", { docType: "BILL_CLIENT_BILL", docId: "c-1", docNo: "LVR-A/RA-99", party: "CL-LDL", amountPaise: rupees(42920000), taxSplit: { retention: rupees(42920000), receivable: 0 } });
    run();
    const m = of(page().client.match, lake, "RETENTION");
    assert.deepEqual([m.booksPaise, m.papersPaise, m.differencePaise, m.word, m.account], [rupees(42920000), rupees(42920000), 0, "EQUAL", "140002"]);
    // One paisa more in the books is a difference, and only there.
    sent("bill.post.client_bill_certified", { docType: "BILL_CLIENT_BILL", docId: "c-2", docNo: "LVR-A/RA-98", party: "CL-LDL", amountPaise: 1, taxSplit: { retention: 1, receivable: 0 } });
    run();
    assert.deepEqual([of(page().client.match, lake, "RETENTION").differencePaise, of(page().client.match, lake, "RETENTION").word], [1, "DIFFERENCE"]);
    // The people of a project read the papers and not the books.
    assert.equal(page({}, actor("ramesh.p")).client.match, null);
  }));

test("the money that is blocked, for each project, against what we hold", () => {
  const { blocked, flow } = page(),
    of = (id) => blocked.rows.find((r) => r.id === id);
  assert.deepEqual([of(lake).blockedPaise, of(lake).heldByUsPaise, of(lake).netPaise, of(lake).firstOn], [rupees(42920000), rupees(790975), rupees(42129025), "2027-09-30"]);
  assert.deepEqual([of(bridge).blockedPaise, of(bridge).heldByUsPaise, of(bridge).firstOn], [rupees(30530000), rupees(659485), "2027-12-31"]);
  for (const r of blocked.rows) {
    assert.equal(r.months.reduce((n, m) => n + m.amountPaise, 0), r.blockedPaise, r.id);
    assert.equal(r.blockedPaise, r.retentionPaise + r.securityPaise + r.withheldPaise + r.emdPaise, r.id);
  }
  // The earnest money of the demo is a bank guarantee: it blocks its margin alone (ERP-171).
  assert.deepEqual([of("TENDERS").emdPaise, blocked.byGuaranteePaise], [0, rupees(8840000)]);
  // In from the clients and out to the subcontractors: together every balance.
  const { client, ours } = page();
  assert.equal(flow.reduce((n, m) => n + m.inPaise, 0), client.balancePaise);
  assert.equal(flow.reduce((n, m) => n + m.outPaise, 0), ours.balancePaise);
  assert.deepEqual(flow.slice(0, 2), [
    { month: "2026-12", inPaise: 0, outPaise: rupees(112400) },
    { month: "2027-09", inPaise: rupees(21460000), outPaise: 0 },
  ]);
  // Earnest money that was paid is blocked.
  inside(() => {
    db.prepare("UPDATE tdr_emd SET form='ONLINE',refund_due_on='2027-02-10' WHERE reference='EMD-0027'").run();
    assert.deepEqual([page().blocked.rows.at(-1).emdPaise, page().blocked.rows.at(-1).firstOn], [rupees(8840000), "2027-02-10"]);
  });
  // A person of one project sees no tender.
  assert.ok(!page({}, actor("ramesh.p")).blocked.rows.some((r) => r.id === "TENDERS"));
});

test("present value is shown only with the option, and the face value stays", () => {
  assert.equal(presentValue(1000000, 1000, "2026-12-18", "2027-12-18"), 909091);
  assert.equal(presentValue(1000000, 1000, "2026-12-18", "2026-12-01"), 1000000);
  assert.equal(presentValue(1000000, 1000, "2026-12-18", null), 1000000);
  assert.deepEqual([page().discount, page().client.presentPaise, page().client.rows[0].presentPaise], [{ on: false, bp: 0 }, null, null]);
  inside(() => {
    const put = (value) =>
      db.prepare("INSERT INTO fin_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value) VALUES(?,?,?,?,?,?,?,?)").run(key(), "CLS", "2026-12-18", "t", "2026-12-18", "t", "fin.opt.discount_retention", JSON.stringify(value));
    put({ on: true, discountBp: 900 });
    const p = page();
    assert.ok(p.client.presentPaise < p.client.balancePaise && p.client.presentPaise > 0);
    assert.equal(p.client.presentPaise, p.client.rows.reduce((n, r) => n + r.presentPaise, 0));
    assert.equal(p.client.balancePaise, rupees(73450000));
  });
});

test("the route answers in the scope of the person", async () => {
  const manager = await login("lakshmi.v");
  assert.equal((await manager("fin/retention?projectId=all")).client.balancePaise, rupees(73450000));
  assert.ok(!("ours" in (await manager("fin/retention?side=client"))));
  await manager("fin/retention?side=other", "GET", undefined, 422);
  const pm = await login("ramesh.p");
  assert.deepEqual((await pm("fin/retention")).client.rows.map((r) => r.projectId), [lake]);
  await pm("fin/retention?projectId=NH44-B", "GET", undefined, 403);
  const worker = await login("suresh.k");
  await worker("fin/retention", "GET", undefined, 403);
  await worker("fin/retention/client:LVR-A:RETENTION/release", "POST", {}, 403);
});
