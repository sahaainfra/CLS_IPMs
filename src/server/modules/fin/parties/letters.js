import { createHash } from "node:crypto";
import {
  letterOption,
  lettersSend,
  letterStates,
  partiesFlag,
  partyLedgers,
  partyLetterKey,
  sentWays,
} from "../../../../shared/finParties.js";
import { fullDate } from "../../../../shared/longDate.js";
import { cash } from "../../../../shared/rupees.js";
import {
  statementFlag,
  statementView,
} from "../../../../shared/subStatements.js";
import { can } from "../../../platform/authz/index.js";
import { isEnabled } from "../../core/flags.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { reportPaper } from "../../core/reportPaper.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { atomic, instant, offset, store, today } from "../../updates/store.js";
import { optionValue } from "../options.js";
import { postingsRun } from "../../../../shared/finPostings.js";
import {
  ledgerOf,
  lines,
  nightScope,
  partiesOf,
  partyScope,
  standingLines,
  sums,
} from "./ledgers.js";
import { openItems, roleSums } from "./party.js";
// The letter that asks a party to confirm its balance on a day. The server makes
// it from the books and never sends it: a person sends the paper and says when and
// how. The answer of the party stands beside our figures, which never change.
const table = "fin_balance_confirmations",
  outside = ["clients", "suppliers", "subcontractors"],
  size = 100,
  most = 1000000000000000;
/** A letter speaks for the whole company, so its reader and its writer have
 * their right in the whole company. */
function letterScope(deps, a, right = null) {
  const g = partyScope(deps, a);
  check(g.company, 403, "Finance access denied");
  check(
    !right || can(a, right, { projectId: null }),
    403,
    "Finance access denied",
  );
  return g;
}
const names = (s, id) => (id ? (s.find("iam_users", id)?.name ?? null) : null);
const shown = (s, x) => ({
  id: x.id,
  version: x.version,
  reference: x.reference,
  type: x.ledger,
  party: { id: x.party_code, name: x.party_name },
  asOf: x.as_of,
  source: x.source,
  state: x.state,
  balancePaise: x.balance_paise,
  theirPaise: x.their_paise,
  // Their figure less ours, on the same side.
  differencePaise:
    x.their_paise == null ? null : x.their_paise - x.balance_paise,
  sentOn: x.sent_on,
  sentHow: x.sent_how,
  sentBy: names(s, x.sent_by),
  repliedOn: x.replied_on,
  repliedBy: x.replied_by,
  words: x.words,
});
const whole = (s, x) => {
  const items = JSON.parse(x.differences),
    difference = x.their_paise == null ? 0 : x.their_paise - x.balance_paise;
  return {
    ...shown(s, x),
    holds: JSON.parse(x.holds),
    items: JSON.parse(x.items),
    differences: items,
    unexplainedPaise: difference - items.reduce((n, i) => n + i.amountPaise, 0),
    madeAt: x.created_at,
    recordedBy: names(s, x.recorded_by),
  };
};
/** The letters of one party, for its page. */
export const lettersOf = (s, type, code) =>
  s
    .all(
      `SELECT * FROM ${table} WHERE company_id=? AND ledger=? AND party_code=? AND deleted_at IS NULL ORDER BY as_of DESC,reference DESC`,
      s.c,
      type,
      code,
    )
    .map((x) => shown(s, x));
