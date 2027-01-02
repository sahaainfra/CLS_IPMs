import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, refuses as refused, row } from "./helpers/receipts.js";
import { books, now, openBooks, run } from "./helpers/books.js";
import { sessionFor } from "./helpers/code.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { seedParties } from "../seeds/demo/parties.js";
import {
  reverseJournal,
  writeJournal,
} from "../src/server/modules/fin/journals.js";
import {
  registerPartyFacts,
  factsOf,
} from "../src/server/modules/fin/parties/registers.js";
import {
  scheduledPartyCheck,
  subledgerCheck,
} from "../src/server/modules/fin/parties/check.js";
import {
  getLetter,
  letterReply,
  letterSent,
  letterSheet,
  listLetters,
  makeLetter,
  quarterLetters,
  scheduledPartyLetters,
} from "../src/server/modules/fin/parties/letters.js";
import {
  listParties,
  oneParty,
  openItems,
  sameNumbers,
} from "../src/server/modules/fin/parties/party.js";
import { partners } from "../src/server/modules/fin/parties/ledgers.js";
import {
  statement,
  statementSheet,
} from "../src/server/modules/fin/parties/statement.js";
import { rulesHealth } from "../src/server/modules/fin/health.js";
import { partyLedgers } from "../src/shared/finParties.js";
import {
  changeVoucher,
  createVoucher,
  dropVoucher,
  readVoucher,
  submitVoucher,
  voucherParties,
} from "../src/server/modules/fin/books/vouchers.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { voucherType } from "../src/shared/finBooks.js";
const refuses = (work, status) => refused(work, status, /./);
const lakshmi = "lakshmi.v",
  naveen = "naveen.k",
  lake = "LVR-A",
  road = "NH44-B",
  demo = { demo: true, mode: "test" };
openBooks();
run();
seedParties(db, demo);
const check = (who = lakshmi, q = {}) => subledgerCheck(now, actor(who), q),
  ledger = (type, ...rest) =>
    check(...rest).ledgers.find((l) => l.type === type),
  part = (type, code, ...rest) =>
    ledger(type, ...rest).accounts.find((x) => x.account === code),
  party = (type, id, who = lakshmi, q = {}) =>
    oneParty(now, actor(who), type, id, q),
  list = (type, who = lakshmi, q = {}) =>
    listParties(now, actor(who), { type, ...q }),
  account = (code) => row("SELECT id FROM fin_accounts WHERE code=?", code).id,
  sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
let n = 0;
// A voucher of Accounts, in a test that takes it back.
const voucher = (lines, more = {}) => {
  n += 1;
  return writeJournal(books(), {
    projectId: lake,
    kind: "MANUAL",
    postingDate: "2026-12-18",
    module: "fin",
    sourceType: "TEST_VOUCHER",
    sourceId: "V-" + n,
    sourceNo: "V-" + n,
    sourceKey: "TEST_VOUCHER|" + n,
    narration: "A voucher of the test",
    lines: lines.map(([code, net, dims = {}]) => ({
      accountId: account(code),
      [net > 0 ? "debitPaise" : "creditPaise"]: Math.abs(net),
      project: lake,
      ...dims,
    })),
    ...more,
  });
};
const bhavani = { partner: { code: "BHC", name: "Bhavani Constructions" } };

