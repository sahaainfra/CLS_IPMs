import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { inside, key, moment, refuses as refused, row } from "./helpers/receipts.js";
import { openBooks, sent } from "./helpers/books.js";
import { gstStory, november26 } from "./helpers/gstStory.js";
import { postWaiting } from "../src/server/modules/fin/engine.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { inStatement } from "../src/server/modules/fin/apTax.js";
import { createChange } from "../src/server/modules/fin/changes.js";
import { billChoices } from "../src/server/modules/fin/apChoices.js";
import { createBill, readBillPage } from "../src/server/modules/fin/ap.js";
import {
  acceptTds,
  askOverride,
  giveBackCommon,
  inStatementByHand,
  itcLines,
  markInStatement,
  outOfStatement,
  reverseCharge,
  runUnpaid,
} from "../src/server/modules/fin/gst/moves.js";
import {
  cancelChallan,
  challanPaid,
  confirmMonth,
  prepareChallan,
} from "../src/server/modules/fin/gst/months.js";
import { missingRules, ruleOn } from "../src/server/modules/fin/gst/rules.js";
import { interestOf, setOff } from "../src/server/modules/fin/gst/setOff.js";
import {
  ledgers,
  registerOutputRates,
  working,
} from "../src/server/modules/fin/gst/working.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { saveBank } from "../src/server/modules/mdm/partnerMaster.js";
import { sealNumber } from "../src/server/modules/fin/kinds.js";
import { balanceOf, writeJournal } from "../src/server/modules/fin/journals.js";
import { seedGst } from "../seeds/demo/gst.js";
import { toPay } from "../src/server/modules/fin/payments.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { creditType, readOrder } from "../src/shared/gstLedgers.js";
import { changeType } from "../src/shared/finance.js";
const south = "36AAKCC4821M1Z3",
  coast = "37AAKCC4821M1Z1",
  lake = "LVR-A",
  road = "NH44-B",
  naveen = "naveen.k",
  lakshmi = "lakshmi.v",
  suresh = "suresh.b",
  system = { companyId: "CLS", userId: "system" },
  november = "2026-11",
  transferIgst = 4356000,
  order = "IGST>IGST, IGST>CGST+SGST, CGST>CGST, CGST>IGST, SGST>SGST, SGST>IGST";
const refuses = (run, status, words = /./) => refused(run, status, words);
const on = (at) => withFinance(moment(at)),
  december = on("2026-12-18T06:00Z"),
  s = store(december, system);
// ---------- steps ----------
const act = (deps, who, docType, docId, action = "approve") => {
  const f = workflow(deps),
    { taskId } = f.protocol(actor(who), { docType, docId });
  return f.transition(actor(who), taskId, "act", { action, comment: "Checked the paper" }, key());
};
const rule = (code, value, from = "2026-04-01", deps = december) => {
  const change = createChange(
    deps,
    actor(naveen),
    {
      title: "Rule of GST",
      reason: "Values of the test, confirm with the tax adviser",
      items: [{ kind: "GST_RULE", key: code, values: { value, effectiveFrom: from, state: "ACTIVE" } }],
    },
    key(),
  );
  act(deps, lakshmi, changeType, change.id);
  act(deps, suresh, changeType, change.id);
};
function open() {
  openBooks();
  for (const [code, value] of [
    ["DUE_DAY", "20"],
    ["SETOFF_ORDER", order],
    ["INTEREST_BP", "1800"],
    ["UNPAID_DAYS", "180"],
    ["RCM_HEADS", "TRANSPORT,LEGAL"],
  ])
    rule(code, value);
}
const post = (deps = december) => {
  postWaiting(deps, system);
  // Nothing of this page waits with a fault.
  assert.deepEqual(
    db.prepare("SELECT event_name,reason,facts FROM fin_posting_log WHERE result='FAILED' AND event_name LIKE 'fin.gst%'").all(),
    [],
  );
};
const { bill, output, accountId } = gstStory({ db, deps: december });
let n = 0;
const read = (gstin = south, month = november, who = naveen, deps = december) =>
    working(deps, actor(who), { gstin, month }),
  lines = (q = {}, deps = december) => itcLines(deps, actor(naveen), { gstin: south, month: november, ...q }),
  book = (gstin = south, month = november, deps = december) => ledgers(deps, actor(naveen), { gstin, month }),
  statement = (ids, month = november, gstin = south, deps = december) =>
    inStatementByHand(deps, actor(naveen), { gstin, month, papers: ids });
