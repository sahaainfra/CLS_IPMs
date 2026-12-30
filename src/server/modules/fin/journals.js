import { emit, defineEvent } from "../../platform/events/index.js";
import { transaction } from "../../platform/db/index.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check } from "../eng/validators.js";
import { postingsRun } from "../../../shared/finPostings.js";
import { centreBook } from "./centres/places.js";
// The general journal: the only writer of fin_journals and fin_journal_lines.
// A journal balances to the paisa, is never changed after its posting (triggers
// of the database hold both), and is put right by a reversal, a journal of its
// own. Nothing else in the application writes these two tables.
const doc = [
  "projectId",
  "docId",
  "docNo",
  "sourceType",
  "sourceId",
  "reversesId",
];
defineEvent("fin.journal.posted", { module: "fin", fields: doc });
/** @type {Map<string,(s:any,projectId:string|null,day:string)=>string|null>} */
const locks = new Map();
/** The month close joins here: `read` answers why a day is closed for a project,
 * or null while it is open. Every posting asks every lock. */
export const registerPeriodLock = (name, read) => {
  locks.set(name, read);
  return () => locks.delete(name);
};
// A day counts when its financial year is there and open. A line without a
// project belongs to the company: no year of the company may be closed then.
registerPeriodLock("FINANCIAL_YEAR", (s, projectId, day) => {
  const years = s.all(
    "SELECT state,year_code FROM core_financial_years WHERE company_id=?1 AND (?2 IS NULL OR project_id=?2) AND ?3 BETWEEN starts_on AND ends_on AND deleted_at IS NULL",
    s.c,
    projectId,
    day,
  );
  const closed = years.find((y) => y.state !== "Open");
  return closed ? closed.year_code : years.length ? null : day.slice(0, 7);
});
/** The closed period of a day, or null. */
export function closedPeriod(s, projectId, day) {
  for (const read of locks.values()) {
    const word = read(s, projectId, day);
    if (word) return word;
  }
  return null;
}
const columns = {
  project: "project_id",
  wbs: "wbs_code",
  costCode: "cost_code",
  budgetLine: "budget_line_id",
  costCentre: "cost_centre",
  profitCentre: "profit_centre",
  branch: "branch",
  site: "site",
  department: "department",
  employee: "employee_code",
  machine: "machine_id",
  gstin: "gstin",
  store: "store_id",
  itemCategory: "item_category",
  reference: "reference",
  event: "event_name",
  figure: "figure",
};
/** The dimensions of a line, as `writeJournal` takes them. */
export const lineDimensions = Object.keys(columns);
/**
 * Writes one journal. `lines`: accountId, debitPaise or creditPaise, side (the
 * side of the rule), partner {code,name} and the dimensions above. It answers
 * the id and the number. It is called inside a transaction.
 * @param {any} s @param {any} j
 */
