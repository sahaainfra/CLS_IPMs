import {
  bankLedgers,
  cashAccounts,
  typeOfVoucher,
  yearStart,
} from "../../../../shared/finBooks.js";
import { check } from "../../eng/validators.js";
import { dimsOf, drillColumns } from "../drill.js";
import { salaryFree } from "../salary.js";
import { paperLinks, placesOf } from "../trace.js";
import { bookScope, days, seen } from "./access.js";
// The ledger of an account: what stood there before, each line with the balance
// after it, and what stands there at the end. The cash book and the bank book
// are ledgers of their accounts. Everything is read from the posted lines.
export const most = 5000;
const size = 100;
/** Income and cost start again with each financial year, and what they left goes
 * to the result of the earlier years. The other accounts carry their balance. */
export const yearly = (kind) => ["INCOME", "EXPENSE"].includes(kind);
export function oneYear(from, to) {
  check(
    yearStart(from) === yearStart(to),
    422,
    "Choose days of one financial year",
  );
  return yearStart(from);
}
/**
 * One account with its lines. `more` is a further condition as SQL with values.
 * @param {any} g
 * @param {{id:string,code:string,name:string,kind:string}} account
 * @param {{from:string,to:string,dims?:[string,any][],gstin?:string|null,more?:{sql:string,values:any[]}|null,page?:number,take?:number}} x */
export function accountLines(
  g,
  account,
  { from, to, dims = [], gstin = null, more = null, page = 1, take = size },
) {
  const { s, actor } = g,
    mine = seen(g, "l"),
    where = ["l.company_id=?", "l.account_id=?", "j.posting_date<=?", mine.sql],
    values = [s.c, account.id, to, ...mine.values];
  if (yearly(account.kind)) {
    where.push("j.posting_date>=?");
    values.push(oneYear(from, to));
  }
  for (const [key, v] of dims)
    if (v === null) where.push(drillColumns[key] + " IS NULL");
    else {
      where.push(drillColumns[key] + "=?");
      values.push(v);
    }
  if (gstin) {
    where.push("l.gstin=?");
    values.push(gstin);
  }
  if (more) {
    where.push(more.sql);
    values.push(...more.values);
  }
  const base = `FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id WHERE ${where.join(" AND ")}`,
    sums = s.all(
      `SELECT j.module,l.project_id,sum(CASE WHEN j.posting_date<?1 THEN l.debit_paise-l.credit_paise ELSE 0 END) opening,
        sum(CASE WHEN j.posting_date>=?1 THEN l.debit_paise ELSE 0 END) debit,sum(CASE WHEN j.posting_date>=?1 THEN l.credit_paise ELSE 0 END) credit,
        sum(j.posting_date>=?1) n ${numbered(base)} GROUP BY 1,2`,
      from,
      ...values,
    ),
    // One salary in the account hides its balances from who may not see it.
    free = sums.every((r) => salaryFree(actor, r.module, r.project_id)),
    total = (k) => sums.reduce((n, r) => n + r[k], 0),
    count = total("n"),
    lines = s.all(
      `SELECT * FROM (SELECT l.*,j.number,j.posting_date,j.kind,j.voucher_type,j.module,j.source_type,j.source_id,j.source_no,j.narration,
        sum(l.debit_paise-l.credit_paise) OVER (ORDER BY j.posting_date,j.number,l.line_no ROWS UNBOUNDED PRECEDING) running ${numbered(base)})
       WHERE posting_date>=?1 ORDER BY posting_date,number,line_no LIMIT ${Number(take)} OFFSET ${(page - 1) * take}`,
      from,
      ...values,
    );
  return {
    account: account.code,
    accountName: account.name,
    openingPaise: free ? total("opening") : null,
    debitPaise: free ? total("debit") : null,
    creditPaise: free ? total("credit") : null,
    closingPaise: free
      ? total("opening") + total("debit") - total("credit")
      : null,
    hidden: !free,
    count,
    page,
    more: page * take < count,
    lines: lines.map((l) => shown(g, l, free)),
  };
}
// The first value of the statements above is the first day of the page.
const numbered = (sql) => {
  let n = 1;
  return sql.replace(/\?/g, () => "?" + ++n);
};
function shown(g, l, free) {
  const open = salaryFree(g.actor, l.module, l.project_id);
  return {
    id: l.id,
    journal: { id: l.journal_id, number: l.number, kind: l.kind },
    type: typeOfVoucher(l),
    day: l.posting_date,
    source: { type: l.source_type, id: l.source_id, no: l.source_no },
    narration: open ? l.narration : l.source_no,
    debitPaise: open ? l.debit_paise : null,
    creditPaise: open ? l.credit_paise : null,
    balancePaise: free ? l.running : null,
    ...placesOf(l),
    ...(!open && { employee: null, partner: null }),
  };
}
/** Puts the paper of each line beside it, for a person who may open it. */
export function withPapers(g, parts) {
  const lines = parts.flatMap((p) => p.lines),
    paper = paperLinks(
      g.s,
      g.actor,
      lines.map((l) => l.source),
    );
  for (const l of lines) l.paper = paper(l.source.type, l.source.id);
  return parts;
}
const accountBy = (s, code) =>
  s.one(
    "SELECT id,code,name,kind FROM fin_accounts WHERE company_id=? AND code=? AND level='ACCOUNT' AND deleted_at IS NULL",
    s.c,
    code,
  );