// November of the prompt, with two of its bills in GSTR-2B.
function story() {
  open();
  const made = november26({ bill, output });
  post();
  statement([made.good]);
  statement([made.there], november, coast);
  return made;
}
// ---------- the arithmetic ----------
test("The credit pays the output in the order of the rule, and no cash goes out while credit is left", () => {
  const steps = readOrder(order);
  assert.deepEqual(steps[1], { from: "igst", to: ["cgst", "sgst"] });
  for (const wrong of ["", "IGST", "CGST>SGST", "IGST>IGST, IGST>IGST", "VAT>CGST", "IGST>CGST>SGST"])
    assert.equal(readOrder(wrong), null, wrong);
  const a = setOff({ cgst: 100, sgst: 100, igst: 30 }, { cgst: 50, sgst: 0, igst: 180 }, steps);
  assert.deepEqual(a.owed, { cgst: 0, sgst: 0, igst: 0 });
  assert.deepEqual(a.left, { cgst: 0, sgst: 0, igst: 0 });
  assert.equal(a.uses.reduce((k, u) => k + u.paise, 0), 230);
  // CGST that is left over pays IGST and never SGST.
  const b = setOff({ cgst: 10, sgst: 40, igst: 25 }, { cgst: 30, sgst: 0, igst: 0 }, steps);
  assert.deepEqual([b.owed, b.left], [{ cgst: 0, sgst: 40, igst: 5 }, { cgst: 0, sgst: 0, igst: 0 }]);
  // ₹1,00,000.00 for 10 days at 18 %: ₹493.15.
  assert.equal(interestOf(10000000, 1800, 10), 49315);
  assert.equal(interestOf(10000000, 1800, 0), 0);
});
test("November of the prompt: Telangana pays ₹24,97,890.00 with the reverse charge, both pay ₹40,21,440.00", () =>
  inside(() => {
    story();
    const d = read();
    assert.deepEqual(
      [d.tiles.outputPaise, d.tiles.eligiblePaise, d.tiles.heldPaise, d.tiles.blockedPaise, d.tiles.reversePaise, d.tiles.cashPaise],
      [729540000, 486231000, 64350000, 2640000, 6480000, 249789000],
    );
    assert.deepEqual([d.tiles.heldPapers, d.tiles.blockedHeads], [["GCA/1187"], ["FOOD"]]);
    assert.deepEqual([d.due.on, d.due.daysLeft, d.due.lateDays], ["2026-12-20", 2, 0]);
    const at = Object.fromEntries(d.rows.map((r) => [r.key, r]));
    // The rows add up to the cash, and each head to its total.
    assert.equal(at.output.total + at.late.total + at.short.total - at.creditUsed.total, at.tax.total);
    assert.equal(at.tax.total + at.reverse.total - at.fromLedger.total, at.pay.total);
    for (const r of d.rows) assert.equal(r.cgst + r.sgst + r.igst, r.total, r.key);
    const other = d.all.find((x) => x.gstin === coast);
    assert.deepEqual([other.outputPaise, other.eligiblePaise, other.cashPaise], [464400000, 312045000, 152355000]);
    assert.deepEqual(other.outputPapers, ["TI/26-27/0042"]);
    assert.equal(d.all.reduce((k, x) => k + x.cashPaise, 0), 402144000);
    // The same figures from the lines of the journals, to the paisa.
    const ledger = (code) =>
      -row(
        "SELECT sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id WHERE a.code=? AND l.gstin=? AND j.posting_date BETWEEN '2026-11-01' AND '2026-11-30'",
        code,
        south,
      ).n;
    assert.equal(ledger("240007") + ledger("240008"), d.tiles.outputPaise);
    assert.equal(ledger("240017"), d.tiles.reversePaise);
    assert.ok(book().books.equal);
  }));
test("The lines of the credit by word add up to the tiles, and the pages and the search keep the sum", () =>
  inside(() => {
    const { good, held } = story(),
      d = lines(),
      w = read().tiles;
    assert.deepEqual(
      [d.words.ELIGIBLE, d.words.HELD, d.words.BLOCKED],
      [
        { count: 2, totalPaise: w.eligiblePaise },
        { count: 1, totalPaise: w.heldPaise },
        { count: 1, totalPaise: w.blockedPaise },
      ],
    );
    assert.equal(d.rows.find((x) => x.id === good).why, "In GSTR-2B");
    assert.equal(d.rows.find((x) => x.id === held).why, "Not in GSTR-2B");
    assert.deepEqual(lines({ word: "HELD" }).rows.map((x) => x.invoiceNo), ["GCA/1187"]);
    assert.deepEqual(lines({ search: "mess" }).rows.map((x) => x.word), ["BLOCKED"]);
    // A month before has none of them.
    assert.equal(lines({ month: "2026-10" }).count, 0);
  }));
