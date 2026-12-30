import {
  kindOf,
  partiesFlag,
  partiesView,
  partyLedgers,
} from "../../../../shared/finParties.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { projectRows } from "../../proj/index.js";
import { finScope } from "../access.js";
import { salaryFree } from "../salary.js";
// The party ledgers. No ledger is kept twice: each one is read from the posted
// lines of its control accounts, by the party that stands on the line.
const partyColumn = {
  partner: "l.partner_code",
  employee: "l.employee_code",
  machine: "l.machine_id",
  // A line names its bank account by the code of the account in `reference`,
  // until the pages of cash and bank give it a place of its own.
  bank: "l.reference",
};
/** Who reads, and which projects. A line without a project belongs to the
 * company: only a person with the right in the whole company sees it. */
export function partyScope(deps, a, projectId = "all") {
  const s = finScope(deps, a, partiesView, partiesFlag),
    allowed = projectRows(deps.db, s.c, (p) =>
      can(a, partiesView, { projectId: p }),
    ),
    asked = projectId && projectId !== "all" ? String(projectId) : null;
  check(
    !asked || allowed.some((p) => p.code === asked),
    403,
    "Project access denied",
  );
  const projects = asked ? allowed.filter((p) => p.code === asked) : allowed;
  return {
    deps,
    a,
    s,
    projects,
    codes: projects.map((p) => p.code),
    company: !asked && can(a, partiesView, { projectId: null }),
  };
}
/** The whole company, for the run of the night. */
export const nightScope = (s) => ({
  deps: s.deps,
  a: null,
  s,
  codes: null,
  company: true,
});
const free = (g, module, project) => !g.a || salaryFree(g.a, module, project);
export const ledgerOf = (type) => {
  check(
    Object.hasOwn(partyLedgers, String(type)),
    404,
    "Choose a party ledger",
  );
  return partyLedgers[type];
};
// The lines of these accounts that the person may see, up to a day.
function from(g, ledger, accounts, { start = null, to }) {
  return {
    sql: `FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id
     WHERE l.company_id=? AND c.code IN (SELECT value FROM json_each(?)) AND j.posting_date<=? AND (? IS NULL OR j.posting_date>=?)
     AND (? OR l.project_id IN (SELECT value FROM json_each(?)) OR (l.project_id IS NULL AND ?))`,
    values: [
      g.s.c,
      JSON.stringify(accounts),
      to,
      start,
      start,
      Number(g.codes === null),
      JSON.stringify(g.codes ?? []),
      Number(g.company),
    ],
    party: partyColumn[ledger.key],
  };
}
/** The sums of a ledger by account, party, module and project. */
export function sums(g, ledger, accounts, period) {
  const { sql, values, party } = from(g, ledger, accounts, period);
  return g.s
    .all(
      `SELECT c.code account,c.name accountName,${party} party,j.module,l.project_id project,count(*) n,sum(l.debit_paise-l.credit_paise) net ${sql} GROUP BY 1,2,3,4,5`,
      ...values,
    )
    .map((r) => ({ ...r, free: free(g, r.module, r.project) }));
}
/** The lines behind them, the oldest first. `party` null: lines without one. */
export function lines(g, ledger, accounts, period, party) {
  const f = from(g, ledger, accounts, period);
  return g.s
    .all(
      `SELECT l.id,l.line_no line,l.debit_paise debit,l.credit_paise credit,l.project_id project,l.partner_name partner,${f.party} party,c.code account,c.name accountName,
         j.id journalId,j.number,j.posting_date day,j.kind,j.module,j.source_type sourceType,j.source_id sourceId,j.source_no sourceNo,j.narration,j.reverses_id reverses ${f.sql}
         AND ${party === null ? f.party + " IS NULL" : f.party + "=?"} ORDER BY j.posting_date,j.number,l.line_no`,
      ...f.values,
      ...(party === null ? [] : [party]),
    )
    .map((r) => ({ ...r, free: free(g, r.module, r.project) }));
}
/** Lines without the journals that were taken back, and without what took them
 * back: together they are nothing. */
export function standingLines(rows) {
  const back = new Set(rows.map((l) => l.reverses).filter(Boolean));
  return rows.filter((l) => !l.reverses && !back.has(l.journalId));
}
const registered = (s) =>
  new Set(
    s
      .all(
        "SELECT DISTINCT p.code FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND r.deleted_at IS NULL",
        s.c,
      )
      .map((r) => r.code),
  );
/** Every partner of the master once, with the ledgers that it belongs to. A
 * supplier that is registered as a subcontractor has both.
 * @returns {Map<string,any>} */
export function partners(s) {
  const firms = registered(s),
    of = new Map();
  for (const r of s.all(
    "SELECT code,name,project_id,details,state FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code,project_id",
    s.c,
  )) {
    const known = of.get(r.code);
    if (known) {
      known.projects.push(r.project_id);
      continue;
    }
    const f = JSON.parse(r.details),
      types = new Set([kindOf(f.kind)]);
    if (firms.has(r.code)) types.add("subcontractors");
    of.set(r.code, {
      code: r.code,
      name: r.name,
      kind: f.kind,
      row: r,
      details: f,
      types,
      projects: [r.project_id],
    });
  }
  return of;
}
/** The parties of a kind by the word that a line carries. A line with another
 * word stands on the wrong account. @returns {Map<string,any>} */
export function partiesOf(s, type) {
  switch (ledgerOf(type).key) {
    case "partner":
      return new Map([...partners(s)].filter(([, p]) => p.types.has(type)));
    case "employee":
      return new Map(
        s
          .all(
            "SELECT code,name,project_id project,kind FROM hr_people WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
            s.c,
          )
          .map((r) => [r.code, r]),
      );
    case "machine":
      return new Map(
        s
          .all(
            "SELECT id,code,name,project_id project FROM plant_machines WHERE company_id=?",
            s.c,
          )
          .map((r) => [r.id, r]),
      );
    default:
      return new Map(
        s
          .all(
            "SELECT b.code,k.bank name,b.number_last4 last4 FROM fin_bank_accounts b JOIN mdm_banks k ON k.id=b.bank_id WHERE b.company_id=? AND b.deleted_at IS NULL",
            s.c,
          )
          .map((r) => [r.code, r]),
      );
  }
}