const pageOf = (q) => Math.max(1, Number.parseInt(q.page, 10) || 1);
/** GET /fin/ledger */
export function ledger(deps, a, q = {}) {
  const g = bookScope(deps, a, q.projectId),
    { s } = g,
    { from, to } = days(deps, q, yearStart),
    accounts = s.all(
      "SELECT code,name FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND deleted_at IS NULL ORDER BY code",
      s.c,
    );
  if (!q.account) return { from, to, accounts, ledger: null };
  const account = accountBy(s, String(q.account));
  check(account, 404, "Account not found");
  const [one] = withPapers(g, [
    accountLines(g, account, {
      from,
      to,
      dims: dimsOf(q.dims),
      page: pageOf(q),
      ...(q.all === true && { page: 1, take: most + 1 }),
    }),
  ]);
  return { from, to, accounts, ledger: one };
}
/** The cash book: each cash account with its balance after each line. */
export function cashBook(g, period, take = size) {
  return withPapers(
    g,
    cashAccounts
      .map((code) => accountBy(g.s, code))
      .filter(Boolean)
      .map((x) => ({
        key: x.code,
        ...accountLines(g, x, { ...period, take }),
      })),
  );
}
/** The bank book: each bank account of the company. A line names its account in
 * its reference. Lines that name none stand apart, so that nothing is lost. */
export function bankBook(g, period, take = size) {
  const { s } = g,
    banks = s.all(
      "SELECT f.code,f.number_last4 last4,f.account_id,b.bank FROM fin_bank_accounts f LEFT JOIN mdm_banks b ON b.id=f.bank_id WHERE f.company_id=? AND f.deleted_at IS NULL ORDER BY f.is_main DESC,f.code",
      s.c,
    ),
    accounts = new Map(
      s
        .all(
          "SELECT id,code,name,kind FROM fin_accounts WHERE company_id=? AND deleted_at IS NULL AND (code IN (SELECT value FROM json_each(?)) OR id IN (SELECT account_id FROM fin_bank_accounts WHERE company_id=?)) ORDER BY code",
          s.c,
          JSON.stringify(bankLedgers),
          s.c,
        )
        .map((r) => [r.id, r]),
    );
  const named = banks.map((b) => ({
      key: b.code,
      bank: { code: b.code, name: b.bank, last4: b.last4 },
      ...accountLines(g, accounts.get(b.account_id), {
        ...period,
        take,
        more: { sql: "l.reference=?", values: [b.code] },
      }),
    })),
    open = [...accounts.values()]
      .map((x) => ({
        key: x.code,
        bank: null,
        ...accountLines(g, x, {
          ...period,
          take,
          more: {
            sql: "(l.reference IS NULL OR l.reference NOT IN (SELECT value FROM json_each(?)))",
            values: [
              JSON.stringify(
                banks.filter((b) => b.account_id === x.id).map((b) => b.code),
              ),
            ],
          },
        }),
      }))
      .filter((x) => x.count || x.openingPaise !== 0);
  return withPapers(g, [...named, ...open]);
}