test("The GST of staff food is a cost and no credit", () =>
  inside(() => {
    const { food } = story();
    assert.equal(
      row("SELECT count(*) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE j.source_id=? AND a.code LIKE '16%'", food).n,
      0,
    );
    const made = billChoices(december, actor(naveen), { projectId: lake });
    assert.deepEqual(
      made.heads.filter((h) => h.blocked).map((h) => h.key),
      ["FOOD", "VEHICLE", "OWN_WORKS", "PERSONAL"],
    );
  }));
test("A credit is held until its invoice is in GSTR-2B, and counts from that month", () =>
  inside(() => {
    const { held } = story();
    refuses(() => statement([held], "2027-01"), 422);
    assert.equal(statement([held], "2026-12").marked, 1);
    // November stays as it was; December takes the credit.
    assert.equal(read().tiles.heldPaise, 64350000);
    assert.equal(read(south, "2026-12").tiles.eligiblePaise, 64350000);
    // What is held in December is the IGST of a transfer of the demo.
    assert.equal(read(south, "2026-12").tiles.heldPaise, transferIgst);
    assert.equal(inStatement(s, { id: held }), true);
    // The payment does not keep its GST back any more.
    const due = toPay(december, actor(naveen), { projectId: lake }).rows.find((r) => r.no === "GCA/1187");
    assert.equal(due.keptPaise, 0);
    refuses(() => statement([held], "2026-12"), 409);
    // A wrong mark is taken back while its month is open, and can be set again.
    outOfStatement(december, actor(naveen), { gstin: south, paper: held });
    assert.equal(read(south, "2026-12").tiles.heldPaise, 64350000 + transferIgst);
    refuses(() => outOfStatement(december, actor(naveen), { gstin: south, paper: held }), 409, /not marked/);
    statement([held], "2026-12");
    // The next step says it again: nothing is written twice.
    const r = { gstin: south, projects: [lake] };
    assert.equal(atomic(db, () => markInStatement(december, actor(naveen), r, "2026-12", [{ type: "FIN_AP_DIRECT", id: held }])), 0);
  }));
test("A credit that is not in GSTR-2B is claimed with a reason, after the Accounts Manager and the CFO", () =>
  inside(() => {
    const { held, good } = story(),
      body = { gstin: south, month: november, paper: held, reason: "The supplier filed late, the proof is attached" };
    refuses(() => askOverride(december, actor(naveen), { ...body, reason: "late" }, key()), 422);
    refuses(() => askOverride(december, actor(naveen), { ...body, paper: good }, key()), 409);
    const m = askOverride(december, actor(naveen), body, key());
    assert.equal(read().tiles.heldPaise, 64350000);
    assert.equal(lines({ word: "HELD" }).rows[0].why, "Exception waits for approval");
    refuses(() => askOverride(december, actor(naveen), body, key()), 409);
    act(december, lakshmi, creditType, m.id);
    assert.equal(lines().asked[0].state, "SUBMITTED");
    act(december, suresh, creditType, m.id);
    const d = read();
    assert.deepEqual([d.tiles.heldPaise, d.tiles.eligiblePaise], [0, 550581000]);
    assert.equal(d.tiles.cashPaise, 249789000 - 64350000);
  }));
