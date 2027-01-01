import { createHash } from "node:crypto";
import {
  books,
  creditWords,
  manualReasons,
  sideOf,
  voucherStates,
  voucherTypes,
} from "../../../../shared/finBooks.js";
import { fullDate } from "../../../../shared/longDate.js";
import { cash } from "../../../../shared/rupees.js";
import { ownReport } from "../../core/ownedReports.js";
import { reportPaper } from "../../core/reportPaper.js";
import { check } from "../../eng/validators.js";
import { readBook } from "./books.js";
import { ledger, most } from "./ledger.js";
import { trialBalance } from "./trial.js";
import { listVouchers } from "./vouchers.js";
// The Excel and PDF of the books, in the report standard of the ERP.
const column = (key, label, width, type = undefined) => ({
  key,
  label,
  width,
  ...(type && { type }),
});
const sided = (paise) =>
  paise == null ? "" : (cash(Math.abs(paise)) + " " + sideOf(paise)).trim();
const noSalary = (d) =>
  check(!d.hidden, 403, "Salary figures are for people who may see salaries");
const short = (list) =>
  check(list.length <= most, 422, "Choose a shorter period for the file");
const ledgerColumns = [
  column("day", "Date", 12),
  column("voucher", "Voucher", 15),
  column("words", "Narration", 56),
  column("debit", "Debit", 18, "money"),
  column("credit", "Credit", 18, "money"),
  column("balance", "Balance", 22),
];
function ledgerRows(x, from, to) {
  noSalary(x);
  short(x.lines);
  return [
    {
      day: fullDate(from),
      voucher: "",
      words: "Opening balance",
      balance: sided(x.openingPaise),
    },
    ...x.lines.map((l) => ({
      day: fullDate(l.day),
      voucher: l.journal.number,
      words: l.narration,
      debit: l.debitPaise || null,
      credit: l.creditPaise || null,
      balance: sided(l.balancePaise),
    })),
    {
      day: fullDate(to),
      voucher: "",
      words: "Closing balance",
      balance: sided(x.closingPaise),
    },
  ];
}
const ledgerTotals = (list) => ({
  day: "Total",
  debit: list.reduce((n, x) => n + x.debitPaise, 0),
  credit: list.reduce((n, x) => n + x.creditPaise, 0),
});
const nameOf = (x) =>
  x.bank
    ? [x.bank.code, x.bank.name, "ending " + x.bank.last4]
        .filter(Boolean)
        .join(" · ")
    : x.account + " · " + x.accountName;