test("each control account equals its parties, and the ledger to the paisa", () => {
  for (const l of check().ledgers)
    for (const x of l.accounts) {
      const { net, lines } = row(
        "SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) net,count(*) lines FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE a.code=? AND j.posting_date<='2026-12-18'",
        x.account,
      );
      assert.equal(x.ledgerPaise, net, x.account);
      assert.equal(x.ledgerPaise - x.partiesPaise, x.differencePaise);
      assert.equal(x.state === "EMPTY", !lines, x.account);
    }
  assert.equal(ledger("clients").state, "EQUAL");
  assert.equal(ledger("subcontractors").state, "EQUAL");
  assert.equal(ledger("machines").state, "EQUAL");
  // The parties of the page make the sum of the control account.
  const rows = list("clients").rows;
  assert.equal(
    sum(rows, "balancePaise"),
    part("clients", "140001").partiesPaise,
  );
});
test("a line without a party is a difference, and a voucher with the name puts it right", () =>
  inside(() => {
    const before = part("employees", "160003");
    assert.deepEqual(
      [before.state, before.differencePaise, before.partiesPaise],
      ["DIFFERENCE", 240000, 0],
    );
    assert.deepEqual(
      before.stray.map((l) => [l.reason, l.netPaise, l.paper, l.day]),
      [["NO_PARTY", 240000, "Staff advance", "2026-04-01"]],
    );
    assert.equal(ledger("employees").differencePaise, 240000);
    const { id } = voucher([
      ["160003", 240000, { employee: "E1003" }],
      ["160003", -240000],
    ]);
    const after = part("employees", "160003");
    assert.deepEqual(
      [after.state, after.ledgerPaise, after.partiesPaise],
      ["EQUAL", 240000, 240000],
    );
    assert.equal(
      list("employees").rows.find((r) => r.id === "E1003").advancePaise,
      240000,
    );
    // The day before the voucher the difference is still there.
    assert.equal(
      part("employees", "160003", lakshmi, { date: "2026-12-17" })
        .differencePaise,
      240000,
    );
    reverseJournal(books(), id, { reason: "Entered twice" });
    assert.equal(part("employees", "160003").differencePaise, 240000);
  }));
test("a voucher gives a line its party: same account, its own approval, once", () =>
  inside(() => {
    const full = withFinance(now),
      stray = () => part("employees", "160003").stray,
      [line] = stray(),
      key = () => "place-" + ++n,
      give = (party, who = naveen, id = line.id, more = {}) =>
        createVoucher(
          now,
          actor(who),
          {
            placesLine: id,
            party,
            day: "2026-12-18",
            narration: "The staff advance of April belongs to Kiran J",
            ...more,
          },
          key(),
        ),
      pass = (who, id) => {
        const f = workflow(full),
          p = f.protocol(actor(who), {
            docType: voucherType,
            docId: id,
          });
        f.transition(
          actor(who),
          p.taskId,
          "act",
          { action: "approve", comment: "Checked" },
          key(),
          sessionFor(full, actor(who), p),
        );
      };
    assert.deepEqual([line.canPlace, line.voucher], [true, null]);
    const choice = voucherParties(now, actor(naveen), line.id);
    assert.deepEqual([choice.type, choice.netPaise], ["employees", 240000]);
    assert.ok(choice.parties.some((p) => p.code === "E1003"));
    refused(() => give("NOBODY"), 422, /party of the line/);
    refused(() => give("E1003", naveen, "no-such-line"), 404, /Line not found/);
    refused(
      () => give("E1003", naveen, line.id, { narration: "Kiran" }),
      422,
      /20 letters/,
    );
    refused(
      () => give("E1003", naveen, line.id, { day: "2026-12-19" }),
      422,
      /up to today/,
    );
    // A project manager makes no voucher.
    refuses(() => give("E1003", "ramesh.p"), 403);
    // A line that has its party, and an account of no party, are refused.
    const other = voucher([
        ["160002", 100, bhavani],
        ["130001", -100],
      ]).id,
      [good, stock] = all(
        "SELECT id FROM fin_journal_lines WHERE journal_id=? ORDER BY line_no",
        other,
      ).map((l) => l.id);
    refused(() => give("BHC", naveen, good), 409, /stands with its party/);
    refused(() => give("BHC", naveen, stock), 422, /names no party/);
    // A draft stands at the line, and a second one is refused. A dropped one frees it.
    const first = give("E1003");
    assert.equal(stray()[0].voucher.number, first.number);
    assert.equal(stray()[0].canPlace, false);
    refused(() => give("E1003"), 409, /voucher for this line already/);
    refused(
      () =>
        changeVoucher(now, actor(naveen), first.id, { version: first.version }),
      409,
      /make a new one/,
    );
    dropVoucher(now, actor(naveen), first.id);
    const v = give("E1003");
    assert.deepEqual(
      [v.reason, v.corrects.number, v.party.code, v.can.edit, v.can.submit],
      ["CORRECTION", line.journal.number, "E1003", false, true],
    );
    assert.deepEqual(
      v.lines.map((l) => [l.account, l.debitPaise, l.creditPaise]),
      [
        ["160003", 0, 240000],
        ["160003", 240000, 0],
      ],
    );
    submitVoucher(full, actor(naveen), v.id, key());
    refuses(() => pass(naveen, v.id), 403);
    pass(lakshmi, v.id);
    // Nothing is in the books before the last approval.
    assert.equal(part("employees", "160003").differencePaise, 240000);
    pass("suresh.b", v.id);
    assert.equal(readVoucher(now, actor(naveen), v.id).state, "APPROVED");
    const after = part("employees", "160003");
    assert.deepEqual(
      [after.state, after.ledgerPaise, after.partiesPaise, after.stray],
      ["EQUAL", 240000, 240000, []],
    );
    assert.equal(
      list("employees").rows.find((r) => r.id === "E1003").advancePaise,
      240000,
    );
    refused(() => give("E1003"), 409, /voucher for this line already/);
    // The line that took it back is no line to place.
    const back = row(
      "SELECT l.id FROM fin_journal_lines l JOIN fin_vouchers v ON v.journal_id=l.journal_id WHERE v.id=? AND l.employee_code IS NULL",
      v.id,
    ).id;
    refused(() => give("E1003", naveen, back), 409, /taken back already/);
    // Another line that is still without its party is the only one shown.
    voucher([
      ["160003", 7000],
      ["150002", -7000, { reference: "150002" }],
    ]);
    assert.deepEqual(
      stray().map((l) => l.netPaise),
      [7000],
    );
  }));
