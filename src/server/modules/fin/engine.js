import {
  failReasons,
  linesOfRule,
  postingsFlag,
  postingsRun,
} from "../../../shared/finPostings.js";
import { cash } from "../../../shared/rupees.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { finScope } from "./access.js";
import "./documents.js";
import {
  closedPeriod,
  inTransaction,
  standing,
  writeJournal,
} from "./journals.js";
import { postingEvents } from "./posting/all.js";
import { factsFor } from "./salary.js";
import { valuesOn } from "./revisions.js";
// The posting engine. Every approved money step of a module waits in
// core_posting_queue. The engine makes its journal by the rule in force on the
// day of the entry. It never guesses: without a rule, an account, a dimension, a
// party or an open period the paper goes to the failed list with its reason.
/** Why a paper cannot enter the books. `fixedBy` is ACCOUNTS or a module. */
export class PostingFault extends Error {
  constructor(reason, facts = {}, fixedBy = "ACCOUNTS") {
    super(failReasons[reason]);
    Object.assign(this, { reason, facts, fixedBy });
  }
}
// The rules, accounts and dimensions of a day, read once in a run.
function book(s) {
  const kept = new Map();
  const on = (kind, key, day) => {
    const k = [kind, key, day].join("|");
    if (!kept.has(k)) kept.set(k, valuesOn(s, kind, key, day));
    return kept.get(k);
  };
  const ids = new Map(
    s
      .all(
        "SELECT id,code FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND deleted_at IS NULL",
        s.c,
      )
      .map((r) => [r.code, r.id]),
  );
  const costAccounts = new Map(
    s
      .all(
        "SELECT c.code,a.code account FROM fin_cost_codes c JOIN fin_accounts a ON a.id=c.account_id WHERE c.company_id=? AND c.deleted_at IS NULL",
        s.c,
      )
      .map((r) => [r.code, r.account]),
  );
  const gstins = s
    .all(
      "SELECT gstin,projects FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL",
      s.c,
    )
    .map((r) => ({ gstin: r.gstin, projects: JSON.parse(r.projects) }));
  return {
    rule(event, day) {
      const { values, revision, startsOn } = on("POSTING_RULE", event, day);
      if (!values || startsOn || values.state !== "ACTIVE")
        throw new PostingFault("NO_RULE", { event, day, startsOn });
      return { ...values, revision, lines: linesOfRule(values) };
    },
    account(code, day) {
      // An account made later counts from the first day of the rule that names
      // it: the CFO approved both.
      const { values } = ids.has(code) ? on("ACCOUNT", code, day) : {};
      if (values?.state !== "ACTIVE")
        throw new PostingFault("ACCOUNT", { account: code || "—", day });
      return ids.get(code);
    },
    dimensions: (code, day) => on("DIMENSIONS", code, day).values ?? {},
    costAccount: (code) => costAccounts.get(code) ?? null,
    gstin: (project) =>
      gstins.find((g) => g.projects.includes(project))?.gstin ?? null,
  };
}
// The dimension of a rule of an account, and the field of a line that holds it.
export const dimensionFields = {
  BRANCH: "branch",
  PROJECT: "project",
  SITE: "site",
  WBS: "wbs",
  COST_CENTRE: "costCentre",
  PROFIT_CENTRE: "profitCentre",
  DEPARTMENT: "department",
  EMPLOYEE: "employee",
  EQUIPMENT: "machine",
};
function accountFor(b, line, part) {
  const own =
    line.by === "COST_CODE"
      ? b.costAccount(part.costCode)
      : line.by
        ? part.accounts?.[line.by]
        : null;
  return own ?? line.account;
}
// What the module reads from its paper. An event that no module registered has
// the whole amount of the queue and nothing else.
function readPaper(s, row, spec) {
  const payload = JSON.parse(
    s.one(
      "SELECT payload FROM wf_outbox WHERE company_id=? AND id=?",
      s.c,
      row.event_id,
    )?.payload ?? "{}",
  );
  const base = {
    project: row.project_id,
    wbs: row.wbs_code,
    costCode: row.cost_code,
    budgetLine: row.budget_line,
  };
  try {
    const { common = {}, parts } = spec?.read?.({ s, row, payload }) ?? {
        parts: [],
      },
      whole = {
        ...base,
        ...common,
        figure: "amount",
        amountPaise: row.amount_paise,
      };
    if (!spec?.read) return { whole, parts: [whole] };
    return {
      whole,
      parts: parts
        .filter((p) => p.amountPaise)
        .map((p) => ({ project: row.project_id, ...common, ...p })),
    };
  } catch (e) {
    if (e instanceof PostingFault) throw e;
    if (!e.status) console.error("Paper cannot be read", row.doc_no, e);
    throw new PostingFault(
      "PAPER",
      { words: e.status ? e.message : "" },
      row.module,
    );
  }
}
/** The lines of one event by its rule. Nothing is written. */
export function buildLines(s, b, row) {
  const spec = postingEvents.get(row.event_name),
    day = row.posting_date,
    rule = b.rule(row.event_name, day),
    { whole, parts } = readPaper(s, row, spec),
    // A simple rule takes the whole amount and needs no figures.
    asked = new Set(rule.lines.map((l) => l.figure)),
    given = asked.has("amount")
      ? [whole, ...parts.filter((p) => p.figure !== "amount")]
      : parts;
  if (rule.lines.some((l) => l.figure !== "amount")) {
    const left = given.find((p) => !asked.has(p.figure));
    if (left)
      throw new PostingFault("FIGURE", {
        figure: left.figure,
        event: row.event_name,
      });
  }
  const lines = [];
  for (const l of rule.lines)
    for (const p of given.filter((x) => x.figure === l.figure)) {
      const account = accountFor(b, l, p),
        accountId = b.account(account, day),
        rules = b.dimensions(account, day),
        place = {
          ...p,
          gstin: p.gstin ?? b.gstin(p.project ?? row.project_id),
        };
      for (const [dimension, field] of Object.entries(dimensionFields)) {
        if (rules[dimension] === "MANDATORY" && !place[field])
          throw new PostingFault(
            "DIMENSION",
            { dimension, account },
            row.module,
          );
        // What an account does not take is not written on its line.
        if (rules[dimension] === "NOT_ALLOWED") place[field] = null;
      }
      // A cost that needs its work needs its cost code too, or no budget line
      // of the project ever meets it.
      if (rules.WBS === "MANDATORY" && !place.costCode)
        throw new PostingFault(
          "DIMENSION",
          { dimension: "COST_CODE", account },
          row.module,
        );
      if (l.party && !p.partner?.code)
        throw new PostingFault(
          "PARTNER",
          { party: p.partner?.name ?? "—", account },
          row.module,
        );
      const debit = (l.side === "DR") === p.amountPaise > 0,
        amount = Math.abs(p.amountPaise);
      lines.push({
        ...place,
        account,
        accountId,
        side: l.side,
        event: row.event_name,
        [debit ? "debitPaise" : "creditPaise"]: amount,
      });
    }
  const debit = lines.reduce((n, l) => n + (l.debitPaise ?? 0), 0),
    credit = lines.reduce((n, l) => n + (l.creditPaise ?? 0), 0);
  if (!lines.length || debit !== credit)
    throw new PostingFault("BALANCE", {
      event: row.event_name,
      debitPaise: debit,
      creditPaise: credit,
    });
  return { lines: merged(lines), revision: rule.revision };
}
// Two parts with the same account, places and side are one line.
function merged(lines) {
  const out = new Map();
  for (const { amountPaise, accounts, ...l } of lines) {
    const { debitPaise, creditPaise, partner, ...rest } = l,
      key = JSON.stringify([
        Object.entries(rest)
          .filter(([, v]) => v != null)
          .sort(),
        partner?.code ?? partner?.name,
        !!debitPaise,
      ]),
      old = out.get(key);
    if (!old) out.set(key, l);
    else if (debitPaise) old.debitPaise += debitPaise;
    else old.creditPaise += creditPaise;
  }
  return [...out.values()];
}
/** The paper as the books know it. Events of one group on one paper are one
 * journal; every other event is a journal of its own. */
