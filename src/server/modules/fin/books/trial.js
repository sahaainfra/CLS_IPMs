import { yearStart } from "../../../../shared/finBooks.js";
import { date } from "../../hr/validators.js";
import { salaryFree } from "../salary.js";
import { bookScope, days, seen } from "./access.js";
import { oneYear, yearly } from "./ledger.js";
// The trial balance: every account with what it brought into the period, its
// debits and credits and what stands there at the end, under the schedules of
// Schedule III. What income and cost left in earlier years stands in one line.
const earlier = {
  code: null,
  name: "Result of the earlier years",
  kind: "EQUITY",
};
/** GET /fin/trial-balance */
export function trialBalance(deps, a, q = {}) {
  const g = bookScope(deps, a, q.projectId),
    { s } = g,
    { from, to } = days(
      deps,
      q.date ? { from: q.from, to: q.date } : q,
      (to) => (date(to) ? yearStart(to) : to),
    ),
    start = oneYear(from, to),
    mine = seen(g, "l"),
    sums = s.all(
      `SELECT l.account_id id,j.module,l.project_id,j.posting_date<?1 before,j.posting_date<?2 old,sum(l.debit_paise) debit,sum(l.credit_paise) credit
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=?3 AND j.posting_date<=?4 AND ${mine.sql.replace("?", "?5").replace(/\?(?!\d)/, "?6")} GROUP BY 1,2,3,4,5`,
      from,
      start,
      s.c,
      to,
      ...mine.values,
    ),
    tree = new Map(
      s
        .all(
          "SELECT id,code,name,kind,parent_id FROM fin_accounts WHERE company_id=? AND deleted_at IS NULL",
          s.c,
        )
        .map((r) => [r.id, r]),
    );
  const rows = new Map(),
    rowOf = (id) => {
      const x = id ? tree.get(id) : earlier,
        up = x.parent_id ? tree.get(x.parent_id) : null,
        top = up?.parent_id ? tree.get(up.parent_id) : null;
      if (!rows.has(id))
        rows.set(id, {
          account: x.code,
          name: x.name,
          kind: x.kind,
          schedule: up && { code: up.code, name: up.name },
          group: top && { code: top.code, name: top.name },
          opening: 0,
          debit: 0,
          credit: 0,
          free: true,
        });
      return rows.get(id);
    };
  for (const r of sums) {
    const past = r.old && yearly(tree.get(r.id).kind),
      x = rowOf(past ? null : r.id);
    if (r.before) x.opening += r.debit - r.credit;
    else {
      x.debit += r.debit;
      x.credit += r.credit;
    }
    x.free &&= salaryFree(a, r.module, r.project_id);
  }
  const list = [...rows.values()].sort(
      (x, y) =>
        "ELAIX".indexOf(order[x.kind]) - "ELAIX".indexOf(order[y.kind]) ||
        String(x.account ?? "9").localeCompare(String(y.account ?? "9")),
    ),
    free = list.every((x) => x.free),
    sum = (read) => list.reduce((n, x) => n + Math.max(0, read(x)), 0),
    closing = (x) => x.opening + x.debit - x.credit,
    totals = {
      openingDebitPaise: sum((x) => x.opening),
      openingCreditPaise: sum((x) => -x.opening),
      debitPaise: sum((x) => x.debit),
      creditPaise: sum((x) => x.credit),
      closingDebitPaise: sum(closing),
      closingCreditPaise: sum((x) => -closing(x)),
    },
    difference =
      Math.abs(totals.closingDebitPaise - totals.closingCreditPaise) +
      Math.abs(totals.debitPaise - totals.creditPaise);
  return {
    from,
    to,
    // The books as a whole are equal. One project may have an entry whose other
    // side stands in another project or in the company.
    balanced: difference === 0,
    wholeCompany: !g.asked && g.company,
    differencePaise: free
      ? totals.closingDebitPaise - totals.closingCreditPaise
      : null,
    hidden: !free,
    totals: free ? totals : null,
    rows: list.map(({ opening, debit, credit, free: own, ...x }) => ({
      ...x,
      openingPaise: own ? opening : null,
      debitPaise: own ? debit : null,
      creditPaise: own ? credit : null,
      closingPaise: own ? opening + debit - credit : null,
    })),
  };
}
const order = {
  ASSET: "A",
  LIABILITY: "L",
  EQUITY: "E",
  INCOME: "I",
  EXPENSE: "X",
};