// What the books say of a party on a day, kept in the letter as it was.
function figures(g, type, code, asOf) {
  const ledger = partyLedgers[type],
    codes = Object.keys(ledger.accounts),
    rows = sums(g, ledger, codes, { to: asOf }).filter((r) => r.party === code),
    { of, balance } = roleSums(ledger, rows),
    due = codes.filter((c) => ledger.accounts[c] === "BALANCE");
  return {
    balance,
    any: rows.some((r) => r.net),
    holds: Object.entries(of)
      .filter(([role, paise]) => role !== "BALANCE" && paise)
      .map(([role, paise]) => ({ role, paise })),
    items: openItems(
      standingLines(lines(g, ledger, due, { to: asOf }, code)),
      balance,
    ).map(({ no, day, project, amountPaise, openPaise }) => ({
      no,
      day,
      project,
      amountPaise,
      openPaise,
    })),
  };
}
function make(g, type, party, asOf, source, key) {
  const { s } = g,
    f = figures(g, type, party.code, asOf);
  ensureSeries(s.deps.db, {
    companyId: s.c,
    series: "BCF",
    createPermission: postingsRun,
  });
  return s.save(table, {
    reference: issueNumber(s.deps.db, {
      companyId: s.c,
      series: "BCF",
      requestKey: key,
      at: new Date(instant(s.deps)),
    }),
    ledger: type,
    party_code: party.code,
    party_name: party.name,
    as_of: asOf,
    source,
    balance_paise: f.balance,
    holds: JSON.stringify(f.holds),
    items: JSON.stringify(f.items),
  });
}
const open = (s, type, code, asOf) =>
  s.one(
    `SELECT reference FROM ${table} WHERE company_id=? AND ledger=? AND party_code=? AND as_of=? AND deleted_at IS NULL`,
    s.c,
    type,
    code,
    asOf,
  );
// Subcontracts asks its subcontractors itself. One day has one letter.
const asked = (s, code, asOf) =>
  s.one(
    `SELECT b.reference FROM ctr_balance_confirmations b JOIN ctr_subcontractors r ON r.id=b.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
     WHERE b.company_id=? AND p.code=? AND b.as_of=? AND b.deleted_at IS NULL LIMIT 1`,
    s.c,
    code,
    asOf,
  );
/** POST /fin/balance-confirmations */
export function makeLetter(deps, a, b = {}, key) {
  const g = letterScope(deps, a, lettersSend),
    { s } = g,
    asOf = b?.asOf || today(deps);
  check(
    optionValue(s, letterOption).on,
    409,
    "Balance confirmations are switched off",
  );
  ledgerOf(b?.type);
  check(
    outside.includes(b.type),
    422,
    "Only clients, suppliers and subcontractors confirm a balance",
  );
  check(date(asOf) && asOf <= today(deps), 422, "Check the date");
  const party = partiesOf(s, b.type).get(String(b.id));
  check(party, 404, "Party not found");
  const there = open(s, b.type, party.code, asOf) ?? asked(s, party.code, asOf);
  check(!there, 409, "There is already a letter for this day");
  return whole(
    s,
    s.find(table, make(g, b.type, party, asOf, "HAND", "letter-" + key)),
  );
}
const one = (g, id) => {
  const x = g.s.find(table, String(id));
  check(x, 404, "Balance confirmation unavailable");
  return x;
};
const may = (a) => ({ send: can(a, lettersSend, { projectId: null }) });
/** GET /fin/balance-confirmations/:id */
export function getLetter(deps, a, id) {
  const g = letterScope(deps, a);
  return { ...whole(g.s, one(g, id)), today: today(deps), can: may(a) };
}
/** GET /fin/balance-confirmations: every letter, for Accounts and the auditor. */
export function listLetters(deps, a, q = {}) {
  const g = letterScope(deps, a),
    { s } = g,
    day = today(deps),
    rows = s
      .all(
        `SELECT * FROM ${table} WHERE company_id=? AND deleted_at IS NULL ORDER BY as_of DESC,reference DESC`,
        s.c,
      )
      .map((x) => ({ ...shown(s, x), page: null })),
    // The letters that Subcontracts sends itself stand in the same list.
    theirs = isEnabled(deps.db, statementFlag, deps.config.mode, s.c)
      ? s
          .all(
            `SELECT b.*,p.code,p.name FROM ctr_balance_confirmations b JOIN ctr_subcontractors r ON r.id=b.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
             WHERE b.company_id=? AND b.deleted_at IS NULL ORDER BY b.as_of DESC,b.reference DESC`,
            s.c,
          )
          .filter((x) => can(a, statementView, { projectId: x.project_id }))
          .map((x) => ({
            id: x.id,
            reference: x.reference,
            type: "subcontractors",
            party: { id: x.code, name: x.name },
            asOf: x.as_of,
            source: x.source,
            state: x.state === "NOT_AGREED" ? "DIFFERS" : x.state,
            // We owe this balance, so it is a credit.
            balancePaise: -x.balance_paise,
            theirPaise: x.answer_paise == null ? null : -x.answer_paise,
            differencePaise:
              x.answer_paise == null ? null : x.balance_paise - x.answer_paise,
            sentOn: x.sent_at,
            repliedOn: x.answered_at,
            project: x.project_id,
            page: "/ctr/balance-confirmations",
          }))
      : [],
    all = [...rows, ...theirs],
    days = [...new Set(all.map((r) => r.asOf))].sort().reverse(),
    page = Math.max(1, Number.parseInt(q.page, 10) || 1),
    chosen = all
      .filter((r) => !q.asOf || r.asOf === q.asOf)
      .sort(
        (x, y) =>
          y.asOf.localeCompare(x.asOf) ||
          y.reference.localeCompare(x.reference),
      );
  check(!q.asOf || date(q.asOf), 422, "Check the date");
  return {
    day,
    on: optionValue(s, letterOption).on,
    next: quarterEnd(day),
    days,
    states: letterStates,
    can: may(a),
    total: chosen.length,
    page,
    more: chosen.length > page * size,
    rows: chosen.slice((page - 1) * size, page * size),
  };
}
const day = (deps, x, value, first) => {
  const on = value || today(deps);
  check(date(on) && on <= today(deps) && on >= first, 422, "Check the date");
  return on;
};
/** PUT /fin/balance-confirmations/:id/sent: a person sent the paper. */
export function letterSent(deps, a, id, b = {}) {
  const g = letterScope(deps, a, lettersSend),
    x = one(g, id);
  check(
    ["MADE", "SENT", "NO_REPLY"].includes(x.state),
    409,
    "The party has answered this letter",
  );
  check(Object.hasOwn(sentWays, b?.how ?? ""), 422, "Choose how it was sent");
  g.s.save(
    table,
    {
      state: "SENT",
      sent_on: day(deps, x, b.on, x.as_of),
      sent_how: b.how,
      sent_by: g.s.me,
    },
    x,
  );
  return getLetter(deps, a, x.id);
}
const amount = (n) => Number.isSafeInteger(n) && Math.abs(n) <= most;
/** PUT /fin/balance-confirmations/:id/reply. Our figure stays as it was asked;
 * their figure, the reason and the items of the difference stand beside it. */