export function sourceKey(row) {
  const named = postingEvents.get(row.event_name)?.group,
    group = typeof named === "function" ? named(row) : named;
  return group
    ? [group, row.doc_type, row.doc_id].join(":")
    : [row.event_name, row.id].join(":");
}
/** What a book says of a paper without opening it: its number, the party, what it
 * is, the project, the month and the amount. A salary shows no amount. */
function narrationOf(s, row, lines, label) {
  const project = s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      row.project_id,
    )?.name,
    sum = (list) =>
      list.reduce((n, l) => n + (l.debitPaise ?? l.creditPaise ?? 0), 0),
    gross = sum(lines.filter((l) => l.figure === "gross")),
    debits = sum(lines.filter((l) => l.debitPaise));
  return [
    row.doc_no,
    partyOf(lines),
    label,
    project,
    new Date(row.posting_date + "T00:00:00Z").toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }),
    row.module === "pay"
      ? null
      : gross
        ? "gross " + cash(gross)
        : cash(debits),
  ]
    .filter(Boolean)
    .join(" · ");
}
const isMemo = (row) => !!postingEvents.get(row.event_name)?.memo;
const partyOf = (lines) => lines.find((l) => l.partner?.name)?.partner.name;
/** The journal that the rows of one paper make, without writing it. */
export function buildJournal(s, b, rows) {
  const [first] = rows,
    built = rows
      .filter((r) => !isMemo(r))
      .map((row) => ({ row, ...buildLines(s, b, row) })),
    lines = built.flatMap((x) => x.lines),
    label = postingEvents.get(first.event_name)?.label ?? first.event_name;
  for (const p of new Set([
    first.project_id,
    ...lines.map((l) => l.project ?? null),
  ])) {
    const period = closedPeriod(s, p, first.posting_date);
    if (period)
      throw new PostingFault("PERIOD", { period, day: first.posting_date });
  }
  return {
    lines,
    revisions: new Map(built.map((x) => [x.row.id, x.revision])),
    journal: {
      projectId: first.project_id,
      kind: "POSTING",
      postingDate: first.posting_date,
      module: first.module,
      sourceType: first.doc_type,
      sourceId: first.doc_id,
      sourceNo: first.doc_no,
      sourceKey: sourceKey(first),
      narration: narrationOf(s, first, lines, label),
      rules: built.map((x) => ({
        event: x.row.event_name,
        revision: x.revision,
      })),
      lines,
    },
  };
}
export const newBook = book;
function log(s, row, fields) {
  const old = s.one(
    "SELECT * FROM fin_posting_log WHERE company_id=? AND queue_id=?",
    s.c,
    row.id,
  );
  s.save(
    "fin_posting_log",
    {
      journal_id: null,
      rule_revision: null,
      reason: null,
      facts: "{}",
      fixed_by: null,
      ...fields,
      ...(old
        ? { tries: old.tries + 1 }
        : {
            project_id: row.project_id,
            queue_id: row.id,
            event_name: row.event_name,
            module: row.module,
          }),
    },
    old ?? null,
  );
}
const setQueue = (s, row, fields) =>
  s.save("core_posting_queue", fields, s.find("core_posting_queue", row.id));
