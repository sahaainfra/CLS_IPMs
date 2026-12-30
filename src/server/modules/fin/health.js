import {
  accountOptions,
  settingsFlag as flag,
  settingsRight as right,
} from "../../../shared/finOptions.js";
import { partiesPath } from "../../../shared/finParties.js";
import { postingsPath } from "../../../shared/finPostings.js";
import { today } from "../updates/store.js";
import { finScope } from "./access.js";
import { optionValue, visibleProjects } from "./options.js";
// The five rules of the books (docs/erp/ACCOUNTS_RULES.md), each with one word:
// it passes, it fails with a count, or it cannot be checked yet. A rule never
// says that it passes when the thing it checks is not there.
/** One party ledger and its control account. `read(s)` answers the parts that
 * must be equal: [{name, ledgerPaise, controlPaise}].
 * @type {Map<string,{label:string,read:(s:any)=>{name:string,ledgerPaise:number,controlPaise:number}[]}>} */
export const subledgers = new Map();
export const registerSubledger = (key, label, read) => {
  subledgers.set(key, { label, read });
  return () => subledgers.delete(key);
};
/** The dated master behind a tax figure that an option needs, by the name in
 * `figure` of the option. `read(s, day)` says whether a value counts that day.
 * @type {Map<string,(s:any,day:string)=>boolean>} */
export const taxFigures = new Map();
export const registerTaxFigure = (name, read) => {
  taxFigures.set(name, read);
  return () => taxFigures.delete(name);
};
const line = (text, n) => ({ text, n });
const answer = (key, label, count, lines, path = null, checked = true) => ({
  key,
  label,
  state: !checked ? "NOT_CHECKED" : count ? "FAILING" : "PASSING",
  count,
  lines: lines.filter((l) => l.n !== 0),
  path,
});
function posted(s, codes) {
  const r = s.one(
    `SELECT COALESCE(SUM(state='FAILED'),0) failed,COALESCE(SUM(state='WAITING'),0) waiting,COALESCE(SUM(state='PICKED'),0) picked
     FROM core_posting_queue q WHERE company_id=? AND deleted_at IS NULL AND journal_id IS NULL AND project_id IN (SELECT value FROM json_each(?))
     AND NOT EXISTS(SELECT 1 FROM fin_posting_log g WHERE g.queue_id=q.id AND g.result='MEMO')`,
    s.c,
    codes,
  );
  return answer(
    "POSTED_ONCE",
    "Every approved paper enters the books once",
    r.failed + r.waiting + r.picked,
    [
      line("Failed: {n}", r.failed),
      line("Waiting for an entry in the books: {n}", r.waiting + r.picked),
    ],
    postingsPath,
  );
}
function equal(s) {
  const label = "Party ledgers equal their control account";
  if (!optionValue(s, "fin.opt.subledger_daily_check").on)
    return answer("SUBLEDGERS", label, 0, [line("The daily check is switched off")], null, false);
  const read = [...subledgers.values()].map((l) => ({ ...l, parts: l.read(s) }));
  // Before the first journal there is nothing to compare.
  if (!read.some((l) => l.parts.length))
    return answer("SUBLEDGERS", label, 0, [line("There is no general ledger yet")], null, false);
  const wrong = read.flatMap((l) =>
    l.parts
      .filter((p) => p.ledgerPaise !== p.controlPaise)
      .map((p) => ({
        text: l.label,
        name: p.name,
        differencePaise: p.ledgerPaise - p.controlPaise,
      })),
  );
  return answer("SUBLEDGERS", label, wrong.length, wrong, partiesPath);
}
// Only a financial year can be closed today. The months close on a later page.
function closed(s, codes, day) {
  const r = s.one(
    `SELECT COALESCE(SUM(q.journal_id IS NOT NULL AND q.picked_at>y.closed_at),0) entered,
       COALESCE(SUM(q.journal_id IS NULL AND q.state='FAILED' AND substr(q.updated_at,1,7)=?),0) refused,COUNT(DISTINCT y.id) touched
     FROM core_posting_queue q JOIN (SELECT id,company_id,project_id,starts_on,ends_on,updated_at closed_at FROM core_financial_years WHERE state='Closed' AND deleted_at IS NULL) y
       ON y.company_id=q.company_id AND y.project_id=q.project_id AND q.posting_date BETWEEN y.starts_on AND y.ends_on
     WHERE q.company_id=? AND q.deleted_at IS NULL AND q.project_id IN (SELECT value FROM json_each(?))`,
    day.slice(0, 7),
    s.c,
    codes,
  );
  return answer(
    "CLOSED_PERIOD",
    "Nothing enters a closed period",
    r.entered + r.refused,
    r.entered + r.refused
      ? [
          line("Entered in a closed year: {n}", r.entered),
          line("Refused this month: {n}", r.refused),
        ]
      : [line("Nothing was refused this month")],
  );
}
function editLog(s) {
  const last = s.one(
      "SELECT ok FROM core_audit_checks WHERE company_id=? AND deleted_at IS NULL ORDER BY checked_on DESC LIMIT 1",
      s.c,
    ),
    open = s.one(
      `SELECT COUNT(*) n FROM core_audit a WHERE a.company_id=? AND a.entity LIKE 'fin%'
       AND NOT EXISTS(SELECT 1 FROM core_audit_chain c WHERE c.audit_id=a.id)`,
      s.c,
    ).n,
    // A finance change without its line in the log would be a change nobody sees.
    silent = s.one(
      `SELECT COUNT(*) n FROM fin_changes c WHERE c.company_id=? AND c.deleted_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM core_audit a WHERE a.company_id=c.company_id AND a.entity='fin_changes' AND a.record_id=c.id)`,
      s.c,
    ).n,
    broken = last?.ok === 0 ? 1 : 0;
  return answer(
    "EDIT_LOG",
    "The edit log is always on",
    broken + open + silent,
    broken + open + silent
      ? [
          line("The last check of the log found a changed line", broken || 0),
          line("Lines outside the log: {n}", open + silent),
        ]
      : [line("Nobody can switch it off")],
  );
}
function taxMasters(s, day) {
  const names = new Set();
  for (const o of accountOptions)
    if (
      o.figure &&
      !o.from &&
      optionValue(s, o.key).on &&
      !taxFigures.get(o.figure)?.(s, day)
    )
      names.add(o.figure);
  // A party with a TDS section that the master does not know on this day.
  const parties = s.one(
    `SELECT COUNT(*) n FROM mdm_catalog p WHERE p.company_id=? AND p.page='partners' AND p.state='APPROVED' AND p.deleted_at IS NULL
     AND COALESCE(json_extract(p.details,'$.tds'),'')<>'' AND NOT EXISTS(SELECT 1 FROM mdm_tds_sections t WHERE t.company_id=p.company_id
       AND t.code=json_extract(p.details,'$.tds') AND t.effective_from<=? AND t.deleted_at IS NULL)`,
    s.c,
    day,
  ).n;
  return answer(
    "TAX_MASTERS",
    "Every tax figure comes from a dated master",
    names.size + parties,
    [
      ...[...names].map((text) => line(text)),
      line("Parties with a TDS section that is not in the master: {n}", parties),
    ],
    "/admin/master-data/common/tds-sections",
  );
}
export function rulesHealth(deps, a) {
  const s = finScope(deps, a, right, flag),
    day = today(deps),
    codes = JSON.stringify(visibleProjects(s, a).map((p) => p.code));
  return {
    day,
    rules: [
      posted(s, codes),
      equal(s),
      closed(s, codes, day),
      editLog(s),
      taxMasters(s, day),
    ],
  };
}
