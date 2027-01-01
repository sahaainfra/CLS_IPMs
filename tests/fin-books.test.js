import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import { password } from "./helpers/auth.js";
import { openBooks, run } from "./helpers/books.js";
import { sessionFor } from "./helpers/code.js";
import { files } from "../src/server/modules/core/files/service.js";
import {
  readBook,
  registerSalesPapers,
} from "../src/server/modules/fin/books/books.js";
import { bookSheet } from "../src/server/modules/fin/books/files.js";
import { ledger } from "../src/server/modules/fin/books/ledger.js";
import { trialBalance } from "../src/server/modules/fin/books/trial.js";
import {
  changeVoucher,
  createVoucher,
  dropVoucher,
  listVouchers,
  readVoucher,
  submitVoucher,
  takeBack,
  voucherChoices,
  wrongVoucher,
} from "../src/server/modules/fin/books/vouchers.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import {
  balanceOf,
  registerPeriodLock,
  writeJournal,
} from "../src/server/modules/fin/journals.js";
import { oneJournal } from "../src/server/modules/fin/postingPages.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import {
  controlAccounts,
  voucherEntity,
  voucherType,
} from "../src/shared/finBooks.js";
const lake = "LVR-A",
  road = "NH44-B",
  at = (x) => withFinance(moment(x)),
  deps = at("2026-12-18T06:00Z"),
  s = store(deps, { companyId: "CLS", userId: "system" }),
  // Lakshmi V sees salaries, Naveen K does not.
  lakshmi = () => actor("lakshmi.v"),
  naveen = () => actor("naveen.k"),
  suresh = () => actor("suresh.b"),
  ramya = () => actor("ramya.k");
// The Site Accountant of Lakeview comes with the people of Accounts.
seedAccountsPeople(db, { mode: "test", demo: true, password });
openBooks();
run();
const electricity = (more = {}) => ({
  projectId: lake,
  day: "2026-12-16",
  reason: "ACCRUAL",
  narration: "Accrual of the November electricity bill of the site office",
  lines: [
    {
      account: "560004",
      debitPaise: 18642000,
      wbs: "LVR-A.01",
      costCode: "SOH-UTIL",
    },
    { account: "240013", creditPaise: 18642000 },
  ],
  ...more,
});
const picture = readFileSync(
  new URL("../seeds/demo/challan.png", import.meta.url),
);
function photo(who, id) {
  const service = files(deps),
    f = service.generatedSitePhoto(
      who,
      { projectId: lake, name: "bill.png", purpose: "OTHER" },
      picture,
      key(),
    );
  service.attach(
    who,
    {
      entityType: voucherEntity,
      entityId: id,
      fileId: f.id,
      kind: "PROOF",
      purpose: "OTHER",
    },
    key(),
  );
}
function act(who, id, action = "approve", d = deps) {
  const f = workflow(d),
    p = f.protocol(who, { docType: voucherType, docId: id });
  f.transition(who, p.taskId, "act", { action, comment: "Checked" }, key(), sessionFor(d, who, p));
}
const bill = (v, who = ramya()) => {
  photo(who, v.id);
  return submitVoucher(deps, who, v.id, key());
};
const posted = (body, who = ramya()) => {
  const v = createVoucher(deps, who, body, key());
  bill(v, who);
  act(lakshmi(), v.id);
  act(suresh(), v.id);
  return readVoucher(deps, lakshmi(), v.id);
};