export function letterReply(deps, a, id, b = {}) {
  const g = letterScope(deps, a, lettersSend),
    x = one(g, id),
    state = b?.answer,
    words = String(b?.words ?? "").trim(),
    by = String(b?.repliedBy ?? "").trim(),
    items = b?.items ?? [];
  check(
    ["AGREED", "DIFFERS", "NO_REPLY"].includes(state),
    422,
    "Choose the answer of the party",
  );
  check(x.sent_on, 409, "Send the letter first");
  check(
    x.state !== "AGREED" && !(x.state === "DIFFERS" && state === "NO_REPLY"),
    409,
    "The party has answered this letter",
  );
  check(
    b.version === undefined || b.version === x.version,
    409,
    "Record changed",
  );
  check(words.length <= 1000 && by.length <= 100, 422, "The text is too long");
  const differs = state === "DIFFERS";
  check(
    !differs || (amount(b.theirPaise) && b.theirPaise !== x.balance_paise),
    422,
    "Enter the figure of the party",
  );
  check(
    Array.isArray(items) &&
      items.length <= 50 &&
      (differs || !items.length) &&
      items.every(
        (i) =>
          typeof i?.text === "string" &&
          i.text.trim().length > 0 &&
          i.text.length <= 200 &&
          amount(i.amountPaise) &&
          i.amountPaise !== 0,
      ),
    422,
    "Check the lines of the difference",
  );
  check(state === "NO_REPLY" || by, 422, "Enter who answered");
  g.s.save(
    table,
    {
      state,
      their_paise: differs
        ? b.theirPaise
        : state === "AGREED"
          ? x.balance_paise
          : null,
      replied_on:
        state === "NO_REPLY" ? null : day(deps, x, b.repliedOn, x.sent_on),
      replied_by: state === "NO_REPLY" ? null : by,
      words: words || null,
      differences: JSON.stringify(
        items.map((i) => ({ text: i.text.trim(), amountPaise: i.amountPaise })),
      ),
      recorded_by: g.s.me,
    },
    x,
  );
  return getLetter(deps, a, x.id);
}
// ---------- the paper ----------
const roleWords = {
  UNBILLED: "Goods or work received and not billed",
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  WITHHELD: "Money withheld",
  ADVANCE: "Advance left",
};
/** Whose money it is, in the words of the letter. */
export const owes = (paise) =>
  paise > 0
    ? "By our books you owe us "
    : paise < 0
      ? "By our books we owe you "
      : "By our books nothing is open between us: ";
