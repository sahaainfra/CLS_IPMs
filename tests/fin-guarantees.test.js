// ERP-171: guarantees, earnest money and margin money on both sides. The demo stands on
// 18 Dec 2026, 10:40. Every figure is read from the page and compared with its home or with
// the books, to the paisa.
import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import { books, entry, openBooks, run } from "./helpers/books.js";
import { seedGuarantees } from "../seeds/demo/guarantees.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { recordAnswer, recordSent, submitRequest } from "../src/server/modules/bill/securityRequests.js";
import { completeGuarantee, recordCharge } from "../src/server/modules/bill/guarantees.js";
import { files } from "../src/server/modules/core/files/service.js";
import { confirmAccruals, listAccruals, runAccruals } from "../src/server/modules/fin/accruals.js";
import { moduleMatch } from "../src/server/modules/fin/postingPages.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { reviewGuarantees } from "../src/server/modules/fin/guarantees/alerts.js";
import { changeLetter, draftLetter, letterAnswer, letterSent, printLetter, submitLetter, withdrawLetter } from "../src/server/modules/fin/guarantees/letters.js";
import { changeMoney, enterMoney, withdrawMoney } from "../src/server/modules/fin/guarantees/money.js";
import { actOnGuarantee, enterGuarantee, enterLimit, guaranteeChoices, listGuarantees, listLimits, readGuarantee } from "../src/server/modules/fin/guarantees/pages.js";
import { completeGuarantees, contingentOn } from "../src/server/modules/fin/guarantees/register.js";
import { store, today } from "../src/server/modules/updates/store.js";
import { digest } from "../src/server/platform/auth/crypto.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { commissionShares, markOf, wordOf } from "../src/shared/finGuarantees.js";
const crore = (n) => Math.round(n * 1_00_00_000) * 100,
  rupees = (n) => n * 100,
  lake = "LVR-A",
  bridge = "NH44-B",
  at = (day) => withFinance(withBill(moment(day + "T05:10Z"))),
  now = at("2026-12-18"),
  accounts = () => actor("naveen.k"),
  paper = (project = lake, who = "naveen.k", deps = now) =>
    files(deps).generatedPdf(actor(who), { projectId: project, name: "paper.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  // An approval with the code that the person gave in this session.
  act = (who, docType, docId, action = "approve", deps = now, code = true) => {
    const f = workflow(deps),
      session = "a session of the test",
      { taskId, review } = f.protocol(actor(who), { docType, docId });
    if (code && review?.stepUp && action === "approve") store(deps, actor(who)).save("wf_factor_checks", { task_id: taskId, session_ref: digest(session), passed: 1 });
    return f.transition(actor(who), taskId, "act", { action, comment: "Checked the paper" }, key(), session);
  },
  rows = (view, deps = now, who = "lakshmi.v") => listGuarantees(deps, actor(who), { view }).rows,
  of = (number, deps = now) => {
    const { id } = row("SELECT id FROM fin_guarantees WHERE number=?", number);
    return readGuarantee(deps, actor("lakshmi.v"), id);
  },
  bridgePg = () => rows("GIVEN").find((x) => x.kind === "PERFORMANCE" && x.projectId === bridge),
  lakePg = () => rows("GIVEN").find((x) => x.kind === "PERFORMANCE" && x.projectId === lake),
  main = () => row("SELECT id FROM fin_bank_accounts WHERE is_main=1 AND deleted_at IS NULL").id,
  money = (id, body, who = "naveen.k", deps = now) => enterMoney(deps, actor(who), id, { on: "2026-12-15", bankAccountId: main(), bankRef: "UTR" + key(), fileId: paper(lake, who, deps), ...body }, key()),
  approveMoney = (id, deps = now) => (act("lakshmi.v", "FIN_GUARANTEE_MONEY", id, "approve", deps), act("suresh.b", "FIN_GUARANTEE_MONEY", id, "approve", deps)),
  balance = (code) => balanceOf(books(), code),
  other = (more = {}) => ({
    holder: "OTHER",
    direction: "GIVEN",
    kind: "SECURITY",
    form: "GUARANTEE",
    projectId: lake,
    party: "TGSPDCL",
    about: "Site connection of 250 kVA",
    bank: "SBI",
    branch: "Commercial Branch, Hyderabad",
    number: "BG-" + key(),
    amountPaise: rupees(450000),
    issuedOn: "2026-12-01",
    validTo: "2027-11-30",
    fileId: paper(),
    ...more,
  });
openBooks();
seedGuarantees(db, now.config);
// The queue of the demo is not the matter here.
run();

test("the words: what the dates and the money say, and the days of the alerts", () => {
  const x = { form: "GUARANTEE", validTo: "2027-03-31", amountPaise: 100 },
    word = (more, left) => wordOf({ ...x, ...more }, left);
  assert.deepEqual([91, 90, 31, 0, -1].map((n) => word({}, n)), ["VALID", "EXPIRING", "EXPIRING", "EXPIRING", "EXPIRED"]);
  assert.equal(word({ neededUntil: "2027-12-31" }, 200), "EXTENSION");
  assert.equal(word({ neededUntil: "2027-03-31" }, 200), "VALID");
  assert.equal(word({ coverPaise: 101 }, 200), "SHORT");
  assert.equal(word({ coverPaise: 100 }, 200), "VALID");
  assert.equal(word({ reduceToPaise: 40 }, 200), "REDUCE");
  assert.equal(word({ claimOpen: true, over: true }, 200), "CLAIM");
  assert.equal(word({ over: true }, -5), "TO_RETURN");
  assert.equal(word({ end: "RETURNED", claimOpen: true }, 1), "RETURNED");
  assert.equal(word({ validTo: null }, null), "NO_DATE");
  assert.equal(word({ form: "DEMAND_DRAFT" }, null), "HELD");
  assert.deepEqual([91, 90, 61, 60, 31, 30, 8, 7, 0, -1, null].map(markOf), [null, 90, 90, 60, 60, 30, 30, 7, 7, 0, null]);
});
test("the demo: each guarantee stands once, from its own home", () => {
  const list = listGuarantees(now, actor("lakshmi.v"), { view: "GIVEN" }),
    seen = (x) => [x.kind, x.amountPaise, x.validTo, x.word];
  assert.deepEqual(list.rows.map(seen), [
    ["PERFORMANCE", crore(2.58), "2027-09-30", "EXTENSION"],
    ["ADVANCE", crore(8.14), "2027-03-31", "REDUCE"],
    ["ADVANCE", crore(4.73), "2027-03-31", "REDUCE"],
    ["ADVANCE", crore(4.73), "2027-06-30", "VALID"],
    ["PERFORMANCE", crore(7.4), "2028-11-30", "VALID"],
  ]);
  const road = of(bridgePg().number);
  assert.deepEqual([road.before, road.purpose], [{ what: "COMPLETION", on: "2027-12-31" }, { label: "Asked by the contract", paise: crore(2.58) }]);
  const emd = of("EMD-0004");
  assert.deepEqual([emd.word, emd.amountPaise, emd.party, emd.form, emd.emdLeftPaise], ["TO_RETURN", rupees(8865700), "PTC Shivpuri", "DEMAND_DRAFT", rupees(8865700)]);
  const [theirs] = rows("RECEIVED");
  assert.deepEqual([theirs.party, theirs.amountPaise, theirs.validTo, theirs.daysLeft, theirs.word], ["Bhavani Constructions", rupees(2109680), "2027-03-31", 103, "VALID"]);
  assert.equal(of(theirs.number).purpose.paise, rupees(527730));
  assert.deepEqual(list.counts, { GIVEN: 5, RECEIVED: 1, EMD: 2, EXPIRING: 1, ACTION: 2 });
  // Nothing is kept twice: the register has no amount of a guarantee with a home.
  assert.equal(row("SELECT count(*) n FROM fin_guarantees WHERE source_type<>'OWN' AND (amount_paise IS NOT NULL OR valid_to IS NOT NULL OR party_name IS NOT NULL)").n, 0);
  assert.equal(completeGuarantees(now), 0);
  assert.equal(seedGuarantees(db, now.config), 0);
});
test("the limit of a bank: what is used is the sum of the live guarantees that we gave", () => {
  const { limits } = listGuarantees(now, actor("suresh.b"), {}),
    [sbi] = limits.banks;
  assert.deepEqual([sbi.limitPaise, sbi.usedPaise, sbi.freePaise, sbi.word], [crore(30), crore(27.58), crore(2.42), "TIGHT"]);
  const homes = row("SELECT sum(amount_paise) n FROM proj_guarantees WHERE deleted_at IS NULL AND bank='SBI'").n;
  assert.equal(sbi.usedPaise, homes);
  assert.equal(rows("GIVEN").reduce((n, x) => n + x.amountPaise, 0), homes);
  // The guarantee of HDFC Bank has no limit here, and the earnest money by draft is no promise of a bank.
  assert.deepEqual(limits.others, [{ bank: "HDFC Bank, Kurnool", usedPaise: rupees(8840000), count: 1 }]);
  assert.equal(limits.contingent.totalPaise, homes + rupees(8840000));
  assert.equal(contingentOn(now, "CLS", "2026-12-18").contingent.totalPaise, limits.contingent.totalPaise);
  // The day of the end still counts, and the day after does not.
  const on = (day) => listLimits(now, actor("suresh.b"), { on: day }).banks[0].usedPaise;
  assert.equal(on("2027-03-31"), crore(27.58));
  assert.equal(on("2027-04-01"), crore(27.58 - 8.14 - 4.73));
  inside(() => {
    enterGuarantee(now, accounts(), other({ amountPaise: crore(2.5), bank: "State Bank of India, Hyderabad" }), key());
    const [after] = listGuarantees(now, actor("suresh.b"), {}).limits.banks;
    assert.deepEqual([after.freePaise, after.word], [crore(-0.08), "OVER"]);
    enterLimit(now, actor("suresh.b"), { bank: "SBI", limitPaise: crore(40), from: "2026-12-10", sanction: "SBI/2" }, key());
    const [raised] = listGuarantees(now, actor("suresh.b"), {}).limits.banks;
    assert.deepEqual([raised.limitPaise, raised.usedPaise, raised.word], [crore(40), crore(30.08), "FREE"]);
    // The older limit stays for its time.
    assert.equal(listLimits(now, actor("suresh.b"), { on: "2026-12-09" }).banks[0].limitPaise, crore(30));
    refuses(() => enterLimit(now, actor("suresh.b"), { bank: "SBI", limitPaise: 1, from: "2026-12-10", sanction: "x" }, key()), 409, /already/);
  });
  refuses(() => enterLimit(now, actor("lakshmi.v"), { bank: "SBI", limitPaise: 1, from: "2026-12-10", sanction: "x" }, key()), 403, /denied/);
});
test("a new guarantee goes to its own register, by the rules of that module", () => {
  inside(() => {
    const body = { holder: "CLIENT", direction: "GIVEN", projectId: bridge, kind: "RETENTION", number: "BG/26/77", bank: "SBI", amountPaise: crore(0.5), issuedOn: "2026-12-10", validTo: "2028-01-31", fileId: paper(bridge, "lakshmi.v") },
      { id } = enterGuarantee(now, actor("lakshmi.v"), body, key()),
      x = readGuarantee(now, actor("lakshmi.v"), id);
    assert.deepEqual([x.source, x.instrument, x.amountPaise], ["PROJ", "BG/26/77", crore(0.5)]);
    assert.equal(row("SELECT count(*) n FROM proj_guarantees WHERE number='BG/26/77'").n, 1);
    refuses(() => enterGuarantee(now, actor("lakshmi.v"), { ...body, fileId: paper(bridge, "lakshmi.v") }, key()), 409, /already/);
    // The right of Client billing counts there.
    refuses(() => enterGuarantee(now, accounts(), { ...body, number: "BG/26/78", fileId: paper(bridge) }, key()), 403, /denied/);
  });
  inside(() => {
    const order = row("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id,
      { id } = enterGuarantee(now, accounts(), { holder: "SUBCONTRACTOR", direction: "RECEIVED", projectId: lake, workOrderId: order, kind: "RETENTION", bank: "Canara Bank", number: "CB-7781", amountPaise: rupees(300000), validTo: "2027-10-31", fileId: paper() }, key()),
      x = readGuarantee(now, accounts(), id);
    assert.deepEqual([x.direction, x.instrument, x.about, x.copyMissing], ["RECEIVED", "•••• 7781", "WOP-0001", false]);
    refuses(() => enterGuarantee(now, accounts(), { holder: "SUBCONTRACTOR", direction: "RECEIVED", projectId: bridge, workOrderId: order, kind: "RETENTION", bank: "Canara Bank", number: "CB-7782", amountPaise: 1, validTo: "2027-10-31", fileId: paper(bridge) }, key()), 422, /guarantee/);
  });
});
test("a guarantee without another home: what is asked, and what is refused", () => {
  inside(() => {
    const save = (more) => enterGuarantee(now, accounts(), other(more), key()),
      x = readGuarantee(now, accounts(), save({ neededUntil: "2028-03-31" }).id);
    assert.match(x.number, /^GTE-\d{4}$/);
    assert.deepEqual([x.word, x.party, x.copyMissing, x.limits], ["EXTENSION", "TGSPDCL", false, undefined]);
    assert.equal(readGuarantee(now, accounts(), save({ coverPaise: rupees(450001) }).id).word, "SHORT");
    for (const [more, words] of [
      [{ fileId: null }, /Attach/],
      [{ amountPaise: 0 }, /amount/],
      [{ amountPaise: 10.5 }, /amount/],
      [{ validTo: "2026-12-01" }, /after its first day/],
      [{ issuedOn: "2026-12-19" }, /day of the guarantee/],
      [{ claimUntil: "2027-11-29" }, /claim/],
      [{ bank: "" }, /bank/],
      [{ party: "" }, /party/],
      [{ kind: "LC" }, /letter of credit/],
      [{ form: "DEMAND_DRAFT" }, /earnest money/],
      [{ holder: "SOMEBODY" }, /whose/],
      [{ partyCode: "NOBODY" }, /party/],
    ])
      refuses(() => save(more), 422, words);
    refuses(() => save({ fileId: paper(bridge) }), 422, /Attach/);
    const number = "BG-ONCE";
    save({ number });
    refuses(() => save({ number }), 409, /already/);
    // The earnest money of a bid in Tenders is entered there.
    const nit = row("SELECT nit_no n FROM tdr_tenders WHERE nit_no IS NOT NULL LIMIT 1").n;
    refuses(() => save({ kind: "EMD", form: "ONLINE", nitNo: nit }), 409, /Tenders/);
    // The credit that a supplier opens for us, and ours for a supplier.
    assert.equal(readGuarantee(now, accounts(), save({ kind: "LC", form: "LC", direction: "RECEIVED" }).id).direction, "RECEIVED");
  });
});
test("margin money is blocked and comes back, and the books say the same", () => {
  inside(() => {
    const { id } = lakePg(),
      before = [balance("150003"), balance("150002")],
      margin = money(id, { kind: "MARGIN", amountPaise: crore(0.74) });
    assert.equal(readGuarantee(now, accounts(), id).marginPaise, 0);
    refuses(() => act("naveen.k", "FIN_GUARANTEE_MONEY", margin.id), 403, /maker/);
    refuses(() => act("lakshmi.v", "FIN_GUARANTEE_MONEY", margin.id, "approve", now, false), 403, /code/i);
    approveMoney(margin.id);
    run();
    const x = readGuarantee(now, accounts(), id),
      m = x.entries.find((e) => e.id === margin.id);
    assert.equal(x.marginPaise, crore(0.74));
    assert.match(m.journal, /^JV\//);
    assert.deepEqual(entry(row("SELECT id FROM fin_journals WHERE number=?", m.journal).id).map(([a, side, n]) => [a, side, n]), [["150003", "Dr", crore(0.74)], [row("SELECT a.code FROM fin_bank_accounts b JOIN fin_accounts a ON a.id=b.account_id WHERE b.is_main=1").code, "Cr", crore(0.74)]]);
    assert.equal(balance("150003") - before[0], crore(0.74));
    refuses(() => money(id, { kind: "MARGIN_BACK", amountPaise: crore(0.75) }), 422, /not more/);
    const back = money(id, { kind: "MARGIN_BACK", amountPaise: crore(0.34) });
    // What waits for its approval is counted already.
    refuses(() => money(id, { kind: "MARGIN_BACK", amountPaise: crore(0.41) }), 422, /not more/);
    approveMoney(back.id);
    run();
    assert.equal(readGuarantee(now, accounts(), id).marginPaise, crore(0.4));
    assert.equal(balance("150003") - before[0], crore(0.4));
    assert.equal(listGuarantees(now, accounts(), {}).marginPaise, crore(0.4));
    const papers = moduleMatch(now, actor("lakshmi.v"), { month: "2026-12", module: "fin" }).rows.find((r) => r.module === "fin").list.filter((p) => p.label === "Margin money, commission and EMD");
    assert.deepEqual(papers.map((p) => [p.modulePaise, p.booksPaise]), [[crore(0.74), crore(0.74)], [crore(0.34), crore(0.34)]]);
  });
});
test("the commission is a cost paid in advance, and each month takes its days", () => {
  assert.deepEqual(commissionShares(100, "2026-12-16", "2027-02-15").map((x) => [x.month, x.days, x.paise]), [
    ["2026-12", 16, 26],
    ["2027-01", 31, 50],
    ["2027-02", 15, 24],
  ]);
  assert.deepEqual(commissionShares(999, "2026-12-05", "2026-12-05").map((x) => x.paise), [999]);
  for (const paise of [1, 7, 123456789]) assert.equal(commissionShares(paise, "2026-11-16", "2028-11-30").reduce((n, x) => n + x.paise, 0), paise);
  inside(() => {
    const { id } = bridgePg(),
      prepaid = balance("160004"),
      cost = balance("540002"),
      c = money(id, { kind: "COMMISSION", amountPaise: rupees(36500), on: "2026-10-01", firstDay: "2026-10-01", lastDay: "2027-09-30", rateBp: 125, fileId: paper(bridge) });
    approveMoney(c.id);
    run();
    assert.equal(balance("160004") - prepaid, rupees(36500));
    // The run of November takes October too, which no run has taken.
    const g = { projectId: bridge, month: "2026-11" };
    const { totalPaise } = runAccruals(now, accounts(), g),
      lines = listAccruals(now, actor("lakshmi.v"), { project: bridge, month: "2026-11" }).rows.filter((l) => l.kind === "SPREAD");
    assert.deepEqual(lines.map((l) => l.amountPaise).sort(), [rupees(3000), rupees(3100)]);
    confirmAccruals(now, actor("lakshmi.v"), { ...g, totalPaise });
    assert.equal(balance("540002") - cost, rupees(6100));
    assert.equal(balance("160004") - prepaid, rupees(30400));
    const e = readGuarantee(now, accounts(), id).entries.find((x) => x.id === c.id);
    assert.deepEqual([e.takenPaise, e.prepaidPaise, e.months.length, e.rateBp], [rupees(6100), rupees(30400), 12, 125]);
    // It is not taken twice.
    const january = at("2027-01-01");
    runAccruals(january, accounts(), { projectId: bridge, month: "2026-12" });
    assert.deepEqual(listAccruals(january, actor("lakshmi.v"), { project: bridge, month: "2026-12" }).rows.filter((l) => l.kind === "SPREAD").map((l) => l.amountPaise), [rupees(3100)]);
  });
});
test("a charge of Client billing is taken into the books once, without typing it again", () => {
  inside(() => {
    const { id, number } = lakePg(),
      source = row("SELECT * FROM proj_guarantees WHERE id=(SELECT source_id FROM fin_guarantees WHERE number=?)", number);
    completeGuarantee(now, { actor: actor("lakshmi.v"), params: { id: source.id }, body: { version: source.version, bank: "SBI", issuedOn: "2025-01-15" } }, key());
    recordCharge(now, { actor: actor("lakshmi.v"), params: { id: source.id }, body: { amountPaise: rupees(185000), on: "2026-12-04", bankRef: "SBI/COM/1" } }, key());
    const [c] = readGuarantee(now, accounts(), id).charges,
      m = enterMoney(now, accounts(), id, { kind: "COMMISSION", chargeId: c.id, amountPaise: 1, bankAccountId: main(), firstDay: "2026-12-01", lastDay: "2027-11-30", fileId: paper() }, key()),
      x = readGuarantee(now, accounts(), id),
      e = x.entries.find((y) => y.id === m.id);
    assert.deepEqual([e.amountPaise, e.on, e.bankRef, x.charges.length], [rupees(185000), "2026-12-04", "SBI/COM/1", 0]);
    refuses(() => enterMoney(now, accounts(), id, { kind: "COMMISSION", chargeId: c.id, bankAccountId: main(), fileId: paper() }, key()), 409, /already/);
  });
});
test("earnest money: paid, refunded, forfeited or kept as a deposit", () => {
  inside(() => {
    const held = balance("120002"),
      { id } = enterGuarantee(now, accounts(), other({ projectId: "", kind: "EMD", form: "ONLINE", party: "PWD Nellore", about: "Road work, Nellore", bank: null, validTo: null, amountPaise: rupees(200000), issuedOn: "2026-12-10", bankAccountId: main(), bankRef: "UTR-EMD-1" }), key()),
      paid = readGuarantee(now, accounts(), id);
    assert.deepEqual([paid.word, paid.projectId, paid.entries[0].kind, paid.entries[0].state], ["PAYING", null, "EMD_PAID", "IN_APPROVAL"]);
    refuses(() => money(id, { kind: "EMD_BACK", amountPaise: rupees(200000) }), 409, /not approved/);
    approveMoney(paid.entries[0].id);
    run();
    assert.equal(balance("120002") - held, rupees(200000));
    assert.equal(readGuarantee(now, accounts(), id).word, "HELD");
    actOnGuarantee(now, accounts(), id, "over", { version: row("SELECT version v FROM fin_guarantees WHERE id=?", id).v, on: "2026-12-15", reason: "Another bidder won" }, key());
    assert.equal(readGuarantee(now, accounts(), id).word, "TO_RETURN");
    refuses(() => money(id, { kind: "EMD_BACK", amountPaise: rupees(200001) }), 422, /not more/);
    // A part is forfeited, and the rest comes back.
    const part = enterMoney(now, accounts(), id, { kind: "EMD_FORFEITED", amountPaise: rupees(50000), on: "2026-12-16", fileId: paper() }, key());
    approveMoney(part.id);
    assert.deepEqual([readGuarantee(now, accounts(), id).word, readGuarantee(now, accounts(), id).emdLeftPaise], ["TO_RETURN", rupees(150000)]);
    approveMoney(money(id, { kind: "EMD_BACK", amountPaise: rupees(150000), on: "2026-12-17" }).id);
    run();
    const end = readGuarantee(now, accounts(), id);
    assert.deepEqual([end.word, end.endedOn, end.emdLeftPaise, end.can.money], ["RETURNED", "2026-12-17", 0, []]);
    assert.equal(balance("120002"), held);
    refuses(() => money(id, { kind: "EMD_BACK", amountPaise: 1 }), 409, /settled/);
    assert.equal(listGuarantees(now, accounts(), { view: "EMD", ended: "true" }).rows.some((x) => x.id === id), true);
    // A security deposit needs a party of the master.
    const second = enterGuarantee(now, accounts(), other({ kind: "EMD", form: "ONLINE", bank: null, validTo: null, bankAccountId: main(), bankRef: "UTR-EMD-2" }), key());
    approveMoney(readGuarantee(now, accounts(), second.id).entries[0].id);
    refuses(() => enterMoney(now, accounts(), second.id, { kind: "EMD_TO_SECURITY", amountPaise: 1, on: "2026-12-16", fileId: paper() }, key()), 422, /partner master/);
  });
});
test("the earnest money of a tender ends on the tender, and its money goes by the events of Tenders", () => {
  inside(() => {
    const t = row("SELECT e.* FROM tdr_emd e WHERE e.reference='EMD-0027'");
    db.prepare("UPDATE tdr_emd SET form='ONLINE',valid_to=NULL WHERE id=?").run(t.id);
    db.prepare("UPDATE tdr_tenders SET stage='LOST' WHERE id=?").run(t.tender_id);
    const x = of("EMD-0027");
    assert.deepEqual([x.word, x.source], ["TO_RETURN", "TENDER"]);
    const m = money(x.id, { kind: "EMD_BACK", amountPaise: t.amount_paise });
    approveMoney(m.id);
    assert.deepEqual({ ...row("SELECT outcome,outcome_on FROM tdr_emd WHERE id=?", t.id) }, { outcome: "REFUNDED", outcome_on: "2026-12-15" });
    const held = balance("120002");
    run();
    assert.equal(balance("120002") - held, -t.amount_paise);
    assert.equal(row("SELECT event_name n FROM core_posting_queue WHERE doc_id=?", m.id).n, "bd.post.emd_refunded");
    assert.equal(of("EMD-0027").word, "RETURNED");
  });
  // The commission for the guarantee of a tender is a cost of the head office, month by month.
  inside(() => {
    const { id } = of("EMD-0027"),
      before = [balance("160004"), balance("540002")],
      c = money(id, { kind: "COMMISSION", amountPaise: rupees(9700), on: "2026-11-24" });
    approveMoney(c.id);
    run();
    assert.equal(row("SELECT event_name n FROM core_posting_queue WHERE doc_id=?", c.id).n, "fin.guarantee.commission_paid");
    assert.equal(balance("160004") - before[0], rupees(9700));
    const { totalPaise } = runAccruals(now, accounts(), { projectId: lake, month: "2026-11" });
    confirmAccruals(now, actor("lakshmi.v"), { projectId: lake, month: "2026-11", totalPaise });
    assert.equal(balance("540002") - before[1], rupees(700));
  });
});
test("money on a client guarantee holds it against a new wording of the terms", () => {
  inside(() => {
    const { id } = bridgePg(),
      source = () => row("SELECT source s FROM proj_guarantees WHERE id=(SELECT source_id FROM fin_guarantees WHERE id=?)", id).s;
    assert.equal(source(), "TERMS");
    money(id, { kind: "MARGIN", amountPaise: 100, fileId: paper(bridge) });
    assert.equal(source(), "REGISTER");
  });
});
test("a letter: drafted, approved by the CFO, sent by a person, and its answer changes the guarantee", () => {
  inside(() => {
    const { id } = enterGuarantee(now, accounts(), other(), key()),
      l = draftLetter(now, accounts(), id, { kind: "EXTEND", until: "2028-05-31", note: "The connection is needed longer." }, key());
    refuses(() => draftLetter(now, accounts(), id, { kind: "EXTEND", until: "2028-05-31" }, key()), 409, /on its way/);
    refuses(() => draftLetter(now, accounts(), id, { kind: "RETURN" }, key()), 422, /does not fit/);
    let x = readGuarantee(now, accounts(), id);
    assert.match(x.letters[0].text.subject, /^Extension of bank guarantee BG-/);
    assert.equal(x.letters[0].text.to.name, "The Branch Manager, SBI");
    changeLetter(now, accounts(), l.id, { version: x.letters[0].version, until: "2028-06-30" });
    refuses(() => letterSent(now, accounts(), l.id, { on: "2026-12-18", letterNo: "CLS/1" }), 409, /not approved/);
    submitLetter(now, accounts(), l.id, {}, key());
    act("suresh.b", "FIN_BANK_LETTER", l.id, "return");
    assert.equal(readGuarantee(now, accounts(), id).letters[0].sentBack, "Checked the paper");
    submitLetter(now, accounts(), l.id, {}, key());
    act("suresh.b", "FIN_BANK_LETTER", l.id);
    const queue = row("SELECT count(*) n FROM wf_outbox").n;
    letterSent(now, accounts(), l.id, { on: "2026-12-18", letterNo: "CLS/ACC/118" });
    assert.equal(row("SELECT count(*) n FROM wf_outbox").n, queue, "nothing leaves the ERP");
    const answer = (b) => letterAnswer(now, accounts(), l.id, { on: "2026-12-18", letterNo: "SBI/9", fileId: paper(), ...b }, key());
    refuses(() => answer({ validTo: "2027-11-30" }), 422, /after the old one/);
    refuses(() => answer({ validTo: "2028-06-30", fileId: null }), 422, /Attach/);
    answer({ validTo: "2028-06-30" });
    x = readGuarantee(now, accounts(), id);
    assert.deepEqual([x.validTo, x.letters[0].state, x.history.map((h) => h.what)], ["2028-06-30", "CLOSED", ["Letter sent", "Answer received", "Issued"]]);
    actOnGuarantee(now, accounts(), id, "over", { version: row("SELECT version v FROM fin_guarantees WHERE id=?", id).v, on: "2026-12-18", reason: "The connection was given up" }, key());
    const r = draftLetter(now, accounts(), id, { kind: "RETURN" }, key());
    withdrawLetter(now, accounts(), r.id, {}, key());
    const again = draftLetter(now, accounts(), id, { kind: "RETURN" }, key());
    submitLetter(now, accounts(), again.id, {}, key());
    act("suresh.b", "FIN_BANK_LETTER", again.id);
    letterSent(now, accounts(), again.id, { on: "2026-12-18", letterNo: "CLS/ACC/119" });
    const used = () => listLimits(now, actor("suresh.b")).banks[0].usedPaise,
      before = used();
    letterAnswer(now, accounts(), again.id, { on: "2026-12-18", letterNo: "TG/4", fileId: paper() }, key());
    assert.equal(readGuarantee(now, accounts(), id).word, "RETURNED");
    assert.equal(before - used(), rupees(450000), "the limit is free again");
  });
});
test("the letter of a client guarantee is the one of Client billing, and its answer shows here", () => {
  inside(() => {
    const { id } = bridgePg(),
      l = draftLetter(now, actor("lakshmi.v"), id, { kind: "EXTEND" }, key());
    assert.match(l.link, /^\/bill\/guarantees\?project=NH44-B&id=/);
    assert.equal(row("SELECT count(*) n FROM fin_guarantee_letters WHERE guarantee_id=?", id).n, 0);
    const ask = (who, body = {}) => ({ actor: actor(who), params: { id: l.id }, body });
    submitRequest(now, ask("harish.n"), key());
    act("venkat.s", "BILL_GUARANTEE", l.id);
    recordSent(now, ask("venkat.s", { on: "2026-12-18", letterNo: "CLS/88" }));
    recordAnswer(now, ask("harish.n", { on: "2026-12-18", letterNo: "SBI/12", validTo: "2031-12-31", fileId: paper(bridge, "harish.n") }), key());
    const x = readGuarantee(now, actor("lakshmi.v"), id);
    assert.deepEqual([x.validTo, x.word, x.requests.length], ["2031-12-31", "VALID", 1]);
  });
});
test("a guarantee that we hold: extended by the bank of the party, and handed back when its advance is over", () => {
  inside(() => {
    const [{ id }] = rows("RECEIVED"),
      go = (kind, body, answer) => {
        const l = draftLetter(now, accounts(), id, { kind, ...body }, key());
        submitLetter(now, accounts(), l.id, {}, key());
        act("suresh.b", "FIN_BANK_LETTER", l.id);
        letterSent(now, accounts(), l.id, { on: "2026-12-18", letterNo: "CLS/1" });
        return letterAnswer(now, accounts(), l.id, { on: "2026-12-18", letterNo: "X/1", fileId: paper(), ...answer }, key());
      };
    go("EXTEND", { until: "2027-09-30" }, { validTo: "2027-09-30" });
    assert.equal(row("SELECT valid_to v FROM ctr_sub_guarantees WHERE last_four='4471'").v, "2027-09-30");
    assert.equal(row("SELECT guarantee_to v FROM ctr_work_orders WHERE reference='WOP-0001'").v, "2027-09-30");
    refuses(() => draftLetter(now, accounts(), id, { kind: "HANDBACK" }, key()), 422, /does not fit/);
    db.prepare("UPDATE ctr_work_orders SET advance_recovered_paise=advance_paid_paise WHERE reference='WOP-0001'").run();
    assert.equal(readGuarantee(now, accounts(), id).word, "TO_RETURN");
    go("HANDBACK");
    assert.equal(row("SELECT returned_on v FROM ctr_sub_guarantees WHERE last_four='4471'").v, "2026-12-18");
    assert.equal(readGuarantee(now, accounts(), id).word, "RETURNED");
  });
});
test("a claim stands until it is closed", () => {
  inside(() => {
    const { id } = lakePg(),
      version = () => row("SELECT version v FROM fin_guarantees WHERE id=?", id).v,
      claim = (b) => actOnGuarantee(now, accounts(), id, "claim", { version: version(), on: "2026-12-17", amountPaise: crore(1), reason: "Delay of block B", fileId: paper(), ...b }, key());
    refuses(() => claim({ amountPaise: crore(8) }), 422, /not more/);
    refuses(() => claim({ fileId: null }), 422, /Attach/);
    claim();
    assert.equal(readGuarantee(now, accounts(), id).word, "CLAIM");
    refuses(() => claim(), 409, /open already/);
    refuses(() => actOnGuarantee(now, accounts(), id, "claim-end", { version: version() - 1, on: "2026-12-18", reason: "Taken back" }, key()), 409, /changed/);
    actOnGuarantee(now, accounts(), id, "claim-end", { version: version(), on: "2026-12-18", reason: "The client took it back" }, key());
    assert.equal(readGuarantee(now, accounts(), id).word, "VALID");
  });
});
test("an entry that came back is put right by its maker, and one bank reference counts once", () => {
  inside(() => {
    const { id } = lakePg(),
      m = money(id, { kind: "MARGIN", amountPaise: 500, bankRef: "ONE" });
    refuses(() => money(id, { kind: "MARGIN", amountPaise: 500, bankRef: "ONE" }), 409, /already/);
    act("lakshmi.v", "FIN_GUARANTEE_MONEY", m.id, "return");
    const back = () => readGuarantee(now, accounts(), id).entries.find((e) => e.id === m.id);
    assert.deepEqual([back().state, back().sentBack], ["DRAFT", "Checked the paper"]);
    const body = { version: back().version, amountPaise: 700, on: "2026-12-15", bankAccountId: main(), bankRef: "ONE" };
    refuses(() => changeMoney(now, actor("lakshmi.v"), m.id, body, key()), 403, /maker/);
    changeMoney(now, accounts(), m.id, body, key());
    assert.equal(row("SELECT amount a FROM wf_instances WHERE doc_id=?", m.id).a, 700);
    act("lakshmi.v", "FIN_GUARANTEE_MONEY", m.id, "return");
    withdrawMoney(now, accounts(), m.id, {}, key());
    assert.equal(readGuarantee(now, accounts(), id).entries.some((e) => e.id === m.id), false);
    // The Accounts Manager who made an entry does not approve it: the CFO does.
    const own = money(id, { kind: "MARGIN", amountPaise: 900, bankRef: "TWO" }, "lakshmi.v");
    act("suresh.b", "FIN_GUARANTEE_MONEY", own.id);
    assert.equal(readGuarantee(now, accounts(), id).marginPaise, 900);
  });
});
test("the alerts come 90, 60, 30 and 7 days before the end, once each, and leave when it is settled", () => {
  inside(() => {
    const { id } = enterGuarantee(now, accounts(), other({ validTo: "2027-05-31" }), key()),
      mine = (who = "naveen.k") => all("SELECT id,due,completed_at done FROM ui_work_items WHERE user_id=(SELECT id FROM iam_users WHERE login=?) AND id LIKE '%' || ? || '%' ORDER BY id", who, id),
      on = (day) => (reviewGuarantees(at(day), "CLS"), mine().filter((x) => !x.done).map((x) => x.id.split("-").at(-1)));
    assert.deepEqual(on("2027-03-01"), [], "91 days");
    assert.deepEqual(on("2027-03-02"), ["d90"]);
    assert.deepEqual(on("2027-03-02"), ["d90"]);
    assert.deepEqual(on("2027-04-01"), ["d60"]);
    assert.deepEqual(on("2027-05-01"), ["d30"]);
    assert.deepEqual(on("2027-05-24"), ["d7"]);
    assert.deepEqual(on("2027-06-01"), ["d0"]);
    assert.equal(mine("suresh.b").length, 5, "the CFO hears the same");
    db.prepare("UPDATE fin_guarantees SET valid_to='2029-01-31' WHERE id=?").run(id);
    assert.deepEqual(on("2027-06-01"), []);
    // Extended, it is told again before its new end.
    assert.deepEqual(on("2028-11-02"), ["d90"]);
  });
  inside(() => {
    reviewGuarantees(now, "CLS");
    const pg = bridgePg().id;
    assert.deepEqual(
      all("SELECT u.login FROM ui_work_items w JOIN iam_users u ON u.id=w.user_id WHERE w.id LIKE '%' || ? || '%-extension' ORDER BY u.login", pg).map((x) => x.login),
      ["naveen.k", "suresh.b", "venkat.s"],
    );
  });
});
test("the routes answer, and a person without the right gets 403", async () => {
  const accountsOf = await login("naveen.k"),
    site = await login("kiran.j");
  const list = await accountsOf("fin/guarantees?view=GIVEN");
  assert.equal(list.rows.length, 5);
  assert.equal((await accountsOf("fin/guarantees/limits")).banks[0].bank, "SBI");
  assert.ok((await accountsOf("fin/guarantees/choices")).accounts.length);
  const one = await accountsOf("fin/guarantees/" + list.rows[0].id);
  assert.equal(one.amountPaise, list.rows[0].amountPaise);
  await accountsOf("fin/guarantees/none", "GET", undefined, 404);
  await accountsOf("fin/guarantees", "POST", { holder: "OTHER" }, 422);
  await accountsOf("fin/guarantees/limits", "POST", { bank: "X" }, 403);
  for (const path of ["fin/guarantees", "fin/guarantees/limits", "fin/guarantees/choices", "fin/guarantees/" + one.id]) await site(path, "GET", undefined, 403);
  await site("fin/guarantees", "POST", other({ fileId: null }), 403);
  // The same request twice is one letter.
  const letter = of("EMD-0004"),
    k = crypto.randomUUID(),
    first = await accountsOf(`fin/guarantees/${letter.id}/letters`, "POST", { kind: "RETURN" }, 201, k);
  assert.deepEqual(await accountsOf(`fin/guarantees/${letter.id}/letters`, "POST", { kind: "RETURN" }, 201, k), first);
  const pdf = await accountsOf(`fin/guarantee-letters/${first.id}/print`);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  await site(`fin/guarantee-letters/${first.id}/print`, "GET", undefined, 403);
});
test("one project only: its rows, and no limit of the company", () => {
  inside(() => {
    const one = { ...accounts(), roles: [{ code: "ACC", projectId: lake }] },
      list = listGuarantees(now, one, {});
    assert.deepEqual([...new Set(list.rows.map((x) => x.projectId))], [lake]);
    assert.equal(list.limits, null);
    refuses(() => listLimits(now, one), 403, /whole company/);
    refuses(() => readGuarantee(now, one, bridgePg().id), 403, /denied/);
    refuses(() => listGuarantees(now, one, { projectId: bridge }), 403, /denied/);
    refuses(() => money(bridgePg().id, { kind: "MARGIN", amountPaise: 1 }, "naveen.k", { ...now }) && enterMoney(now, one, bridgePg().id, { kind: "MARGIN", amountPaise: 1 }, key()), 422, /Attach|denied/);
    refuses(() => enterMoney(now, one, bridgePg().id, { kind: "MARGIN", amountPaise: 1 }, key()), 403, /denied/);
    assert.equal(guaranteeChoices(now, one).projects.length, 1);
  });
  assert.equal(today(now), "2026-12-18");
});
test("a letter prints", async () => {
  const x = of("EMD-0004"),
    l = x.letters[0];
  const paper = await printLetter(now, accounts(), l.id, {});
  assert.ok(paper.bytes ?? paper.body ?? paper);
});