test("the day book of a day is every voucher of the day, in the order of the numbers", () =>
  inside(() => {
    const v = posted(electricity()),
      book = readBook(deps, lakshmi(), "day", {
        from: "2026-12-16",
        to: "2026-12-16",
      }),
      truth = all(
        "SELECT * FROM fin_journals WHERE company_id='CLS' AND posting_date='2026-12-16' ORDER BY number",
      );
    assert.ok(truth.length > 5);
    assert.deepEqual(
      book.rows.map((r) => [r.number, r.amountPaise]),
      truth.map((j) => [j.number, j.debit_paise]),
    );
    assert.equal(book.count, truth.length);
    assert.equal(
      book.totalPaise,
      truth.reduce((n, j) => n + j.debit_paise, 0),
    );
    const mine = book.rows.find((r) => r.number === v.journal.number);
    assert.deepEqual(
      [mine.type, mine.reason, mine.maker, mine.state, mine.sourceNo],
      ["JV", "Accrual", "Ramya K", "POSTED", v.number],
    );
    // The next page goes on where this one ends.
    const month = readBook(deps, lakshmi(), "day", {
      from: "2026-04-01",
      to: "2026-12-31",
    });
    if (month.more) {
      const next = readBook(deps, lakshmi(), "day", {
        from: "2026-04-01",
        to: "2026-12-31",
        page: "2",
      });
      assert.ok(!next.rows.some((r) => month.rows.some((x) => x.id === r.id)));
    }
    // One project, and a day without a voucher.
    const one = readBook(deps, lakshmi(), "day", {
      from: "2026-12-16",
      to: "2026-12-16",
      projectId: road,
    });
    assert.ok(one.rows.length > 0 && one.rows.length < book.rows.length);
    assert.ok(one.rows.every((r) => r.project === road));
    assert.equal(
      readBook(deps, lakshmi(), "day", { from: "2026-04-05", to: "2026-04-05" })
        .count,
      0,
    );
  }));

test("the cash book and the bank book end with the balance of the ledger", () =>
  inside(() => {
    const cash = db
        .prepare(
          "SELECT id FROM fin_accounts WHERE company_id='CLS' AND code=?",
        )
        .get("150001").id,
      bank = db
        .prepare(
          "SELECT id FROM fin_accounts WHERE company_id='CLS' AND code=?",
        )
        .get("150002").id,
      move = (day, lines, more = {}) =>
        atomic(db, () =>
          writeJournal(s, {
            projectId: lake,
            kind: "POSTING",
            voucherType: "CV",
            postingDate: day,
            module: "fin",
            sourceType: "TEST",
            sourceId: day + lines[0].debitPaise,
            sourceNo: "T-1",
            sourceKey: "TEST:" + randomUUID(),
            narration: "Cash drawn for the site",
            lines: lines.map((l) => ({ project: lake, ...l })),
            ...more,
          }),
        );
    move("2026-11-20", [
      { accountId: cash, debitPaise: 500001 },
      { accountId: bank, creditPaise: 500001, reference: "HDFC-MAIN" },
    ]);
    move("2026-12-10", [
      { accountId: cash, debitPaise: 300000 },
      { accountId: bank, creditPaise: 300000, reference: "HDFC-MAIN" },
    ]);
    const period = { from: "2026-12-01", to: "2026-12-18" },
      book = readBook(deps, lakshmi(), "cash", period).accounts.find(
        (x) => x.account === "150001",
      );
    assert.equal(
      book.openingPaise,
      balanceOf(s, "150001", { to: "2026-11-30" }),
    );
    assert.equal(
      book.closingPaise,
      balanceOf(s, "150001", { to: "2026-12-18" }),
    );
    assert.equal(book.lines.at(-1).balancePaise, book.closingPaise);
    let running = book.openingPaise;
    for (const l of book.lines) {
      running += l.debitPaise - l.creditPaise;
      assert.equal(l.balancePaise, running);
    }
    assert.equal(book.lines.find((l) => l.day === "2026-12-10").type, "CV");
    const banks = readBook(deps, lakshmi(), "bank", period).accounts,
      hdfc = banks.find((x) => x.bank?.code === "HDFC-MAIN"),
      onBank = banks.filter((x) => x.account === "150002");
    assert.equal(hdfc.closingPaise, -800001);
    // Lines that name no bank account stand apart, and nothing is lost.
    assert.ok(onBank.some((x) => !x.bank));
    assert.equal(
      onBank.reduce((n, x) => n + x.closingPaise, 0),
      balanceOf(s, "150002", { to: "2026-12-18" }),
    );
  }));