test("What is not paid in 180 days goes back by its unpaid part, and is claimed again with the payment", () =>
  inside(() => {
    open();
    const id = bill({ no: "SKA/5", day: "2026-05-20", taxable: 10000000, cgst: 900000, sgst: 900000 }),
      may = "2026-05",
      oct = "2026-10";
    post();
    statement([id], may);
    // 20 May and 180 days: 16 November. October still counts it.
    refuses(() => runUnpaid(december, actor(naveen), { gstin: south, month: oct }), 409);
    assert.deepEqual(lines().unpaid, { reversed: 1, reclaimed: 0, totalPaise: 1800000, days: 180 });
    runUnpaid(december, actor(naveen), { gstin: south, month: november });
    post();
    assert.equal(lines().words.REVERSED.totalPaise, 1800000);
    assert.equal(book().credit.find((r) => r.key === "closing").total, 0);
    assert.deepEqual([balanceOf(s, "160015"), balanceOf(s, "160005")], [1800000, 0]);
    assert.ok(book().books.equal);
    // A second run finds nothing.
    refuses(() => runUnpaid(december, actor(naveen), { gstin: south, month: november }), 409);
    // Half of the bill is paid in December: half of the credit comes again.
    pay(id, 5900000, "2026-12-10");
    assert.deepEqual(lines({ month: "2026-12" }).unpaid, { reversed: 0, reclaimed: 1, totalPaise: -900000, days: 180 });
    runUnpaid(december, actor(naveen), { gstin: south, month: "2026-12" });
    pay(id, 5900000, "2026-12-12");
    runUnpaid(december, actor(naveen), { gstin: south, month: "2026-12" });
    post();
    assert.deepEqual(lines({ month: "2026-12" }).words.RECLAIMED, { count: 2, totalPaise: 1800000 });
    assert.equal(balanceOf(s, "160015"), 0);
    assert.ok(book(south, "2026-12").books.equal);
  }));
// A run that was released and paid this bill on a day.
function pay(billId, paise, day) {
  const deps = withFinance(moment(day + "T06:00Z")),
    own = store(deps, actor(lakshmi)),
    runId = own.save("fin_pay_runs", {
      project_id: lake,
      number: "PRP/T/" + ++n,
      projects: JSON.stringify([lake]),
      state: "RELEASED",
      pay_on: day,
      due_to: day,
      limit_paise: 1000000000,
      bank_account_id: row("SELECT id FROM fin_bank_accounts WHERE company_id='CLS' ORDER BY code LIMIT 1").id,
      mode: "BANK",
      proposed_at: day + "T06:00:00.000Z",
      released_by: "CLS:" + lakshmi,
      released_on: day,
    });
  own.save("fin_pay_lines", {
    project_id: lake,
    run_id: runId,
    position: 1,
    number: "PAY/T/" + ++n,
    source: "FIN_AP_BILL",
    source_id: billId,
    source_no: "SKA/5",
    partner_code: "SKA",
    partner_name: "Sai Krishna Aggregates",
    priority: "DUE",
    settled_paise: paise,
    paid_paise: paise,
    partner_bank_id: bankOf(),
    ifsc: "SBIN0000001",
    last4: "0001",
    state: "PAID",
  });
}
const bankOf = () =>
  atomic(db, () =>
    saveBank(
      { deps: december, s: store(december, actor(lakshmi)), actor: actor(lakshmi) },
      "SKA",
      {
        action: "ADD",
        primary: true,
        holder: "Payee SKA",
        ifsc: "HDFC0DEMO01",
        bank: "HDFC Bank",
        branch: "Main",
        type: "CURRENT",
        sealed: sealNumber(december, "00000990" + ++n),
        last4: ("0990" + n).slice(-4),
        check: { state: "NAME_MATCHES", name: "Payee SKA", by: "CLS:" + lakshmi, on: "2026-04-05" },
      },
      { reference: "T" + n, day: "2026-04-05", projectId: lake, source: "TEST" },
    ),
  );
test("A month is confirmed once, in its order, and its figures stay as they are", () =>
  inside(() => {
    const { good } = story();
    refuses(() => confirmMonth(december, actor(naveen), { gstin: south, month: november, cashPaise: 249789000 }), 403);
    refuses(() => confirmMonth(december, actor(lakshmi), { gstin: south, month: november, cashPaise: 1 }), 409, /figures changed/);
    refuses(() => confirmMonth(december, actor(lakshmi), { gstin: south, month: "2026-12", cashPaise: 0 }), 409, /not over/);
    confirmMonth(december, actor(lakshmi), { gstin: south, month: november, cashPaise: 249789000 });
    refuses(() => confirmMonth(december, actor(lakshmi), { gstin: south, month: november, cashPaise: 249789000 }), 409, /confirmed/);
    post();
    // The output that the credit paid is gone; what is left is the cash, and the held credit stays.
    const open = (code) => balanceOf(s, code);
    const left = (codes) =>
      codes.reduce((k, code) => k + row("SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code=? AND l.gstin=?", code, south).n, 0);
    assert.equal(left(["240007", "240008", "240009"]), -243309000);
    assert.equal(left(["240017"]), -6480000);
    assert.equal(left(["160005", "160006", "160007"]), 64350000 + transferIgst);
    assert.equal(open("160010"), 0);
    assert.ok(book().books.equal);
    refuses(() => outOfStatement(december, actor(naveen), { gstin: south, paper: good }), 409, /confirmed/);
    // A paper that comes late does not touch the month. It is in the next one.
    bill({ no: "LATE/1", day: "2026-11-30", taxable: 1000000, cgst: 90000, sgst: 90000, blocked: false });
    output({ no: "TI/LATE", day: "2026-11-30", cgst: 500000, sgst: 500000 });
    post();
    assert.equal(read().tiles.cashPaise, 249789000);
    const next = read(south, "2026-12");
    assert.equal(next.rows.find((r) => r.key === "late").total, 1000000);
    assert.equal(next.tiles.cashPaise, 1000000);
    assert.ok(book(south, "2026-12").books.equal);
    refuses(() => statement([row("SELECT id FROM fin_ap_bills WHERE invoice_no='LATE/1'").id]), 409, /confirmed/);
  }));
