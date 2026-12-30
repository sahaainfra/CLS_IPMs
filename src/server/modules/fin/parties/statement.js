import { createHash } from "node:crypto";
import { partyStatementKey, sideOf } from "../../../../shared/finParties.js";
import { fullDate } from "../../../../shared/longDate.js";
import { cash } from "../../../../shared/rupees.js";
import { reportPaper } from "../../core/reportPaper.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { today } from "../../updates/store.js";
import { lines, sums } from "./ledgers.js";
import { partyAt, yearStart } from "./party.js";
import { factsOf } from "./registers.js";
// The statement of account of a party: what stood open before, every paper with
// its reference, and what stands open at the end. It is read from the books, so
// its end is the balance of the party on that day.
export const sided = (paise) =>
  paise == null ? "" : (cash(Math.abs(paise)) + " " + sideOf(paise)).trim();
/** GET /fin/parties/:type/:id/statement */
export function statement(deps, a, type, id, q = {}) {
  const g = partyAt(deps, a, type, id, q.projectId),
    { ledger, key, party } = g,
    to = q.to || today(deps),
    from = q.from || yearStart(to),
    codes = Object.keys(ledger.accounts);
  check(date(from) && date(to) && from <= to, 422, "Check the dates");
  const all = sums(g, ledger, codes, { to }).filter((r) => r.party === key),
    rows = lines(g, ledger, codes, { start: from, to }, key),
    // One salary in the statement hides its sums from who may not see it.
    free = all.every((r) => r.free),
    end = all.reduce((n, r) => n + r.net, 0),
    moved = rows.reduce((n, l) => n + l.debit - l.credit, 0),
    opening = end - moved;
  let balance = opening;
  const facts = factsOf(g, type, to).get(key);
  return {
    party: { type, id: key, code: party.code, name: party.name },
    one: ledger.one,
    from,
    to,
    hidden: !free,
    openingPaise: free ? opening : null,
    debitPaise: free ? rows.reduce((n, l) => n + l.debit, 0) : null,
    creditPaise: free ? rows.reduce((n, l) => n + l.credit, 0) : null,
    closingPaise: free ? end : null,
    accounts: [...Map.groupBy(all, (r) => r.account).values()].map((own) => ({
      account: own[0].account,
      name: own[0].accountName,
      role: ledger.accounts[own[0].account],
      netPaise: free ? own.reduce((n, r) => n + r.net, 0) : null,
    })),
    rows: rows.map((l) => {
      balance += l.debit - l.credit;
      return {
        id: l.id,
        day: l.day,
        journal: { id: l.journalId, number: l.number },
        paper: l.sourceNo,
        narration: l.free ? l.narration : l.sourceNo,
        reversal: !!l.reverses,
        project: l.project,
        account: l.account,
        accountName: l.accountName,
        debitPaise: free ? l.debit : null,
        creditPaise: free ? l.credit : null,
        balancePaise: free ? balance : null,
      };
    }),
    orders: facts?.orders ?? [],
    waiting: facts?.waiting ?? [],
  };
}
const column = (key, label, width, type = undefined) => ({
  key,
  label,
  width,
  ...(type && { type }),
});
function summary(d) {
  return d.orders.map((o) =>
    d.party.type === "clients"
      ? [
          "Contract " + o.no,
          "sent " + cash(o.billedPaise),
          "certified " + cash(o.certifiedPaise),
          "received " + cash(o.receivedPaise),
          "held back " + cash(o.deductionsPaise),
        ].join(", ")
      : [
          "Order " + o.no,
          "value " + cash(o.valuePaise),
          ...(o.billedPaise == null ? [] : ["billed " + cash(o.billedPaise)]),
          ...(o.retentionPaise == null
            ? []
            : [
                "retention " + cash(o.retentionPaise),
                "advance left " + cash(o.advancePaise),
              ]),
        ].join(", "),
  );
}
export function statementSheet(deps, a, type, id, q) {
  const d = statement(deps, a, type, id, q);
  check(!d.hidden, 403, "Salary figures are for people who may see salaries");
  const row = (day, paper, words, debit, credit, balance) => ({
      day,
      paper,
      words,
      debit,
      credit,
      balance: sided(balance),
    }),
    result = {
      key: "party-statement",
      logKey: partyStatementKey,
      projectId: q.projectId && q.projectId !== "all" ? q.projectId : "all",
      asOf: d.to,
      from: d.from,
      to: d.to,
      title: "Statement of account",
      name: d.party.name,
      filters: { type, party: d.party.id },
      columns: [
        column("day", "Date", 13),
        column("paper", "Paper", 22),
        column("words", "Particulars", 44),
        column("debit", "Debit", 18, "money"),
        column("credit", "Credit", 18, "money"),
        column("balance", "Balance", 22),
      ],
      rows: [
        row(
          fullDate(d.from),
          "",
          "Opening balance",
          null,
          null,
          d.openingPaise,
        ),
        ...d.rows.map((l) =>
          row(
            fullDate(l.day),
            l.paper + " · " + l.journal.number,
            l.accountName + (l.project ? " · " + l.project : ""),
            l.debitPaise || null,
            l.creditPaise || null,
            l.balancePaise,
          ),
        ),
        row(fullDate(d.to), "", "Closing balance", null, null, d.closingPaise),
      ],
      totals: {
        day: "Total",
        debit: d.debitPaise,
        credit: d.creditPaise,
        balance: sided(d.closingPaise),
      },
      notes: [
        ...d.accounts
          .filter((x) => x.netPaise)
          .map((x) => x.name + " " + sided(x.netPaise)),
        ...summary(d),
      ].join(" · "),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function statementFile(deps, a, type, id, q) {
  const asked = { format: "pdf", ...q };
  check(["pdf", "xlsx"].includes(asked.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, a, statementSheet(deps, a, type, id, asked), {
    ...asked,
    id: undefined,
  });
}