test("the ledger carries its opening balance and its pages go on", () =>
  inside(() => {
    for (const { code } of all(
      "SELECT DISTINCT a.code FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id='CLS'",
    )) {
      const x = ledger(deps, lakshmi(), {
        account: code,
        from: "2026-12-10",
        to: "2026-12-18",
      }).ledger;
      assert.equal(x.hidden, false, code);
      assert.equal(
        x.openingPaise,
        balanceOf(s, code, { to: "2026-12-09" }),
        code,
      );
      assert.equal(
        x.closingPaise,
        balanceOf(s, code, { to: "2026-12-18" }),
        code,
      );
      assert.equal(
        x.closingPaise,
        x.openingPaise + x.debitPaise - x.creditPaise,
      );
      if (x.lines.length && !x.more)
        assert.equal(x.lines.at(-1).balancePaise, x.closingPaise);
    }
    const part = ledger(deps, lakshmi(), {
      account: "510001",
      dims: JSON.stringify({ project: lake }),
    }).ledger;
    assert.equal(
      part.closingPaise,
      balanceOf(s, "510001", { to: "2026-12-18", projectId: lake }),
    );
    assert.ok(part.lines.every((l) => l.project === lake));
    refuses(
      () => ledger(deps, lakshmi(), { account: "999999" }),
      404,
      /Account not found/,
    );
    refuses(
      () =>
        ledger(deps, lakshmi(), {
          account: "510001",
          from: "2026-03-01",
          to: "2026-12-01",
        }),
      422,
      /one financial year/,
    );
  }));

test("the trial balance is equal to the paisa on any day", () =>
  inside(() => {
    for (const to of ["2026-12-05", "2026-12-16", "2026-12-18"]) {
      const t = trialBalance(deps, lakshmi(), { from: "2026-12-01", to });
      assert.equal(t.balanced, true);
      assert.equal(t.differencePaise, 0);
      assert.equal(t.totals.debitPaise, t.totals.creditPaise);
      assert.equal(t.totals.openingDebitPaise, t.totals.openingCreditPaise);
      assert.equal(t.totals.closingDebitPaise, t.totals.closingCreditPaise);
      for (const r of t.rows)
        if (r.account)
          assert.equal(r.closingPaise, balanceOf(s, r.account, { to }));
    }
    // `date` is the last day, and the year starts on 1 April.
    assert.equal(
      trialBalance(deps, lakshmi(), { date: "2026-12-18" }).from,
      "2026-04-01",
    );
    // The result of an earlier year leaves the accounts of income and cost.
    const later = trialBalance(deps, lakshmi(), {
        from: "2027-04-01",
        to: "2027-04-30",
      }),
      result = all(
        "SELECT sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id='CLS' AND a.kind IN ('INCOME','EXPENSE')",
      )[0].n;
    assert.equal(later.balanced, true);
    assert.ok(!later.rows.some((r) => ["INCOME", "EXPENSE"].includes(r.kind)));
    assert.equal(
      later.rows.find((r) => r.account === null).openingPaise,
      result,
    );
  }));

test("a manual voucher never touches a control account", () =>
  inside(() => {
    for (const code of ["230001", "150002", "160003", "130001"])
      refuses(
        () =>
          createVoucher(
            deps,
            naveen(),
            electricity({
              lines: [
                { account: code, debitPaise: 100 },
                { account: "240013", creditPaise: 100 },
              ],
            }),
            key(),
          ),
        422,
        /is a control account/,
      );
    // Each one is an account of the chart, and the form says who keeps it.
    const offered = new Map(
      voucherChoices(deps, naveen()).accounts.map((x) => [x.code, x]),
    );
    for (const code of Object.keys(controlAccounts))
      assert.equal(offered.get(code)?.keeper, controlAccounts[code], code);
    assert.equal(offered.get("560004").asks.WBS, "MANDATORY");
    assert.equal(offered.get("240013").keeper, null);
  }));

