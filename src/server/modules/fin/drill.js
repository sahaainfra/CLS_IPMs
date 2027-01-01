import { postingsView } from "../../../shared/finPostings.js";
import { traceFlag, traceView } from "../../../shared/finTrace.js";
import { can } from "../../platform/authz/index.js";
import { projectRows } from "../proj/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { finScope } from "./access.js";
import { salaryFree } from "./salary.js";
import { paperLinks, placesOf } from "./trace.js";
// The lines of the books behind any figure of Accounts, with the paper of each.
// Every page uses this one answer, so a figure and its lines are always the same
// sum.
export const drillColumns = {
  project: "l.project_id",
  wbs: "l.wbs_code",
  costCode: "l.cost_code",
  budgetLine: "l.budget_line_id",
  costCentre: "l.cost_centre",
  profitCentre: "l.profit_centre",
  branch: "l.branch",
  site: "l.site",
  department: "l.department",
  employee: "l.employee_code",
  machine: "l.machine_id",
  partner: "l.partner_code",
  gstin: "l.gstin",
  store: "l.store_id",
  itemCategory: "l.item_category",
  reference: "l.reference",
  event: "l.event_name",
  figure: "l.figure",
  module: "j.module",
  journal: "j.id",
};
export const drillKeys = Object.keys(drillColumns);
export function dimsOf(text) {
  if (!text) return [];
  let given;
  try {
    given = JSON.parse(text);
  } catch {
    /* It is refused below. */
  }
  check(
    given &&
      typeof given === "object" &&
      !Array.isArray(given) &&
      Object.entries(given).every(
        ([key, v]) =>
          Object.hasOwn(drillColumns, key) &&
          (v === null || (typeof v === "string" && v.length <= 200)),
      ),
    422,
    "Choose dimensions of the books",
  );
  return Object.entries(given);
}
const size = 100,
  most = 10000;
export function drill(deps, a, q = {}) {
  const s = finScope(deps, a, traceView, traceFlag);
  check(can(a, postingsView), 403, "Finance access denied");
  const dims = dimsOf(q.dims),
    to = q.to || today(deps),
    from = q.from || null,
    // One account, or a schedule or a group with all the accounts below it.
    account = q.account
      ? s.one(
          "SELECT id,code,name,level FROM fin_accounts WHERE company_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          String(q.account),
        )
      : null;
  check(q.account || dims.length, 422, "Choose an account");
  check(!q.account || account, 404, "Account not found");
  check(
    date(to) && (!from || (date(from) && from <= to)),
    422,
    "Choose the first and the last day",
  );
  // A line without a project belongs to the company: only a person with the right
  // in the whole company sees it.
  const allowed = (projectId) =>
      can(a, traceView, { projectId }) && can(a, postingsView, { projectId }),
    codes = projectRows(s.deps.db, s.c, allowed).map((p) => p.code),
    company = allowed(null);
  const asked = dims.find(([key]) => key === "project")?.[1];
  check(asked == null || codes.includes(asked), 403, "Project access denied");
  const where = [
      "l.company_id=?",
      "j.posting_date<=?",
      "(l.project_id IN (SELECT value FROM json_each(?)) OR (l.project_id IS NULL AND ?))",
    ],
    values = [s.c, to, JSON.stringify(codes), Number(company)];
  if (from) {
    where.push("j.posting_date>=?");
    values.push(from);
  }
  if (account) {
    where.push(
      `l.account_id IN (WITH RECURSIVE t(id) AS (SELECT ? UNION SELECT c.id FROM fin_accounts c JOIN t ON c.parent_id=t.id) SELECT id FROM t)`,
    );
    values.push(account.id);
  }
  for (const [key, v] of dims)
    if (v === null) where.push(drillColumns[key] + " IS NULL");
    else {
      where.push(drillColumns[key] + "=?");
      values.push(v);
    }
  const base = `FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id WHERE ${where.join(" AND ")}`,
    sums = s.all(
      `SELECT j.module,l.project_id,count(*) n,sum(l.debit_paise) debit,sum(l.credit_paise) credit ${base} GROUP BY 1,2`,
      ...values,
    ),
    // One salary in the lines hides the sums of all of them.
    free = sums.every((r) => salaryFree(a, r.module, r.project_id)),
    total = (k) => (free ? sums.reduce((n, r) => n + r[k], 0) : null),
    count = sums.reduce((n, r) => n + r.n, 0),
    all = q.all === "true",
    page = all ? 1 : Math.max(1, Number.parseInt(q.page, 10) || 1),
    take = all ? most : size;
  check(!all || count <= most, 422, "Choose a shorter period for the file");
  const lines = s.all(
      `SELECT l.*,c.code account,c.name account_name,j.number,j.posting_date,j.kind,j.module,j.source_type,j.source_id,j.source_no,j.narration ${base}
       ORDER BY j.posting_date DESC,j.number DESC,l.line_no LIMIT ? OFFSET ?`,
      ...values,
      take,
      (page - 1) * take,
    ),
    paper = paperLinks(
      s,
      a,
      lines.map((l) => ({ type: l.source_type, id: l.source_id })),
    );
  const debitPaise = total("debit"),
    creditPaise = total("credit");
  return {
    account: account && {
      code: account.code,
      name: account.name,
      level: account.level,
    },
    dims: Object.fromEntries(dims),
    from,
    to,
    count,
    page,
    more: page * take < count,
    hidden: !free,
    debitPaise,
    creditPaise,
    // Above zero is a debit balance.
    netPaise: free ? debitPaise - creditPaise : null,
    lines: lines.map((l) => {
      const shown = salaryFree(a, l.module, l.project_id),
        doc = paper(l.source_type, l.source_id);
      return {
        id: l.id,
        journal: { id: l.journal_id, number: l.number, kind: l.kind },
        day: l.posting_date,
        account: l.account,
        accountName: l.account_name,
        debitPaise: shown ? l.debit_paise : null,
        creditPaise: shown ? l.credit_paise : null,
        ...placesOf(l),
        ...(!shown && { employee: null, partner: null }),
        paper: doc,
      };
    }),
  };
}