/** Writes the journal of one paper and marks its rows. */
export function postPaper(s, b, rows) {
  const at = instant(s.deps),
    memos = rows.filter(isMemo),
    money = rows.filter((r) => !isMemo(r));
  let made = null;
  if (money.length) {
    // One paper is in the books once. A later event of it is a fault of its module.
    if (
      s.one(
        `SELECT 1 FROM fin_journals j WHERE j.company_id=? AND j.source_key=? AND ${standing}`,
        s.c,
        sourceKey(money[0]),
      )
    )
      throw new PostingFault(
        "POSTED",
        { paper: money[0].doc_no },
        money[0].module,
      );
    const { journal, revisions } = buildJournal(s, b, money);
    // After a reversal the paper is posted again, with the next number of it.
    const { n } = s.one(
      "SELECT coalesce(max(posting_no),0)+1 n FROM fin_journals WHERE company_id=? AND source_key=?",
      s.c,
      journal.sourceKey,
    );
    made = writeJournal(s, { ...journal, postingNo: n });
    for (const row of money) {
      setQueue(s, row, {
        state: "PICKED",
        picked_at: at,
        journal_id: made.id,
        failure_reason: null,
      });
      log(s, row, {
        result: "POSTED",
        journal_id: made.id,
        rule_revision: revisions.get(row.id),
      });
    }
  }
  for (const row of memos) {
    setQueue(s, row, { state: "PICKED", picked_at: at, failure_reason: null });
    log(s, row, { result: "MEMO" });
  }
  return made;
}
function fail(s, rows, fault) {
  for (const row of rows.filter((r) => r.state !== "PICKED")) {
    setQueue(s, row, { state: "FAILED", failure_reason: fault.message });
    log(s, row, {
      result: "FAILED",
      reason: fault.reason,
      facts: JSON.stringify(fault.facts),
      fixed_by: fault.fixedBy,
    });
  }
}
// One paper in one step: its journal and its marks, or its reason. A paper that
// fails never stops the next one.
function tryPaper(s, b, rows) {
  const { db } = s.deps;
  return inTransaction(s.deps, () => {
    db.exec("SAVEPOINT fin_paper");
    try {
      const made = postPaper(s, b, rows);
      db.exec("RELEASE fin_paper");
      return { ok: true, journal: made };
    } catch (e) {
      db.exec("ROLLBACK TO fin_paper; RELEASE fin_paper");
      // A fault of the server stands in the list too, so that one paper never
      // holds up the ones after it.
      const known = e instanceof PostingFault,
        fault = known
          ? e
          : new PostingFault(
              "PAPER",
              { words: e.status ? e.message : "" },
              rows[0].module,
            );
      if (!known && !e.status)
        console.error("Posting failed", rows[0].doc_no, e);
      fail(s, rows, fault);
      return { ok: false, reason: fault.reason };
    }
  });
}
const waitingRows = (s, states, projects) =>
  s.all(
    `SELECT * FROM core_posting_queue WHERE company_id=? AND state IN (SELECT value FROM json_each(?)) AND journal_id IS NULL AND deleted_at IS NULL
     AND (? IS NULL OR project_id IN (SELECT value FROM json_each(?))) ORDER BY posting_date,created_at,rowid`,
    s.c,
    JSON.stringify(states),
    projects && JSON.stringify(projects),
    projects && JSON.stringify(projects),
  );