test("a manual voucher needs its reason, its narration, equal sides and its paper", () =>
  inside(() => {
    const make = (more) => () =>
      createVoucher(deps, ramya(), electricity(more), key());
    refuses(make({ reason: "" }), 422, /reason/);
    refuses(make({ reason: "OTHER" }), 422, /other reason/);
    refuses(make({ reason: "CORRECTION" }), 422, /voucher that is wrong/);
    refuses(make({ narration: "Electricity" }), 422, /20 letters/);
    refuses(make({ day: "2026-12-19" }), 422, /up to today/);
    refuses(make({ reverseOn: "2026-12-16" }), 422, /later day/);
    refuses(
      make({ reason: "RECLASS", reverseOn: "2027-01-01" }),
      422,
      /later day/,
    );
    const lines = (debit, credit = { account: "240013", creditPaise: 100 }) =>
      make({
        lines: [
          {
            account: "560004",
            debitPaise: 100,
            wbs: "LVR-A.01",
            costCode: "SOH-UTIL",
            ...debit,
          },
          credit,
        ],
      });
    refuses(lines({ debitPaise: 101 }), 422, /equal/);
    refuses(lines({ debitPaise: 1.5 }), 422, /debit or a credit/);
    refuses(lines({ creditPaise: 100 }), 422, /debit or a credit/);
    refuses(lines({ wbs: "" }), 422, /560004 needs its work/);
    refuses(lines({ wbs: "NH44-B.01" }), 422, /WBS item of the project/);
    refuses(lines({ costCode: "" }), 422, /needs its cost code/);
    refuses(lines({ costCode: "NOPE" }), 422, /cost code/);
    refuses(lines({ account: "1500" }), 422, /account of each line/);
    refuses(make({ projectId: road }), 403, /Project access denied/);
    refuses(make({ projectId: "" }), 403, /Project access denied/);
    // The head office takes no project, and asks for the department.
    const office = (department) => () =>
      createVoucher(
        deps,
        naveen(),
        electricity({
          projectId: "",
          lines: [
            { account: "560005", debitPaise: 100, department },
            { account: "240013", creditPaise: 100 },
          ],
        }),
        key(),
      );
    refuses(office(""), 422, /560005 needs its department/);
    assert.equal(office("Administration")().project, null);
    // Above the amount of the option the paper must be there.
    const big = createVoucher(deps, ramya(), electricity(), key());
    assert.equal(big.needsPaper, true);
    refuses(
      () => submitVoucher(deps, ramya(), big.id, key()),
      422,
      /paper of the voucher/,
    );
    const small = createVoucher(
      deps,
      ramya(),
      electricity({
        lines: electricity().lines.map((l) => ({
          ...l,
          ...(l.debitPaise
            ? { debitPaise: 5000000 }
            : { creditPaise: 5000000 }),
        })),
      }),
      key(),
    );
    assert.equal(
      submitVoucher(deps, ramya(), small.id, key()).state,
      "SUBMITTED",
    );
    // A closed period stops the voucher on its day.
    const open = registerPeriodLock("TEST", (_s, project, day) =>
      project === lake && day < "2026-12-01" ? "Nov 2026" : null,
    );
    try {
      refuses(make({ day: "2026-11-30" }), 409, /closed/);
    } finally {
      open();
    }
  }));