test("The challan pays what is left, by another person, with the interest of the days that it is late", () =>
  inside(() => {
    story();
    refuses(() => prepareChallan(december, actor(naveen), { gstin: south, month: november, payOn: "2026-12-18" }, key()), 409, /Confirm the month first/);
    confirmMonth(december, actor(suresh), { gstin: south, month: november, cashPaise: 249789000 });
    post();
    const first = prepareChallan(december, actor(naveen), { gstin: south, month: november, payOn: "2026-12-19", cpin: "26123600012345" }, key());
    assert.deepEqual([first.totalPaise, first.interestPaise], [249789000, 0]);
    refuses(() => prepareChallan(december, actor(naveen), { gstin: south, month: november, payOn: "2026-12-19" }, key()), 409, /waits already/);
    cancelChallan(december, actor(naveen), first.id, { version: first.version });
    // Ten days late: 18 % a year on ₹24,97,890.00 for 10 days, head by head.
    const c = prepareChallan(december, actor(naveen), { gstin: south, month: november, payOn: "2026-12-30", cpin: "26123600012346" }, key()),
      interest = [c.tax, c.reverse]
        .flatMap((x) => [x])
        .reduce((k, x) => ({ cgst: k.cgst + x.cgst, sgst: k.sgst + x.sgst, igst: k.igst + x.igst }), { cgst: 0, sgst: 0, igst: 0 });
    assert.equal(c.interestPaise, interestOf(interest.cgst, 1800, 10) + interestOf(interest.sgst, 1800, 10));
    assert.equal(c.totalPaise, 249789000 + c.interestPaise);
    assert.equal(c.reverse.cgst + c.reverse.sgst, 6480000);
    const late = on("2026-12-31T06:00Z"),
      bankId = row("SELECT id FROM fin_bank_accounts WHERE company_id='CLS' ORDER BY code LIMIT 1").id,
      paid = { version: c.version, cin: "HDFC26123600012346", paidOn: "2026-12-30", bankAccountId: bankId };
    refuses(() => challanPaid(late, actor(naveen), c.id, paid), 403);
    refuses(() => challanPaid(late, actor(lakshmi), c.id, { ...paid, cin: "12" }), 422, /CIN/);
    refuses(() => challanPaid(late, actor(lakshmi), c.id, { ...paid, paidOn: "2027-01-01" }), 422, /day/);
    challanPaid(late, actor(lakshmi), c.id, paid);
    refuses(() => challanPaid(late, actor(lakshmi), c.id, paid), 409);
    post(late);
    const journal = row("SELECT * FROM fin_journals WHERE source_id=?", c.id);
    assert.equal(journal.debit_paise, c.totalPaise);
    assert.equal(balanceOf(s, "540003", { to: "2026-12-31" }), c.interestPaise);
    const d = read(south, november, naveen, late);
    assert.deepEqual([d.payment.paidPaise, d.payment.leftPaise, d.can.challan], [c.totalPaise, 0, false]);
    assert.equal(
      row("SELECT sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code IN ('240007','240008','240009','240017') AND l.gstin=?", south).n,
      0,
    );
    assert.ok(book(south, november, late).books.equal);
  }));