test("a party on the account of another kind is a difference with its name", () =>
  inside(() => {
    // The site costs of before the ERP name the client on the account Suppliers.
    const own = part("suppliers", "230001");
    assert.equal(own.state, "DIFFERENCE");
    assert.deepEqual(
      [...new Set(own.stray.map((l) => l.reason))],
      ["WRONG_PARTY"],
    );
    assert.equal(sum(own.stray, "netPaise"), own.differencePaise);
    // Two differences of one ledger do not cancel each other.
    voucher([
      ["230005", 5000],
      ["230007", -5000],
    ]);
    const l = ledger("subcontractors");
    assert.deepEqual([l.state, l.differencePaise], ["DIFFERENCE", 10000]);
  }));
test("Party 360 of Bhavani: retention, advance left and the guarantee", () => {
  const x = party("subcontractors", "BHC"),
    of = (role) => x.holds.find((h) => h.role === role);
  assert.equal(of("RETENTION").paise, 79097500);
  assert.equal(of("ADVANCE").paise, 52773000);
  // They are from before the ERP: the books do not have them yet, and say so.
  assert.equal(of("RETENTION").books, 0);
  assert.deepEqual(
    x.guarantees.map((b) => [b.side, b.validTo, b.amountPaise]),
    [["THEIRS", "2027-03-31", null]],
  );
  assert.equal(x.party.msme, "SMALL");
  assert.equal(x.party.pan, "••••••007A");
  assert.equal(x.party.gstStatus, "ACTIVE");
  assert.equal(x.orders[0].no, "WOP-0001");
  assert.equal(x.orders[0].valuePaise, 2109680000);
});
test("the papers of the module and the balance of the party stand beside each other", () =>
  inside(() => {
    seedMaterial(now);
    const x = party("subcontractors", "BHC"),
      bill = row("SELECT * FROM ctr_bills WHERE reference='SRA-0001'");
    assert.deepEqual(
      x.bills.waiting.map((b) => [b.no, b.amountPaise]),
      [["SRA-0001", bill.net_paise]],
    );
    // A bill counts from its approval on, and is late after its due day.
    db.prepare(
      "UPDATE ctr_bills SET state='APPROVED',approved_on='2026-12-10',due_on='2026-12-15',billed_on='2026-11-10' WHERE id=?",
    ).run(bill.id);
    const y = party("subcontractors", "BHC");
    assert.deepEqual(
      [y.bills.openPaise, y.overduePaise, y.bills.rows[0].lateDays],
      [bill.net_paise, bill.net_paise, 3],
    );
    assert.deepEqual(
      y.bills.ageing.map((b) => b.paise),
      [0, bill.net_paise, 0, 0],
    );
    assert.equal(
      list("subcontractors").rows.find((r) => r.id === "BHC").overduePaise,
      bill.net_paise,
    );
    // What was paid is not open.
    db.prepare("UPDATE ctr_bills SET paid_paise=100 WHERE id=?").run(bill.id);
    assert.equal(
      party("subcontractors", "BHC").bills.openPaise,
      bill.net_paise - 100,
    );
  }));