test("the maker never approves, and the last approval writes one journal", () =>
  inside(() => {
    const v = createVoucher(deps, ramya(), electricity(), key());
    assert.equal(v.state, "DRAFT");
    bill(v);
    assert.throws(() => act(ramya(), v.id));
    act(lakshmi(), v.id);
    assert.equal(readVoucher(deps, lakshmi(), v.id).journal, null);
    act(suresh(), v.id);
    const done = readVoucher(deps, lakshmi(), v.id),
      j = oneJournal(deps, lakshmi(), done.journal.id);
    assert.equal(done.state, "APPROVED");
    assert.match(j.number, /^JV\/26-27\/\d{4}$/);
    assert.deepEqual(
      [j.kind, j.day, j.narration, j.debitPaise, j.source.no],
      ["MANUAL", "2026-12-16", v.narration, 18642000, v.number],
    );
    assert.deepEqual(
      j.lines.map((l) => [l.account, l.debitPaise, l.creditPaise, l.wbs]),
      [
        ["560004", 18642000, 0, "LVR-A.01"],
        ["240013", 0, 18642000, null],
      ],
    );
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_id=?", v.id).length,
      1,
    );
    refuses(
      () => changeVoucher(deps, ramya(), v.id, electricity()),
      409,
      /not open/,
    );
    // The maker left the project before the last approval. The voucher stands.
    const left = bill(createVoucher(deps, ramya(), electricity(), key()));
    act(lakshmi(), left.id);
    db.prepare(
      "UPDATE iam_assignments SET deleted_at='2026-12-18' WHERE user_id=?",
    ).run(ramya().userId);
    act(suresh(), left.id);
    assert.equal(readVoucher(deps, lakshmi(), left.id).state, "APPROVED");
    // The Accounts Manager makes one: only the CFO approves it.
    const own = createVoucher(deps, lakshmi(), electricity(), key());
    bill(own, lakshmi());
    act(suresh(), own.id);
    assert.equal(readVoucher(deps, suresh(), own.id).state, "APPROVED");
  }));

test("a voucher that was sent back is corrected and sent again", () =>
  inside(() => {
    const v = bill(createVoucher(deps, ramya(), electricity(), key()));
    act(lakshmi(), v.id, "return");
    const back = readVoucher(deps, ramya(), v.id);
    assert.equal(back.state, "RETURNED");
    assert.equal(back.can.edit, true);
    refuses(
      () => changeVoucher(deps, naveen(), v.id, electricity()),
      403,
      /Only the maker/,
    );
    refuses(
      () => changeVoucher(deps, ramya(), v.id, electricity({ version: 1 })),
      409,
      /Record changed/,
    );
    const lines = electricity().lines.map((l) => ({
      ...l,
      ...(l.debitPaise ? { debitPaise: 9000000 } : { creditPaise: 9000000 }),
    }));
    changeVoucher(
      deps,
      ramya(),
      v.id,
      electricity({ lines, version: back.version }),
    );
    submitVoucher(deps, ramya(), v.id, key());
    act(lakshmi(), v.id);
    act(suresh(), v.id);
    const done = readVoucher(deps, lakshmi(), v.id);
    assert.equal(done.totalPaise, 9000000);
    assert.equal(
      oneJournal(deps, lakshmi(), done.journal.id).debitPaise,
      9000000,
    );
    // A draft can be dropped, a voucher on its way cannot.
    const draft = createVoucher(deps, ramya(), electricity(), key());
    assert.equal(dropVoucher(deps, ramya(), draft.id).state, "WITHDRAWN");
    refuses(() => dropVoucher(deps, ramya(), v.id), 409, /not open/);
  }));

test("an accrual is taken back on its day, once", () =>
  inside(() => {
    const before = balanceOf(s, "240013"),
      v = posted(electricity({ reverseOn: "2027-01-01" }));
    assert.equal(takeBack(at("2026-12-31T06:00Z"), "CLS"), 0);
    const later = at("2027-01-02T06:00Z");
    assert.equal(takeBack(later, "CLS"), 1);
    assert.equal(takeBack(later, "CLS"), 0);
    const x = readVoucher(deps, lakshmi(), v.id);
    assert.equal(x.reversedBy.day, "2027-01-01");
    assert.equal(
      balanceOf(s, "240013", { to: "2026-12-31" }),
      before - 18642000,
    );
    assert.equal(balanceOf(s, "240013", { to: "2027-01-01" }), before);
    const words = readBook(deps, lakshmi(), "journal", {
      from: "2026-12-16",
      to: "2027-01-01",
      manual: "true",
    }).rows.map((r) => r.state);
    assert.deepEqual(words, ["REVERSED", "REVERSAL"]);
  }));

