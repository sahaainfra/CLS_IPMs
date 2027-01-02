import { createHash } from "node:crypto";
import {
  postingsFlag,
  postingsRun,
  replayKind,
} from "../../../shared/finPostings.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { finScope } from "./access.js";
import { buildJournal, newBook, PostingFault, postPaper } from "./engine.js";
import { journalLines, reverseJournal, standing } from "./journals.js";
import { row } from "./kinds.js";
import { postingEvents } from "./posting/all.js";
import { factsFor, salaryFree } from "./salary.js";
// Replay: after a new version of a rule, the journals of its event are made
// again by the rule in force on their own day. A dry run shows what would
// change and writes nothing. The commit is a finance change request: the
// Accounts Manager checks it and the CFO approves it. Then each journal that
// differs is reversed, and the paper gets a new one. A journal whose cost stands
// on a fixed asset stays: its cost left the account that the rule chose.
const most = 500;
const readKey = (key) => {
  const [event, from, to] = String(key).split(" ");
  check(
    valid(event) && date(from) && date(to) && from <= to,
    422,
    "Choose the event and the days",
  );
  return { event, from, to };
};
const nameLine = (l) => ({
  account: l.account,
  debitPaise: l.debit_paise ?? l.debitPaise ?? 0,
  creditPaise: l.credit_paise ?? l.creditPaise ?? 0,
  project: l.project_id ?? l.project ?? null,
  wbs: l.wbs_code ?? l.wbs ?? null,
  costCode: l.cost_code ?? l.costCode ?? null,
  partner: l.partner_code ?? l.partner?.code ?? null,
});
const inOrder = (lines) => lines.map((l) => JSON.stringify(nameLine(l))).sort();
/** What a replay of an event would change between two days. */
export function planReplay(s, key) {
  const { event, from, to } = readKey(key),
    b = newBook(s),
    out = [],
    held = [];
  check(postingEvents.has(event), 404, "Event not found");
  const journals = s.all(
    `SELECT DISTINCT j.* FROM fin_journals j JOIN core_posting_queue q ON q.journal_id=j.id
     WHERE j.company_id=? AND q.event_name=? AND j.posting_date BETWEEN ? AND ? AND ${standing}
       AND NOT EXISTS(SELECT 1 FROM fin_asset_costs c JOIN fin_asset_papers p ON p.id=c.paper_id JOIN fin_journal_lines l ON l.id=c.line_id WHERE l.journal_id=j.id AND p.state IN ('SUBMITTED','RETURNED','APPROVED') AND c.deleted_at IS NULL)
       ORDER BY j.posting_date,j.number LIMIT ?`,
    s.c,
    event,
    from,
    to,
    most + 1,
  );
  check(journals.length <= most, 422, "Choose fewer days");
  for (const j of journals) {
    const rows = s.all(
        "SELECT * FROM core_posting_queue WHERE company_id=? AND journal_id=? ORDER BY created_at,rowid",
        s.c,
        j.id,
      ),
      before = journalLines(s, j.id);
    try {
      const { journal } = buildJournal(s, b, rows);
      if (
        JSON.stringify(inOrder(before)) ===
        JSON.stringify(inOrder(journal.lines))
      )
        continue;
      out.push({
        journal: j,
        rows,
        before: before.map(nameLine),
        after: journal.lines.map(nameLine),
      });
    } catch (e) {
      if (!(e instanceof PostingFault)) throw e;
      held.push({ journal: j, reason: e.reason, facts: e.facts });
    }
  }
  return {
    event,
    from,
    to,
    looked: journals.length,
    changes: out,
    held,
    amountPaise: out.reduce((n, x) => n + x.journal.debit_paise, 0),
    print: createHash("sha256")
      .update(
        JSON.stringify(out.map((x) => [x.journal.number, inOrder(x.after)])),
      )
      .digest("hex"),
  };
}
export function readReplay(s, key) {
  const r = row(s, "fin_replays", key);
  return (
    r && { journals: r.journals, amountPaise: r.amount_paise, print: r.print }
  );
}
/** Runs the replay. The change request runs it once and takes it back, so that
 * everything is checked before it is sent, and once more on the approval. */
export function writeReplay(s, key, v) {
  const plan = planReplay(s, key),
    b = newBook(s);
  check(
    !plan.held.length,
    409,
    "Some papers cannot be posted by the rule. Put them right first",
  );
  check(
    plan.changes.length,
    409,
    "The rule makes the same journals. Nothing changes",
  );
  check(
    plan.print === v.print,
    409,
    "The books changed after the dry run. Make a new one",
  );
  for (const { journal, rows } of plan.changes) {
    reverseJournal(s, journal.id, {
      reason: "Replay by a new version of the rule",
    });
    postPaper(s, b, rows);
  }
  s.save(
    "fin_replays",
    {
      code: key,
      event_name: plan.event,
      from_on: plan.from,
      to_on: plan.to,
      journals: plan.changes.length,
      amount_paise: plan.amountPaise,
      print: plan.print,
    },
    row(s, "fin_replays", key),
  );
}
const everywhere = (s, a) =>
  s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .every((p) => can(a, postingsRun, { projectId: p.code }));
export function dryRun(deps, a, q = {}) {
  const s = finScope(deps, a, postingsRun, postingsFlag);
  // A rule belongs to the company, and so do the journals it made.
  check(everywhere(s, a), 403, "A replay needs the right in every project");
  const plan = planReplay(s, [q.event, q.from, q.to].join(" ")),
    module = postingEvents.get(plan.event).module,
    salary = (p) => salaryFree(a, module, p);
  return {
    event: plan.event,
    from: plan.from,
    to: plan.to,
    looked: plan.looked,
    count: plan.changes.length,
    held: plan.held.map((h) => ({
      number: h.journal.number,
      sourceNo: h.journal.source_no,
      reason: h.reason,
      facts: factsFor(a, module, h.journal.project_id, h.facts),
    })),
    amountPaise: plan.changes.every((x) => salary(x.journal.project_id))
      ? plan.amountPaise
      : null,
    print: plan.print,
    rows: plan.changes.slice(0, 50).map(({ journal: j, before, after }) => ({
      id: j.id,
      number: j.number,
      day: j.posting_date,
      sourceNo: j.source_no,
      project: j.project_id,
      ...(salary(j.project_id)
        ? { before, after }
        : { hidden: true, before: [], after: [] }),
    })),
  };
}
/** The request of a replay, for `createChange`. */
export function replayRequest(deps, a, b) {
  const s = finScope(deps, a, postingsRun, postingsFlag);
  check(everywhere(s, a), 403, "A replay needs the right in every project");
  check(valid(b?.print), 422, "Make a dry run first");
  const key = [b.event, b.from, b.to].join(" ");
  readKey(key);
  return {
    title:
      "Replay of " +
      (postingEvents.get(b.event)?.label ?? b.event) +
      ", " +
      b.from +
      " to " +
      b.to,
    reason: b.reason,
    items: [{ kind: replayKind, key, values: { print: b.print } }],
  };
}