test("The maker of a challan does not record its payment, also with the right to do it", () =>
  inside(() => {
    story();
    confirmMonth(december, actor(lakshmi), { gstin: south, month: november, cashPaise: 249789000 });
    const c = prepareChallan(december, actor(lakshmi), { gstin: south, month: november, payOn: "2026-12-18", cpin: "26123600012347" }, key());
    refuses(
      () => challanPaid(december, actor(lakshmi), c.id, { version: c.version, cin: "HDFC26123600012347", paidOn: "2026-12-18", bankAccountId: "x" }),
      403,
      /maker/,
    );
  }));
test("Reverse charge is paid in cash, its input is claimed in the same month, and a supplier without GSTIN gets our own invoice", () =>
  inside(() => {
    const { freight } = story(),
      d = reverseCharge(december, actor(naveen), { gstin: south, month: november });
    assert.equal(d.rows.length, 1);
    const [r] = d.rows;
    assert.deepEqual([r.id, r.head, r.totalPaise, r.inputPaise, r.registered], [freight, "Goods transport", 6480000, 6480000, false]);
    assert.match(r.selfInvoice, /^RCI\/26\/0001$|^RCI\/26-27\/0001$/);
    assert.deepEqual(d.heads, ["Goods transport", "Legal services"]);
    assert.equal(row("SELECT tax_paise n FROM fin_gst_self_invoices WHERE source_id=?", freight).n, 6480000);
    // A lawyer who charged the GST himself is shown.
    bill({ no: "LAW/1", day: "2026-11-15", taxable: 1000000, cgst: 90000, sgst: 90000, head: "LEGAL" });
    assert.deepEqual(reverseCharge(december, actor(naveen), { gstin: south, month: november }).charged.map((x) => x.invoiceNo), ["LAW/1"]);
  }));
test("A bill under a head of reverse charge starts with it, and a person may say that the supplier charged", () =>
  inside(() => {
    open();
    const make = (no, more) =>
        createBill(december, actor(naveen), {
          projectId: lake,
          kind: "DIRECT",
          supplier: "SKA",
          invoiceNo: no,
          invoiceDate: "2026-12-15",
          receivedOn: "2026-12-16",
          expenseHead: "TRANSPORT",
          place: "HO",
          department: "Accounts",
          tdsCode: "",
          lines: [{ costCode: "HOH-ADMIN", amountPaise: 1000000, gstCode: "GST5" }],
          ...more,
        }, key()),
      a = make("GTA/1", { totalPaise: 1000000 }),
      b = make("GTA/2", { totalPaise: 1050000, reverseCharge: false });
    assert.equal(readBillPage(december, actor(naveen), a.id).reverseCharge, true);
    assert.equal(readBillPage(december, actor(naveen), b.id).reverseCharge, false);
  }));
test("GST that a client cut waits until the portal has it, and then pays before the bank", () =>
  inside(() => {
    story();
    atomic(db, () =>
      writeJournal(store(december, actor(lakshmi)), {
        projectId: road,
        kind: "POSTING",
        postingDate: "2026-11-30",
        module: "bill",
        sourceType: "CERT",
        sourceId: "SPS-14",
        sourceNo: "SPS-14",
        sourceKey: "cert:SPS-14",
        narration: "Certificate SPS-14",
        lines: [
          { accountId: accountId("160009"), debitPaise: 51600000, gstin: coast, project: road, partner: { code: "CL-NHAI", name: "NHAI" } },
          { accountId: accountId("140001"), creditPaise: 51600000, project: road, partner: { code: "CL-NHAI", name: "NHAI" } },
        ],
      }),
    );
    assert.equal(book(coast).clientTds[0].waitingPaise, 51600000);
    assert.equal(read(coast).tiles.cashPaise, 152355000);
    const body = { gstin: coast, month: november, partnerCode: "CL-NHAI", cgst: 25800000, sgst: 25800000 };
    refuses(() => acceptTds(december, actor(naveen), { ...body, igst: 1 }), 422, /more than the client cut/);
    acceptTds(december, actor(naveen), body);
    refuses(() => acceptTds(december, actor(naveen), body), 422);
    assert.equal(read(coast).tiles.cashPaise, 152355000 - 51600000);
    confirmMonth(december, actor(lakshmi), { gstin: coast, month: november, cashPaise: 100755000 });
    post();
    assert.equal(balanceOf(s, "160014"), 0);
    assert.equal(book(coast).cash.find((r) => r.key === "closing").total, 0);
  }));