test("a correction names the wrong voucher and starts from its other side", () =>
  inside(() => {
    const first = posted(electricity()),
      wrong = wrongVoucher(deps, ramya(), { number: first.journal.number });
    assert.deepEqual(
      wrong.lines.map((l) => [
        l.account,
        l.debitPaise,
        l.creditPaise,
        l.keeper,
      ]),
      [
        ["560004", 0, 18642000, null],
        ["240013", 18642000, 0, null],
      ],
    );
    const v = posted(
      electricity({
        reason: "CORRECTION",
        corrects: wrong.number,
        lines: wrong.lines,
        day: "2026-12-17",
      }),
    );
    assert.equal(v.corrects.number, first.journal.number);
    // The Site Accountant reads no book, so a voucher of a module stays closed.
    const issue = row(
      "SELECT number FROM fin_journals WHERE company_id='CLS' AND module='inv' AND project_id='LVR-A' LIMIT 1",
    ).number;
    refuses(
      () => wrongVoucher(deps, ramya(), { number: issue }),
      404,
      /not found/,
    );
    assert.ok(
      wrongVoucher(deps, naveen(), { number: issue }).lines.some(
        (l) => l.keeper,
      ),
    );
    // The report counts what is in the books, by reason and person.
    const report = listVouchers(deps, lakshmi(), { month: "2026-12" });
    assert.deepEqual(
      report.reasons.map((r) => [r.reason, r.maker, r.count, r.paise]),
      [
        ["ACCRUAL", "Ramya K", 1, 18642000],
        ["CORRECTION", "Ramya K", 1, 18642000],
      ],
    );
    const sheet = bookSheet(deps, lakshmi(), "fin-manual-vouchers", {
      month: "2026-12",
    });
    assert.equal(sheet.rows.length, 2);
    assert.equal(sheet.totals.amount, 2 * 18642000);
  }));

test("the purchase register is the approved bills, and the sales register waits for the tax invoice", () =>
  inside(() => {
    const period = { from: "2026-12-01", to: "2026-12-31" };
    assert.deepEqual(readBook(deps, lakshmi(), "sales", period).rows, []);
    const leave = registerSalesPapers((g, { from, to }) => {
      assert.deepEqual([from, to], Object.values(period));
      return [
        {
          id: "x",
          day: to,
          number: "INV-1",
          type: "SI",
          ourGstin: "36AAKCC4821M1Z3",
          taxablePaise: 100,
          cgstPaise: 9,
          sgstPaise: 9,
          igstPaise: 0,
          totalPaise: 118,
          creditPaise: 0,
          credit: "NONE",
        },
      ];
    });
    try {
      assert.equal(
        readBook(deps, lakshmi(), "sales", period).totals.totalPaise,
        118,
      );
      assert.equal(
        readBook(deps, lakshmi(), "sales", {
          ...period,
          gstin: "37AAKCC4821M1Z1",
        }).count,
        0,
      );
    } finally {
      leave();
    }
    const bills = all(
        "SELECT * FROM fin_ap_bills WHERE company_id='CLS' AND state='APPROVED' AND approved_on BETWEEN '2026-12-01' AND '2026-12-31' AND deleted_at IS NULL",
      ),
      book = readBook(deps, lakshmi(), "purchase", period);
    assert.equal(book.rows.filter((r) => r.type === "PI").length, bills.length);
    refuses(
      () => readBook(deps, lakshmi(), "purchase", { gstin: "X" }),
      422,
      /GST registrations/,
    );
  }));