export function writeJournal(s, j) {
  const { db } = s.deps,
    { lines } = j;
  check(db.isTransaction, 500, "A journal is written with its paper");
  const debit = lines.reduce((n, l) => n + (l.debitPaise ?? 0), 0),
    credit = lines.reduce((n, l) => n + (l.creditPaise ?? 0), 0);
  check(
    lines.length > 1 &&
      debit > 0 &&
      debit === credit &&
      Number.isSafeInteger(debit),
    422,
    "Debit and credit of a journal are equal",
  );
  for (const p of new Set([
    j.projectId ?? null,
    ...lines.map((l) => l.project ?? null),
  ])) {
    const closed = closedPeriod(s, p, j.postingDate);
    check(!closed, 409, "The period of " + j.postingDate + " is closed");
  }
  const series = j.voucherType ?? "JV";
  ensureSeries(db, {
    companyId: s.c,
    series,
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: postingsRun,
  });
  const number = issueNumber(db, {
      companyId: s.c,
      series,
      // The number belongs to the year of the entry, not to the day of the click.
      at: new Date(j.postingDate + "T06:30:00Z"),
    }),
    id = s.save("fin_journals", {
      project_id: j.projectId ?? null,
      number,
      voucher_type: series,
      kind: j.kind,
      posting_date: j.postingDate,
      module: j.module,
      source_type: j.sourceType,
      source_id: j.sourceId,
      source_no: j.sourceNo,
      source_key: j.sourceKey,
      posting_no: j.postingNo ?? 1,
      narration: j.narration,
      rules: JSON.stringify(j.rules ?? []),
      debit_paise: debit,
      credit_paise: credit,
      line_count: lines.length,
      reverses_id: j.reversesId ?? null,
      reason: j.reason ?? null,
    });
  // Every line of cost or income gets its centres here, whoever writes it. A
  // reversal keeps those of the line that it takes back.
  const own = j.kind === "REVERSAL" ? () => ({}) : centreBook(s),
    placeOf = (l) => {
      const { costCentre = null, profitCentre = null, office } = own(l);
      return {
        // A line of the head office carries no project.
        ...(office && { project_id: null }),
        cost_centre: l.costCentre ?? costCentre,
        profit_centre: l.profitCentre ?? profitCentre,
      };
    };
  lines.forEach((l, i) =>
    s.save("fin_journal_lines", {
      journal_id: id,
      line_no: i + 1,
      account_id: l.accountId,
      debit_paise: l.debitPaise ?? 0,
      credit_paise: l.creditPaise ?? 0,
      rule_side: l.side ?? (l.debitPaise ? "DR" : "CR"),
      partner_code: l.partner?.code ?? null,
      partner_name: l.partner?.name ?? null,
      ...Object.fromEntries(
        Object.entries(columns).map(([k, column]) => [column, l[k] ?? null]),
      ),
      ...placeOf(l),
    }),
  );
  emit(s.deps, { companyId: s.c, userId: s.me }, "fin.journal.posted", {
    projectId: j.projectId ?? null,
    docId: id,
    docNo: number,
    sourceType: j.sourceType,
    sourceId: j.sourceId,
    reversesId: j.reversesId ?? null,
  });
  return { id, number };
}
export const journalLines = (s, id) =>
  s.all(
    "SELECT l.*,a.code account,a.name account_name FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id=? AND l.journal_id=? ORDER BY l.line_no",
    s.c,
    id,
  );
/** A journal of the same amounts on the other side, once. The posted journal
 * stays as it is. */
export function reverseJournal(s, id, { reason, postingDate }) {
  const j = s.find("fin_journals", id);
  check(j, 404, "Journal not found");
  check(j.kind !== "REVERSAL", 409, "A reversal is not reversed");
  check(
    !s.one(
      "SELECT 1 FROM fin_journals WHERE company_id=? AND reverses_id=?",
      s.c,
      id,
    ),
    409,
    "The journal is reversed already",
  );
  check(String(reason ?? "").trim(), 422, "Give the reason");
  return writeJournal(s, {
    projectId: j.project_id,
    voucherType: j.voucher_type,
    kind: "REVERSAL",
    postingDate: postingDate ?? j.posting_date,
    module: j.module,
    sourceType: j.source_type,
    sourceId: j.source_id,
    sourceNo: j.source_no,
    sourceKey: j.source_key,
    postingNo: j.posting_no,
    narration: "Reversal of " + j.number + ": " + j.narration,
    rules: JSON.parse(j.rules),
    reversesId: j.id,
    reason: String(reason).trim(),
    lines: journalLines(s, id).map((l) => ({
      accountId: l.account_id,
      debitPaise: l.credit_paise,
      creditPaise: l.debit_paise,
      side: l.rule_side,
      partner: l.partner_name
        ? { code: l.partner_code, name: l.partner_name }
        : null,
      ...Object.fromEntries(
        Object.entries(columns).map(([k, column]) => [k, l[column]]),
      ),
    })),
  });
}
/** Journals that count: no reversal and not reversed. `j` is the alias. */
export const standing =
  "j.kind<>'REVERSAL' AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id)";
/** The journal of a paper, or null. */
export const journalOf = (s, sourceType, sourceId) =>
  s.all(
    `SELECT j.* FROM fin_journals j WHERE j.company_id=? AND j.source_type=? AND j.source_id=? AND ${standing} ORDER BY j.posting_date,j.number`,
    s.c,
    sourceType,
    String(sourceId),
  );
/** The balance of an account to a day, debit less credit, in paise. Reversals
 * count: they take back what they reverse. */
export const balanceOf = (
  s,
  account,
  { to = "9999-12-31", projectId = null, partner = null } = {},
) =>
  s.one(
    `SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
     WHERE l.company_id=?1 AND a.code=?2 AND j.posting_date<=?3 AND (?4 IS NULL OR l.project_id=?4) AND (?5 IS NULL OR l.partner_code=?5)`,
    s.c,
    account,
    to,
    projectId,
    partner,
  ).n;
export const inTransaction = (deps, run) =>
  deps.db.isTransaction ? run() : transaction(deps.db, run);