test("Common credit is off without an exempt supply, and goes back by the share of the turnover", () =>
  inside(() => {
    story();
    const body = { gstin: south, month: november, exemptPaise: 10000000, turnoverPaise: 100000000, credit: { cgst: 1000000, sgst: 1000000, igst: 0 } };
    refuses(() => giveBackCommon(december, actor(naveen), body), 409, /switched off/);
    rule("COMMON_CREDIT", "ON");
    refuses(() => giveBackCommon(december, actor(naveen), { ...body, exemptPaise: 200000000 }), 422);
    assert.equal(giveBackCommon(december, actor(naveen), body).totalPaise, 200000);
    refuses(() => giveBackCommon(december, actor(naveen), body), 409, /entered already/);
    post();
    assert.equal(read().tiles.cashPaise, 249789000 + 200000);
    assert.ok(book().books.equal);
  }));
test("A recovery from a subcontractor posts no output GST while the setting is off", () =>
  inside(() => {
    open();
    sent("ctr.post.debit_note", { by: lakshmi, projectId: lake, docType: "CTR_SUB_BILL", docId: "none", docNo: "SRA-9", postingDate: "2026-11-20", amountPaise: 5000000, atCost: 0, subcontractorId: null });
    post();
    assert.equal(row("SELECT count(*) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id WHERE a.code IN ('240007','240008','240009') AND j.source_no='SRA-9'").n, 0);
    assert.equal(read().tiles.outputPaise, 0);
    // Switched on, the tax of the note is owed and is no income: ₹50,000.00 with ₹9,000.00.
    sent("ctr.post.debit_note", { by: lakshmi, projectId: lake, docType: "CTR_SUB_BILL", docId: "taxed", docNo: "SRA-10", postingDate: "2026-11-21", amountPaise: 5900000, atCost: 0, recoveryTaxPaise: 900000, interstate: false, subcontractorId: db.prepare("SELECT id FROM ctr_subcontractors WHERE company_id='CLS' AND partner_id IS NOT NULL LIMIT 1").get().id });
    post();
    const taxed = db.prepare("SELECT a.code,l.debit_paise-l.credit_paise n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id WHERE j.source_no='SRA-10' ORDER BY a.code").all().map((r) => [r.code, r.n]);
    assert.deepEqual(taxed, [["230003", 5900000], ["240007", -450000], ["240008", -450000], ["560009", -5000000]]);
    assert.equal(read().tiles.outputPaise, 900000);
  }));
test("A note to a client lowers the output, and the output shows by rate where the invoice tells it", () =>
  inside(() => {
    story();
    output({ no: "CN/26-27/0003", day: "2026-11-30", cgst: 1000000, sgst: 1000000, back: true });
    const d = read();
    assert.equal(d.tiles.outputPaise, 727540000);
    assert.equal(d.rates[0].rateBp, null);
    const stop = registerOutputRates("BILL_TAX_INVOICE", (_s, id) =>
      id === "TI/26-27/0041" ? [{ rateBp: 1800, taxablePaise: 4053000000, cgst: 364770000, sgst: 364770000, igst: 0 }] : [],
    );
    const told = read();
    stop();
    assert.deepEqual(told.rates.map((x) => [x.rateBp, x.totalPaise]), [[1800, 729540000], [null, -2000000]]);
    assert.equal(told.rates.reduce((k, x) => k + x.totalPaise, 0), told.tiles.outputPaise);
  }));
test("The edge of a month: the last day is in it and the first day of the next is not", () =>
  inside(() => {
    open();
    output({ no: "TI/A", day: "2026-11-30", cgst: 100, sgst: 100 });
    output({ no: "TI/B", day: "2026-12-01", cgst: 1000, sgst: 1000 });
    assert.equal(read().tiles.outputPaise, 200);
    assert.equal(read(south, "2026-12").tiles.outputPaise, 2000);
    refuses(() => read(south, "2027-01"), 422);
    // Credit that is left over goes to the next month.
    const id = bill({ no: "SKA/1", day: "2026-11-02", taxable: 5000, cgst: 450, sgst: 450 });
    post();
    statement([id]);
    assert.equal(read().tiles.cashPaise, 0);
    assert.equal(read(south, "2026-12").tiles.cashPaise, 2000 - 700);
  }));