const bookSheets = {
  day: voucherSheet,
  journal: voucherSheet,
  cash: accountSheet,
  bank: accountSheet,
  purchase: taxSheet,
  sales: taxSheet,
};
function voucherSheet(d) {
  noSalary(d);
  short(d.rows);
  return {
    columns: [
      column("day", "Date", 12),
      column("voucher", "Voucher", 15),
      column("type", "Type", 16),
      column("words", "Narration", 62),
      column("amount", "Debit and credit", 20, "money"),
      column("state", "Status", 16),
    ],
    rows: d.rows.map((r) => ({
      day: fullDate(r.day),
      voucher: r.number,
      type: voucherTypes[r.type],
      words: [r.narration, r.reason, r.maker].filter(Boolean).join(" · "),
      amount: r.amountPaise,
      state: { POSTED: "Posted", REVERSED: "Reversed", REVERSAL: "Reversal" }[
        r.state
      ],
    })),
    totals: { day: "Total", amount: d.totalPaise },
  };
}
function accountSheet(d) {
  return {
    columns: ledgerColumns,
    rows: d.accounts.flatMap((x) => [
      { day: "", voucher: "", words: nameOf(x) },
      ...ledgerRows(x, d.from, d.to),
    ]),
    totals: ledgerTotals(d.accounts),
  };
}
function taxSheet(d) {
  return {
    columns: [
      column("day", "Date", 12),
      column("number", "Number", 15),
      column("invoice", "Invoice", 20),
      column("party", "Party", 30),
      column("gstin", "GSTIN of the party", 19),
      column("own", "Our GSTIN", 19),
      column("taxable", "Taxable value", 17, "money"),
      column("cgst", "CGST", 15, "money"),
      column("sgst", "SGST", 15, "money"),
      column("igst", "IGST", 15, "money"),
      column("total", "Total", 17, "money"),
      column("credit", "GST credit", 15, "money"),
      column("word", "Credit", 18),
    ],
    rows: d.rows.map((r) => ({
      day: fullDate(r.day),
      number: r.number,
      invoice: r.invoiceNo,
      party: r.party,
      gstin: r.partyGstin ?? "",
      own: r.ourGstin ?? "",
      taxable: r.taxablePaise,
      cgst: r.cgstPaise,
      sgst: r.sgstPaise,
      igst: r.igstPaise,
      total: r.totalPaise,
      credit: r.creditPaise,
      word: creditWords[r.credit],
    })),
    totals: {
      day: "Total",
      taxable: d.totals.taxablePaise,
      cgst: d.totals.cgstPaise,
      sgst: d.totals.sgstPaise,
      igst: d.totals.igstPaise,
      total: d.totals.totalPaise,
      credit: d.totals.creditPaise,
    },
  };
}
const sheets = {
  "fin-book"(deps, a, q) {
    const d = readBook(deps, a, q.book, { ...q, all: true });
    return {
      title: books[d.book],
      from: d.from,
      to: d.to,
      filters: {
        book: d.book,
        gstin: d.gstin ?? undefined,
        manual: q.manual === "true" ? "true" : undefined,
      },
      name: d.gstin ?? "",
      ...bookSheets[d.book](d),
    };
  },
  "fin-ledger"(deps, a, q) {
    const d = ledger(deps, a, { ...q, all: true });
    check(d.ledger, 422, "Choose an account");
    return {
      title: "Ledger",
      name: nameOf(d.ledger),
      from: d.from,
      to: d.to,
      filters: { account: d.ledger.account, dims: q.dims || undefined },
      columns: ledgerColumns,
      rows: ledgerRows(d.ledger, d.from, d.to),
      totals: {
        ...ledgerTotals([d.ledger]),
        balance: sided(d.ledger.closingPaise),
      },
    };
  },
  "fin-trial-balance"(deps, a, q) {
    const d = trialBalance(deps, a, q);
    noSalary(d);
    const t = d.totals;
    return {
      title: "Trial balance",
      name: "",
      from: d.from,
      to: d.to,
      filters: {},
      columns: [
        column("account", "Account", 12),
        column("name", "Name", 40),
        column("schedule", "Schedule", 34),
        column("opening", "Opening balance", 22),
        column("debit", "Debit", 20, "money"),
        column("credit", "Credit", 20, "money"),
        column("closing", "Closing balance", 22),
      ],
      rows: d.rows.map((r) => ({
        account: r.account ?? "",
        name: r.name,
        schedule: r.schedule?.name ?? "",
        opening: sided(r.openingPaise),
        debit: r.debitPaise || null,
        credit: r.creditPaise || null,
        closing: sided(r.closingPaise),
      })),
      totals: {
        account: "Total",
        debit: t.debitPaise,
        credit: t.creditPaise,
        closing: d.balanced ? "Balanced" : sided(d.differencePaise),
      },
      notes:
        "Closing balances: debit " +
        cash(t.closingDebitPaise) +
        ", credit " +
        cash(t.closingCreditPaise),
    };
  },
  "fin-manual-vouchers"(deps, a, q) {
    const d = listVouchers(deps, a, q);
    return {
      title: "Manual vouchers by reason and person",
      name: "",
      from: d.month + "-01",
      to: new Date(
        Date.UTC(Number(d.month.slice(0, 4)), Number(d.month.slice(5)), 0),
      )
        .toISOString()
        .slice(0, 10),
      filters: { month: d.month },
      columns: [
        column("reason", "Reason", 24),
        column("maker", "Entered by", 22),
        column("number", "Number", 15),
        column("voucher", "Voucher", 15),
        column("day", "Date", 12),
        column("words", "Narration", 56),
        column("amount", "Amount", 18, "money"),
        column("state", "Status", 20),
      ],
      rows: [...d.rows]
        .sort(
          (x, y) =>
            x.reason.localeCompare(y.reason) ||
            String(x.maker).localeCompare(String(y.maker)) ||
            x.number.localeCompare(y.number),
        )
        .map((v) => ({
          reason:
            manualReasons[v.reason] +
            (v.reasonWords ? ": " + v.reasonWords : ""),
          maker: v.maker ?? "",
          number: v.number,
          voucher: v.journal?.number ?? "",
          day: fullDate(v.day),
          words: v.narration,
          amount: v.totalPaise,
          state: voucherStates[v.state],
        })),
      totals: {
        reason: "Total in the books",
        amount: d.reasons.reduce((n, r) => n + r.paise, 0),
      },
    };
  },
};
/** A sheet with its print of the figures. The download log reads it again. */
export function bookSheet(deps, a, key, q) {
  const sheet = sheets[key](deps, a, q),
    result = {
      key,
      logKey: key,
      projectId: q.projectId && q.projectId !== "all" ? q.projectId : "all",
      asOf: sheet.to,
      ...sheet,
      filters: Object.fromEntries(
        Object.entries(sheet.filters).filter(([, v]) => v !== undefined),
      ),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function bookFile(deps, a, key, q) {
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, a, bookSheet(deps, a, key, q), {
    ...q,
    id: undefined,
  });
}
ownReport("fin-books", bookSheet);
