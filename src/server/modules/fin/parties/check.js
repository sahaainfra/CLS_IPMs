import {
  checkOption,
  partiesFlag,
  partyLedgers,
  strayReasons,
} from "../../../../shared/finParties.js";
import { isEnabled } from "../../core/flags.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { atomic, store, today } from "../../updates/store.js";
import { can } from "../../../platform/authz/index.js";
import { vouchersCreate } from "../../../../shared/finBooks.js";
import { registerSubledger } from "../health.js";
import { optionValue } from "../options.js";
import { placedType } from "../books/party.js";
import { lines, nightScope, partiesOf, partyScope, sums } from "./ledgers.js";
// Every control account against its parties: the balance of the account, the sum
// of the parties, and the lines that stand in no party ledger.
const table = "fin_subledger_checks",
  most = 50;
const add = (rows) => rows.reduce((n, r) => n + r.net, 0);
// The vouchers that give a line its party: what is done up to a day is no longer
// shown, and one that waits stands at its line.
function placing(s, to) {
  const done = new Set(),
    waits = new Map();
  for (const v of s.all(
    "SELECT id,number,state,voucher_on,places_line_id line,journal_id FROM fin_vouchers WHERE company_id=? AND places_line_id IS NOT NULL AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
    s.c,
  ))
    if (v.state !== "APPROVED")
      waits.set(v.line, { id: v.id, number: v.number });
    else if (v.voucher_on <= to) done.add(v.line).add(v.journal_id);
  return { done, waits };
}
/** One ledger on a day. A sum with a salary in it is hidden from a person who may
 * not see salaries. A difference shows when its own lines hold no salary. */
export function checkLedger(g, type, to, { detail = true } = {}) {
  const ledger = partyLedgers[type],
    known = partiesOf(g.s, type),
    codes = Object.keys(ledger.accounts),
    { done, waits } = detail
      ? placing(g.s, to)
      : { done: new Set(), waits: new Map() },
    rows = sums(g, ledger, codes, { to }),
    accounts = g.s
      .all(
        "SELECT code,name FROM fin_accounts WHERE company_id=? AND code IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY code",
        g.s.c,
        JSON.stringify(codes),
      )
      .map(({ code, name }) => {
        const own = rows.filter((r) => r.account === code),
          stray = own.filter((r) => !known.has(r.party)),
          open = own.every((r) => r.free),
          shown = stray.every((r) => r.free),
          difference = add(stray);
        return {
          account: code,
          name,
          role: ledger.accounts[code],
          state: !own.length ? "EMPTY" : difference ? "DIFFERENCE" : "EQUAL",
          ledgerPaise: open ? add(own) : null,
          partiesPaise: open ? add(own) - difference : null,
          differencePaise: shown ? difference : null,
          strayCount: stray.reduce((n, r) => n + r.n, 0),
          stray:
            detail && difference
              ? [...new Set(stray.map((r) => r.party))]
                  .flatMap((party) => lines(g, ledger, [code], { to }, party))
                  .filter((l) => !done.has(l.id) && !done.has(l.journalId))
                  .slice(0, most)
                  .map((l) => ({
                    id: l.id,
                    journal: { id: l.journalId, number: l.number },
                    day: l.day,
                    paper: l.sourceNo,
                    narration: l.free ? l.narration : l.sourceNo,
                    project: l.project,
                    netPaise: l.free ? l.debit - l.credit : null,
                    party: l.party ? (l.partner ?? l.party) : null,
                    reason: l.party ? "WRONG_PARTY" : "NO_PARTY",
                    voucher: waits.get(l.id) ?? null,
                    canPlace:
                      l.free &&
                      !waits.has(l.id) &&
                      !!placedType(code) &&
                      can(g.a, vouchersCreate, { projectId: l.project }),
                  }))
              : [],
        };
      }),
    wrong = accounts.filter((x) => x.state === "DIFFERENCE");
  return {
    type,
    label: ledger.label,
    state: accounts.every((x) => x.state === "EMPTY")
      ? "EMPTY"
      : wrong.length
        ? "DIFFERENCE"
        : "EQUAL",
    // Two differences of two accounts never cancel each other.
    differencePaise: wrong.some((x) => x.differencePaise === null)
      ? null
      : wrong.reduce((n, x) => n + Math.abs(x.differencePaise), 0),
    accounts,
  };
}
const dayOf = (deps, day) => {
  const to = day || today(deps);
  check(date(to), 422, "Check the date");
  return to;
};
/** GET /fin/subledgers/check */
export function subledgerCheck(deps, a, q = {}) {
  const g = partyScope(deps, a, q.projectId),
    day = dayOf(deps, q.date),
    last = g.s.one(
      `SELECT checked_on day,max(created_at) at,sum(difference_paise<>0) differences FROM ${table} WHERE company_id=? AND deleted_at IS NULL GROUP BY checked_on ORDER BY checked_on DESC LIMIT 1`,
      g.s.c,
    );
  return {
    day,
    on: optionValue(g.s, checkOption).on,
    reasons: strayReasons,
    ledgers: Object.keys(partyLedgers).map((type) => checkLedger(g, type, day)),
    // The night reads the whole company, so its answer is for its readers.
    night: g.company && last ? last : null,
  };
}
// The check of the night. A day has one answer: it is written once.
const lastRun = new WeakMap();
export function scheduledPartyCheck(deps) {
  const { db } = deps,
    day = today(deps);
  if (lastRun.get(db) === day) return 0;
  let written = 0;
  for (const { id } of db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const s = store(deps, { companyId: id, userId: "system" });
    if (
      !isEnabled(db, partiesFlag, deps.config.mode, id) ||
      !optionValue(s, checkOption).on ||
      !s.one("SELECT 1 FROM fin_journals WHERE company_id=? LIMIT 1", id) ||
      s.one(
        `SELECT 1 FROM ${table} WHERE company_id=? AND checked_on=? LIMIT 1`,
        id,
        day,
      )
    )
      continue;
    atomic(db, () => {
      const g = nightScope(s);
      for (const type of Object.keys(partyLedgers))
        for (const x of checkLedger(g, type, day, { detail: false }).accounts)
          if (x.state !== "EMPTY") {
            s.save(table, {
              checked_on: day,
              ledger: type,
              account_code: x.account,
              ledger_paise: x.ledgerPaise,
              parties_paise: x.partiesPaise,
              difference_paise: x.differencePaise,
              stray_lines: x.strayCount,
            });
            written++;
          }
    });
  }
  lastRun.set(db, day);
  return written;
}
// The health card of the books reads the same check. An account without a line is
// not named there: a rule never passes for a thing that is not there.
for (const [type, ledger] of Object.entries(partyLedgers))
  registerSubledger("PARTY_" + type, ledger.label, (s) =>
    checkLedger(nightScope(s), type, today(s.deps), { detail: false })
      .accounts.filter((x) => x.state !== "EMPTY")
      .map((x) => ({
        name: x.name,
        ledgerPaise: x.partiesPaise,
        controlPaise: x.ledgerPaise,
      })),
  );