test("salaries stay hidden, also in the sums", () =>
  inside(() => {
    const pay = row(
      "SELECT j.id,j.number,j.posting_date,a.code FROM fin_journals j JOIN fin_journal_lines l ON l.journal_id=j.id JOIN fin_accounts a ON a.id=l.account_id WHERE j.company_id='CLS' AND j.module='pay' ORDER BY j.number,l.line_no LIMIT 1",
    );
    assert.ok(pay);
    const day = { from: pay.posting_date, to: pay.posting_date },
      seenBy = (who) => readBook(deps, who, "day", day),
      line = seenBy(naveen()).rows.find((r) => r.id === pay.id);
    assert.equal(line.type, "PAY");
    assert.equal(line.amountPaise, null);
    assert.equal(seenBy(naveen()).totalPaise, null);
    assert.ok(seenBy(lakshmi()).totalPaise > 0);
    const x = ledger(deps, naveen(), { account: pay.code }).ledger;
    assert.equal(x.hidden, true);
    assert.equal(x.closingPaise, null);
    assert.ok(x.lines.every((l) => l.balancePaise === null));
    const t = trialBalance(deps, naveen(), {});
    assert.equal(t.totals, null);
    assert.equal(t.balanced, true);
    assert.equal(t.rows.find((r) => r.account === pay.code).closingPaise, null);
    refuses(
      () => bookSheet(deps, naveen(), "fin-trial-balance", {}),
      403,
      /Salary/,
    );
    refuses(
      () => wrongVoucher(deps, naveen(), { number: pay.number }),
      404,
      /not found/,
    );
  }));

test("the routes keep their rights, their project and their key", async () => {
  const site = await login("kiran.j"),
    pm = await login("ramesh.p"),
    clerk = await login("naveen.k"),
    office = await login("ramya.k");
  for (const path of [
    "fin/books/day",
    "fin/ledger",
    "fin/trial-balance",
    "fin/vouchers",
    "fin/vouchers/choices",
    "fin/vouchers/wrong",
    "fin/vouchers/none",
  ]) {
    await site(path, "GET", undefined, 403);
    await pm(path, "GET", undefined, 403);
  }
  await site("fin/journals", "POST", electricity(), 403);
  // The Site Accountant enters vouchers of the own project and sees no book.
  await office("fin/books/day", "GET", undefined, 403);
  await office("fin/trial-balance", "GET", undefined, 403);
  await office("fin/vouchers?projectId=" + road, "GET", undefined, 403);
  await office("fin/journals", "POST", electricity({ projectId: road }), 403);
  await office("fin/journals", "POST", electricity({ reason: "" }), 422);
  const same = randomUUID(),
    one = await office("fin/journals", "POST", electricity(), 201, same),
    two = await office("fin/journals", "POST", electricity(), 201, same);
  assert.equal(one.id, two.id);
  assert.equal(
    all("SELECT 1 FROM fin_vouchers WHERE number=?", one.number).length,
    1,
  );
  assert.ok(
    all("SELECT 1 FROM core_audit WHERE record_id=?", one.id).length > 0,
  );
  await office("fin/vouchers/" + one.id + "/submit", "POST", {}, 422);
  await office("fin/vouchers/" + one.id + "/drop", "POST", {});
  await clerk("fin/books/none", "GET", undefined, 404);
  await clerk(
    "fin/books/day?from=2026-12-18&to=2026-12-01",
    "GET",
    undefined,
    422,
  );
  // The files are the same figures, in the report standard.
  for (const path of [
    "fin/books/day?from=2026-12-16&to=2026-12-16",
    "fin/books/purchase?from=2026-12-01&to=2026-12-18",
    "fin/books/cash?from=2026-12-01&to=2026-12-18",
    "fin/ledger?account=240013&from=2026-12-01&to=2026-12-18",
    "fin/vouchers?month=2026-12",
  ]) {
    const sheet = await clerk(path + "&format=xlsx&projectId=all");
    assert.equal(sheet.subarray(0, 2).toString(), "PK");
  }
  const paper = await clerk(
    "fin/books/day?from=2026-12-16&to=2026-12-16&format=pdf&projectId=all",
  );
  assert.equal(paper.subarray(0, 4).toString(), "%PDF");
  await clerk("fin/trial-balance?format=xlsx", "GET", undefined, 403);
});