test("the statement of a party runs from its opening to the balance, on every edge of a period", () =>
  inside(() => {
    voucher(
      [
        ["560015", 700000],
        ["230003", -700000, bhavani],
      ],
      { postingDate: "2026-11-30" },
    );
    voucher([
      ["230003", 200000, bhavani],
      ["150002", -200000, bhavani],
    ]);
    const read = (q) =>
        statement(now, actor(lakshmi), "subcontractors", "BHC", q),
      year = read({}),
      december = read({ from: "2026-12-01", to: "2026-12-31" });
    for (const x of [year, december]) {
      assert.equal(
        x.openingPaise + x.debitPaise - x.creditPaise,
        x.closingPaise,
      );
      assert.equal(x.rows.at(-1).balancePaise, x.closingPaise);
      assert.equal(sum(x.accounts, "netPaise"), x.closingPaise);
    }
    assert.equal(year.openingPaise, 0);
    assert.equal(december.openingPaise, -700000);
    // The last day of a period is in it, and in no other.
    const last = read({ from: "2026-11-01", to: "2026-11-30" });
    assert.equal(last.rows.length, 1);
    assert.equal(last.closingPaise, -700000);
    assert.equal(party("subcontractors", "BHC").balancePaise, -500000);
    // The paper has the same lines and sums, opening and closing around them.
    const sheet = statementSheet(now, actor(lakshmi), "subcontractors", "BHC", {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    assert.equal(sheet.rows.length, december.rows.length + 2);
    assert.deepEqual(
      [sheet.totals.debit, sheet.totals.credit],
      [december.debitPaise, december.creditPaise],
    );
    assert.match(sheet.notes, /Order WOP-0001, value ₹2,10,96,800\.00/);
    assert.equal(
      party("subcontractors", "BHC").money.lastPaid.paidPaise,
      200000,
    );
    refuses(() => read({ from: "2026-12-02", to: "2026-12-01" }), 422);
  }));
test("tax that is cut in the year stands on the page, on both sides", () =>
  inside(() => {
    voucher([
      ["230003", 12345, bhavani],
      ["240010", -12345, bhavani],
    ]);
    // A cut of the year before does not count.
    db.exec("UPDATE core_financial_years SET state='Open'");
    voucher(
      [
        ["230003", 999, bhavani],
        ["240010", -999, bhavani],
      ],
      { postingDate: "2026-03-31" },
    );
    const { tax } = party("subcontractors", "BHC");
    assert.deepEqual([tax.year, tax.tdsByUsPaise], ["2026-27", 12345]);
  }));
test("open papers without a match: the oldest are settled first, and their sum is the balance", () => {
  const line = (no, net) => ({
      sourceNo: no,
      day: "2026-12-01",
      debit: net > 0 ? net : 0,
      credit: net < 0 ? -net : 0,
    }),
    rows = [line("A", -100), line("B", -50), line("P", 120), line("C", -30)],
    open = openItems(rows, -60);
  assert.deepEqual(
    open.map((o) => [o.no, o.openPaise]),
    [
      ["B", 30],
      ["C", 30],
    ],
  );
  assert.deepEqual(openItems(rows, 0), []);
});
test("a paper that was taken back is not open", () =>
  inside(() => {
    const before = party("suppliers", "SKA").bills.rows.map((b) => b.no),
      { id } = voucher(
        [
          ["560015", 4000],
          [
            "230001",
            -4000,
            { partner: { code: "SKA", name: "Sai Krishna Aggregates" } },
          ],
        ],
        { postingDate: "2026-12-06" },
      );
    assert.equal(
      party("suppliers", "SKA").bills.rows.length,
      before.length + 1,
    );
    reverseJournal(books(), id, { reason: "Entered twice" });
    assert.deepEqual(
      party("suppliers", "SKA").bills.rows.map((b) => b.no),
      before,
    );
  }));
test("Deccan answers another figure: both stay, with the reason of the difference", () => {
  const { rows } = listLetters(now, actor(lakshmi), { asOf: "2026-09-30" });
  assert.equal(rows.length, 1);
  const x = getLetter(now, actor(lakshmi), rows[0].id);
  assert.deepEqual(
    [x.party.id, x.state, x.balancePaise, x.theirPaise, x.differencePaise],
    ["DTT", "DIFFERS", -1864000000, -1924000000, -60000000],
  );
  assert.equal(x.unexplainedPaise, 0);
  assert.match(x.differences[0].text, /DTT\/880/);
  assert.deepEqual([x.sentOn, x.sentHow], ["2026-10-03", "POST"]);
  // Our figure is the one of the books on that day, and nobody changes it.
  assert.equal(sum(x.items, "openPaise"), 1864000000);
  assert.throws(
    () =>
      db
        .prepare(
          "UPDATE fin_balance_confirmations SET balance_paise=1 WHERE id=?",
        )
        .run(x.id),
    /never changed/,
  );
  const sheet = letterSheet(now, actor(lakshmi), x.id);
  assert.match(sheet.notes, /we owe you ₹1,86,40,000\.00 on 30 Sept? 2026/);
});
test("a letter goes its way: made, sent by a person, answered once", () =>
  inside(() => {
    const me = actor(naveen),
      ask = (b, k = "k1") =>
        makeLetter(now, me, { type: "suppliers", id: "SKA", ...b }, k),
      x = ask({ asOf: "2026-12-18" });
    // No invoice yet, so nothing is due; what was received stands beside it.
    assert.deepEqual([x.state, x.balancePaise], ["MADE", 0]);
    assert.deepEqual(x.holds, [{ role: "UNBILLED", paise: -80649000 }]);
    refuses(() => ask({ asOf: "2026-12-18" }, "k2"), 409);
    refuses(() => ask({ asOf: "2026-12-19" }, "k3"), 422);
    refuses(() => ask({ id: "NOBODY" }, "k4"), 404);
    refuses(
      () => makeLetter(now, me, { type: "employees", id: "E1003" }, "k5"),
      422,
    );
    const reply = (b) => letterReply(now, me, x.id, b);
    refuses(() => reply({ answer: "AGREED", repliedBy: "Sai Krishna" }), 409);
    refuses(() => letterSent(now, me, x.id, { how: "PIGEON" }), 422);
    refuses(
      () => letterSent(now, me, x.id, { how: "HAND", on: "2026-12-17" }),
      422,
    );
    letterSent(now, me, x.id, { how: "HAND" });
    assert.equal(reply({ answer: "NO_REPLY" }).state, "NO_REPLY");
    // Their figure must be another one, and its lines are figures.
    refuses(
      () => reply({ answer: "DIFFERS", repliedBy: "S", theirPaise: 0 }),
      422,
    );
    refuses(
      () =>
        reply({
          answer: "DIFFERS",
          repliedBy: "S",
          theirPaise: -5,
          items: [{ text: "", amountPaise: 1 }],
        }),
      422,
    );
    const differs = reply({
      answer: "DIFFERS",
      repliedBy: "Sai Krishna",
      theirPaise: -80649000,
      items: [{ text: "Invoice SKA/2291", amountPaise: -60000000 }],
    });
    assert.equal(differs.unexplainedPaise, -20649000);
    refuses(() => reply({ answer: "NO_REPLY" }), 409);
    assert.equal(differs.balancePaise, 0);
    assert.equal(
      reply({ answer: "AGREED", repliedBy: "Sai Krishna" }).theirPaise,
      0,
    );
    refuses(() => reply({ answer: "NO_REPLY" }), 409);
    refuses(() => letterSent(now, me, x.id, { how: "HAND" }), 409);
    // Every step is in the log of changes.
    const { count } = row(
      "SELECT count(*) count FROM core_audit WHERE entity='fin_balance_confirmations' AND record_id=?",
      x.id,
    );
    assert.equal(count, 5);
    // Switched off, no letter is made.
    db.exec(`INSERT INTO fin_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value)
      VALUES('bcf','CLS','2026-12-18','test','2026-12-18','test','fin.opt.balance_confirmation','{"on":false}')`);
    refuses(() => ask({ id: "DTT", asOf: "2026-12-18" }, "k6"), 409);
  }));
test("the run after a quarter makes each missing letter once and sends nothing", () =>
  inside(() => {
    const at = (time) => ({ ...now, clock: () => Date.parse(time) }),
      letters = () =>
        all(
          "SELECT party_code code,state,source,as_of FROM fin_balance_confirmations WHERE as_of='2026-12-31' ORDER BY party_code",
        );
    // A fresh handle of the database: the run looks once a day.
    assert.equal(scheduledPartyLetters(at("2027-01-01T01:00:00Z")), 4);
    assert.deepEqual(
      letters().map((x) => [x.code, x.state, x.source]),
      [
        ["CL-LDL", "MADE", "RUN"],
        ["CL-NHAI", "MADE", "RUN"],
        ["DTT", "MADE", "RUN"],
        ["SKA", "MADE", "RUN"],
      ],
    );
    assert.equal(quarterLetters(books(), "2026-12-31"), 0);
    assert.equal(scheduledPartyLetters(at("2027-01-20T01:00:00Z")), 0);
  }));
test("the check of the night is kept once a day, and the card of the rules reads it", () =>
  inside(() => {
    assert.ok(scheduledPartyCheck(now) > 0);
    assert.equal(scheduledPartyCheck(now), 0);
    const { night } = check();
    assert.equal(night.day, "2026-12-18");
    assert.equal(night.differences, 3);
    const card = rulesHealth(now, actor(lakshmi)).rules.find(
      (r) => r.key === "SUBLEDGERS",
    );
    assert.equal(card.state, "FAILING");
    assert.equal(card.count, 3);
    assert.ok(card.lines.some((l) => Math.abs(l.differencePaise) === 240000));
  }));
test("two partners with one PAN are shown as a possible duplicate and stay two", () =>
  inside(() => {
    const s = books(),
      of = (code) =>
        row(
          "SELECT * FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND code=?",
          code,
        ),
      pan = JSON.parse(of("BHC").details).statutory.pan,
      other = of("SKA"),
      details = JSON.parse(other.details);
    assert.equal(sameNumbers(s, partners(s)).size, 0);
    db.prepare("UPDATE mdm_catalog SET details=? WHERE id=?").run(
      JSON.stringify({
        ...details,
        statutory: { gstins: [], documents: {}, ...details.statutory, pan },
      }),
      other.id,
    );
    assert.deepEqual(party("subcontractors", "BHC").party.twice, [
      { code: "SKA", name: "Sai Krishna Aggregates", by: "PAN" },
    ]);
    assert.equal(partners(s).size, new Set(partners(s).keys()).size);
  }));
test("rights: no right, another project, salaries and the letters", () =>
  inside(() => {
    for (const read of [
      () => check("ramesh.p"),
      () => list("clients", "ramesh.p"),
      () => party("clients", "CL-LDL", "ramesh.p"),
      () => listLetters(now, actor("ramesh.p")),
    ])
      refuses(read, 403);
    refuses(() => list("friends"), 404);
    refuses(() => party("clients", "BHC"), 404);
    // The CFO reads the letters and sends none.
    assert.equal(listLetters(now, actor("suresh.b")).can.send, false);
    refuses(
      () =>
        makeLetter(
          now,
          actor("suresh.b"),
          { type: "suppliers", id: "SKA" },
          "z",
        ),
      403,
    );
    // An accountant of the bridge alone sees the bridge alone.
    db.prepare(
      "DELETE FROM iam_assignments WHERE user_id='CLS:naveen.k' AND project_id IS NOT 'NH44-B'",
    ).run();
    refuses(() => check(naveen, { projectId: lake }), 403);
    const { sum: net } = row(
      "SELECT sum(l.debit_paise-l.credit_paise) sum FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE a.code='140001' AND l.project_id=? AND j.posting_date<='2026-12-18'",
      road,
    );
    assert.equal(part("clients", "140001", naveen).ledgerPaise, net);
    assert.deepEqual(
      list("clients", naveen).rows.map((r) => r.id),
      ["CL-NHAI"],
    );
    assert.equal(party("subcontractors", "BHC", naveen).orders.length, 0);
    // A letter speaks for the whole company.
    refuses(() => listLetters(now, actor(naveen)), 403);
  }));
test("salary figures are hidden from a person who may not see salaries", () => {
  const may = (who) =>
    actor(who).permissions?.includes("pay.salary.view") ?? null;
  const x = list("employees", naveen).rows[0],
    y = list("employees", lakshmi).rows[0];
  if (may(naveen) === false) assert.equal(x.balancePaise, null);
  // Whoever sees them sees the figure of the books.
  for (const r of [x, y])
    if (r.balancePaise !== null)
      assert.equal(
        r.balancePaise,
        row(
          "SELECT sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code IN ('240002','240003') AND l.employee_code=?",
          r.id,
        ).n,
      );
});
test("a module of a later step gives the open bills of its parties", () => {
  const g = { s: books(), a: actor(lakshmi), codes: [lake], deps: now },
    old = (x, day) => factsOf(x, "suppliers", day),
    kept = old(g, "2026-12-18");
  assert.ok(kept.get("SKA").orders.length);
  // Until then the papers of the books stand for the bills, without a due day.
  assert.deepEqual(
    [
      party("suppliers", "SKA").bills.from,
      party("suppliers", "SKA").overduePaise,
      party("suppliers", "SKA").bills.openPaise,
    ],
    ["BOOKS", null, 80649000],
  );
  const bill = {
      no: "SKA/2291",
      kind: "Bill",
      project: lake,
      day: "2026-11-01",
      due: "2026-12-01",
      amountPaise: 500,
      openPaise: 500,
    },
    end = registerPartyFacts(
      "suppliers",
      () => new Map([["SKA", { ...kept.get("SKA"), bills: [bill] }]]),
    );
  try {
    const x = party("suppliers", "SKA");
    assert.deepEqual([x.bills.from, x.overduePaise], ["MODULE", 500]);
  } finally {
    end();
  }
  assert.equal(party("suppliers", "SKA").bills.from, "BOOKS");
});
test("the routes answer, print, and refuse on the server", async () => {
  const call = await login(lakshmi),
    x = await call("fin/subledgers/check?date=2026-12-18");
  assert.deepEqual(
    x.ledgers.map((l) => l.type),
    Object.keys(partyLedgers),
  );
  const { rows } = await call("fin/parties?type=subcontractors");
  assert.ok(rows.some((r) => r.id === "BHC"));
  assert.equal(
    (await call("fin/parties/subcontractors/BHC")).party.name,
    "Bhavani Constructions",
  );
  const st = await call("fin/parties/suppliers/SKA/statement");
  assert.equal(st.closingPaise, -80649000);
  const pdf = await call(
    "fin/parties/suppliers/SKA/statement?format=pdf&from=2026-04-01&to=2026-12-31",
  );
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const made = await call(
    "fin/balance-confirmations",
    "POST",
    { type: "clients", id: "CL-LDL", asOf: "2026-12-18" },
    201,
    "one-letter",
  );
  // The same request again answers the same letter.
  const again = await call(
    "fin/balance-confirmations",
    "POST",
    { type: "clients", id: "CL-LDL", asOf: "2026-12-18" },
    201,
    "one-letter",
  );
  assert.equal(again.id, made.id);
  const letter = await call(
    "fin/balance-confirmations/" + made.id + "/print?format=pdf",
  );
  assert.equal(letter.subarray(0, 4).toString(), "%PDF");
  await call(
    "fin/balance-confirmations/" + made.id + "/reply",
    "PUT",
    { answer: "AGREED", repliedBy: "Lakeview" },
    409,
  );
  await call("fin/balance-confirmations/" + made.id + "/sent", "PUT", {
    how: "EMAIL",
  });
  const agreed = await call(
    "fin/balance-confirmations/" + made.id + "/reply",
    "PUT",
    { answer: "AGREED", repliedBy: "Lakeview" },
  );
  assert.equal(agreed.state, "AGREED");
  const none = await login("ramesh.p");
  for (const path of [
    "fin/subledgers/check",
    "fin/parties",
    "fin/parties/clients/CL-LDL",
    "fin/parties/clients/CL-LDL/statement",
    "fin/balance-confirmations",
    "fin/balance-confirmations/" + made.id,
    "fin/balance-confirmations/" + made.id + "/print",
  ])
    await none(path, "GET", undefined, 403);
  await none(
    "fin/balance-confirmations",
    "POST",
    { type: "clients", id: "CL-LDL" },
    403,
  );
});