test("Without its dated rules the page says what is missing and nothing is confirmed", () =>
  inside(() => {
    openBooks();
    assert.deepEqual(missingRules(s, "2026-11-30"), ["DUE_DAY", "SETOFF_ORDER", "INTEREST_BP"]);
    output({ no: "TI/A", day: "2026-11-30", cgst: 100, sgst: 100 });
    const d = read();
    assert.deepEqual([d.tiles.cashPaise, d.due.on, d.can.confirm], [null, null, false]);
    refuses(() => confirmMonth(december, actor(lakshmi), { gstin: south, month: november, cashPaise: 0 }), 409, /rule/);
    // A rule counts from its day, and a wrong value is refused.
    rule("DUE_DAY", "20", "2026-12-01");
    assert.deepEqual([ruleOn(s, "DUE_DAY", "2026-11-30"), ruleOn(s, "DUE_DAY", "2026-12-01")], [null, 20]);
    for (const [code, value] of [["DUE_DAY", "31"], ["SETOFF_ORDER", "CGST>SGST"], ["RCM_HEADS", "TEA"], ["COMMON_CREDIT", "yes"], ["NONE", "1"]])
      refuses(() => rule(code, value), 422);
  }));
test("Who has no right gets 403, and a registration is seen whole or not at all", () =>
  inside(() => {
    story();
    for (const run of [working, itcLines, reverseCharge, ledgers]) {
      refuses(() => run(december, actor("ramesh.p"), {}), 403);
      refuses(() => run(december, actor(naveen), { gstin: "29AAKCC4821M1Z9" }), 403);
    }
    // A person with the right in one project only.
    const one = { ...actor(naveen), roles: actor(naveen).roles.map((r) => ({ ...r, projectId: lake })) };
    const d = working(december, one, {});
    assert.deepEqual(d.registrations.map((r) => r.gstin), [south]);
    refuses(() => working(december, one, { gstin: coast }), 403);
  }));
test("The demo of November: its rules, its bills and their words, and a second seed writes nothing", () =>
  inside(() => {
    openBooks();
    assert.ok(seedGst(db, december.config) > 0);
    const d = read();
    assert.deepEqual(
      [d.tiles.outputPaise, d.tiles.eligiblePaise, d.tiles.heldPaise, d.tiles.blockedPaise, d.tiles.reversePaise, d.tiles.cashPaise],
      [0, 4797510 + 64800, 643500, 26400, 64800, 64800],
    );
    assert.equal(d.all.find((x) => x.gstin === coast).eligiblePaise, 3120450);
    assert.ok(book().books.equal);
    assert.equal(seedGst(db, december.config), 0);
  }));
// This one writes, because the server answers on a connection of its own clock. It stands last.
test("Every route answers from the server, refuses who has no right, and a sent step counts once", async () => {
  open();
  const made = november26({ bill, output });
  post();
  const maker = await login(naveen),
    site = await login("ramesh.p"),
    P = "fin/gst/",
    at = "?gstin=" + south + "&month=" + november,
    body = { gstin: south, month: november, papers: [made.good] },
    once = key() + "-once";
  for (const path of ["working", "itc", "reverse", "ledgers", "rules"]) {
    await site(P + path + at, "GET", undefined, 403);
    await site(P + path, "GET", undefined, 403);
  }
  for (const path of ["confirm", "challans", "challans/x/paid", "challans/x/cancel", "itc/statement", "itc/override", "itc/unpaid", "itc/common", "tds-credit"])
    await site(P + path, "POST", body, 403);
  // Naveen K prepares and does not confirm.
  await maker(P + "confirm", "POST", body, 403);
  assert.deepEqual(await maker(P + "itc/statement", "POST", body, 200, once), { marked: 1 });
  assert.deepEqual(await maker(P + "itc/statement", "POST", body, 200, once), { marked: 1 });
  await maker(P + "itc/statement", "POST", body, 409);
  const w = await maker(P + "working" + at),
    itc = await maker(P + "itc" + at),
    books = await maker(P + "ledgers" + at);
  assert.equal(w.tiles.cashPaise, 249789000);
  assert.equal(itc.words.ELIGIBLE.totalPaise, w.tiles.eligiblePaise);
  assert.equal(books.credit.find((r) => r.key === "used").total, -w.tiles.eligiblePaise);
  assert.equal((await maker(P + "reverse" + at)).totals.taxPaise, w.tiles.reversePaise);
  assert.equal((await maker(P + "rules")).rules.length, 6);
  await maker(P + "working?month=2026-13", "GET", undefined, 422);
  // An audit entry stands behind the written row.
  assert.ok(row("SELECT 1 FROM core_audit WHERE entity='fin_gst_moves' LIMIT 1"));
});