/** The rows that belong to one journal with this one. */
export const paperRows = (s, row) => {
  const key = sourceKey(row);
  return postingEvents.get(row.event_name)?.group
    ? s
        .all(
          "SELECT * FROM core_posting_queue WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL ORDER BY created_at,rowid",
          s.c,
          row.doc_type,
          row.doc_id,
        )
        .filter((r) => sourceKey(r) === key)
    : [row];
};
function runRows(s, rows) {
  const b = book(s),
    done = { posted: 0, memos: 0, failed: 0 };
  for (const group of Map.groupBy(rows, sourceKey).values()) {
    // The rest of a paper that failed comes with it: never half a journal.
    const all = paperRows(s, group[0]),
      r = tryPaper(s, b, all);
    if (!r.ok) done.failed++;
    else if (r.journal) done.posted++;
    else done.memos++;
  }
  return done;
}
/** Posts every waiting paper of a company. The server calls it each minute. */
export const postWaiting = (
  deps,
  actor,
  { projects = null, states = ["WAITING"] } = {},
) => {
  const s = store(deps, actor);
  return runRows(s, waitingRows(s, states, projects));
};
export function scheduledPostings(deps) {
  // A company without any rule has not opened its books: its papers wait.
  for (const { id } of deps.db
    .prepare(
      "SELECT id FROM core_companies c WHERE EXISTS(SELECT 1 FROM fin_posting_rules r WHERE r.company_id=c.id AND r.deleted_at IS NULL)",
    )
    .all())
    if (isEnabled(deps.db, postingsFlag, deps.config.mode, id))
      postWaiting(deps, { companyId: id, userId: "system" });
}
const mine = (s, a) =>
  s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .map((p) => p.code)
    .filter((code) => can(a, postingsRun, { projectId: code }));
/** A person posts what waits now, and with `failed` tries the failed ones again. */
export function runNow(deps, a, b = {}) {
  const s = finScope(deps, a, postingsRun, postingsFlag),
    failed = b?.failed === true;
  return runRows(
    s,
    waitingRows(s, failed ? ["WAITING", "FAILED"] : ["WAITING"], mine(s, a)),
  );
}
export function repost(deps, a, id) {
  const s = finScope(deps, a, postingsRun, postingsFlag),
    entry = s.find("fin_posting_log", String(id)),
    row = entry && s.find("core_posting_queue", entry.queue_id);
  check(row, 404, "Posting not found");
  check(
    can(a, postingsRun, { projectId: row.project_id }),
    403,
    "Project access denied",
  );
  check(entry.result === "FAILED", 409, "The paper is in the books already");
  const r = tryPaper(s, book(s), paperRows(s, row)),
    now = s.find("fin_posting_log", entry.id);
  return {
    id: now.id,
    posted: r.ok,
    journal: r.journal ?? null,
    reason: now.reason,
    facts: factsFor(a, row.module, row.project_id, JSON.parse(now.facts)),
  };
}