export function letterSheet(deps, a, id) {
  const x = getLetter(deps, a, id),
    result = {
      key: "party-letter",
      logKey: partyLetterKey,
      projectId: "all",
      asOf: x.asOf,
      title: "Balance confirmation " + x.reference,
      name: x.party.name,
      filters: { letter: x.id },
      columns: [
        { key: "day", label: "Date", width: 14 },
        { key: "paper", label: "Paper", width: 30 },
        { key: "project", label: "Project", width: 14 },
        { key: "amount", label: "Amount", width: 20, type: "money" },
        { key: "open", label: "Open", width: 20, type: "money" },
      ],
      rows: x.items.map((i) => ({
        day: fullDate(i.day),
        paper: i.no,
        project: i.project ?? "",
        amount: i.amountPaise,
        open: i.openPaise,
      })),
      totals: {
        day: "Total",
        amount: null,
        open: Math.abs(x.balancePaise),
      },
      notes: [
        owes(x.balancePaise) +
          cash(Math.abs(x.balancePaise)) +
          " on " +
          fullDate(x.asOf),
        ...x.holds.map(
          (h) => roleWords[h.role] + " " + cash(Math.abs(h.paise)),
        ),
        "Please sign and return this letter: Agreed, or Differs with your figure and your statement of account",
      ].join(" · "),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function letterFile(deps, a, id, q) {
  const asked = { format: "pdf", ...q };
  check(["pdf", "xlsx"].includes(asked.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, a, letterSheet(deps, a, id), {
    ...asked,
    id: undefined,
  });
}
// ---------- the run after the end of a quarter ----------
const quarterEnd = (day) => {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, Math.ceil(m / 3) * 3, 0))
    .toISOString()
    .slice(0, 10);
};
const lastRun = new WeakMap();
/** Makes the letters of the quarter that ended, for every client and supplier
 * with money open. The last quarter ends with the financial year. Subcontracts
 * makes the letters of the subcontractors. Nothing is sent. */
export function scheduledPartyLetters(deps) {
  const { db } = deps,
    now = today(deps);
  if (lastRun.get(db) === now) return 0;
  const [y, m] = now.split("-").map(Number),
    asOf = offset(
      new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 1))
        .toISOString()
        .slice(0, 10),
      -1,
    );
  let made = 0;
  // A server that was off for a day or two still makes them.
  if (asOf >= offset(now, -7))
    for (const { id } of db
      .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
      .all()) {
      const s = store(deps, { companyId: id, userId: "system" });
      if (
        isEnabled(db, partiesFlag, deps.config.mode, id) &&
        optionValue(s, letterOption).on
      )
        made += quarterLetters(s, asOf);
    }
  lastRun.set(db, now);
  return made;
}
/** The letters of one day that are missing. A second run makes none. */
export function quarterLetters(s, asOf) {
  const g = nightScope(s);
  let made = 0;
  atomic(s.deps.db, () => {
    for (const type of ["clients", "suppliers"])
      for (const party of partiesOf(s, type).values()) {
        if (open(s, type, party.code, asOf)) continue;
        if (!figures(g, type, party.code, asOf).any) continue;
        make(
          g,
          type,
          party,
          asOf,
          "RUN",
          ["run", asOf, type, party.code].join("-"),
        );
        made++;
      }
  });
  return made;
}
