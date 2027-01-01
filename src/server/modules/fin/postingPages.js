import {
  postingModules,
  postingsFlag,
  postingsRun,
  postingsView,
} from "../../../shared/finPostings.js";
import { can } from "../../platform/authz/index.js";
import { moneyEvents } from "../../platform/events/index.js";
import { projectRows } from "../proj/index.js";
import { check } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { finScope } from "./access.js";
import { sourceKey } from "./engine.js";
import { journalLines, standing } from "./journals.js";
import { awaitedEvents, moduleChecks, postingEvents } from "./posting/all.js";
import { valuesOn } from "./revisions.js";
import { partnerOf } from "./posting/parts.js";
import { factsFor, salaryFree } from "./salary.js";
// What the page Postings reads: the coverage of the events, the failed papers,
// the match of each module with the books, and one journal.
const open = (deps, a, projectId) => {
  const s = finScope(deps, a, postingsView, postingsFlag),
    projects = projectRows(deps.db, a.companyId, (code) =>
      can(a, postingsView, { projectId: code }),
    ).map((p) => ({ code: p.code, name: p.name }));
  if (projectId && projectId !== "all")
    check(
      projects.some((p) => p.code === projectId),
      403,
      "Project access denied",
    );
  const codes = projects
    .map((p) => p.code)
    .filter((c) => !projectId || projectId === "all" || c === projectId);
  return { s, projects, codes, list: JSON.stringify(codes) };
};
const monthOf = (deps, month) => {
  const m = month || today(deps).slice(0, 7);
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(m), 422, "Choose a month");
  const [y, n] = m.split("-").map(Number),
    last = new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10);
  return { month: m, from: m + "-01", to: last };
};
export function coverage(deps, a, q = {}) {
  const { s, list } = open(deps, a, q.projectId),
    { month, from, to } = monthOf(deps, q.month),
    day = today(deps),
    rules = new Set(
      s
        .all(
          "SELECT event_name FROM fin_posting_rules WHERE company_id=? AND deleted_at IS NULL",
          s.c,
        )
        .map((r) => r.event_name),
    ),
    counts = new Map(
      s
        .all(
          `SELECT q.event_name,SUM(q.state='FAILED') failed,SUM(q.state='WAITING') waiting,
            SUM(q.state='PICKED' AND q.posting_date BETWEEN ?2 AND ?3) posted,MAX(CASE WHEN q.state='PICKED' THEN q.picked_at END) last
           FROM core_posting_queue q WHERE q.company_id=?1 AND q.deleted_at IS NULL AND q.project_id IN (SELECT value FROM json_each(?4)) GROUP BY q.event_name`,
          s.c,
          from,
          to,
          list,
        )
        .map((r) => [r.event_name, r]),
    );
  const ruleOf = (event) => {
    if (!rules.has(event)) return null;
    const { values, revision, startsOn } = valuesOn(
      s,
      "POSTING_RULE",
      event,
      day,
    );
    return {
      version: (revision ?? 0) + 1,
      startsOn,
      active: values.state === "ACTIVE",
    };
  };
  const line = (event, spec, more = {}) => {
    const rule = ruleOf(event),
      n = counts.get(event);
    return {
      event,
      module: spec.module,
      label: spec.label,
      step: spec.step ?? null,
      memo: spec.memo ?? null,
      rule,
      posted: n?.posted ?? 0,
      failed: n?.failed ?? 0,
      waiting: n?.waiting ?? 0,
      lastPosted: n?.last ?? null,
      state: spec.memo
        ? "MEMO"
        : rule?.active && !rule.startsOn
          ? "COVERED"
          : "NOT_COVERED",
      ...more,
    };
  };
  const known = [
    ...[...postingEvents].map(([event, spec]) => line(event, spec)),
    // No module sends it yet. When the module does, it takes the rule that waits.
    ...[...awaitedEvents].map(([event, spec]) =>
      line(event, spec, { state: "AWAITED", act: spec.act }),
    ),
  ];
  // A money event without a registration is shown, never swallowed.
  const names = new Set(known.map((r) => r.event)),
    unknown = [...new Set([...moneyEvents(), ...counts.keys()])]
      .filter((e) => !names.has(e))
      .map((e) =>
        line(e, { module: e.split(".")[0], label: e }, { state: "UNKNOWN" }),
      );
  const order = Object.keys(postingModules),
    rows = [...known, ...unknown].sort(
      (x, y) => order.indexOf(x.module) - order.indexOf(y.module),
    ),
    count = (state) => rows.filter((r) => r.state === state).length;
  return {
    month,
    rows,
    counts: {
      events: rows.length,
      covered: count("COVERED"),
      notCovered: count("NOT_COVERED"),
      memo: count("MEMO"),
      awaited: count("AWAITED"),
      unknown: count("UNKNOWN"),
      failed: rows.reduce((n, r) => n + r.failed, 0),
      waiting: rows.reduce((n, r) => n + r.waiting, 0),
    },
    canRun: can(a, postingsRun),
    canPropose: can(a, "fin.change.create") && can(a, "fin.coa.edit"),
  };
}
const failedRow = (s, a, r) => ({
  id: r.id,
  event: r.event_name,
  label: postingEvents.get(r.event_name)?.label ?? r.event_name,
  module: r.module,
  project: r.project_id,
  docType: r.doc_type,
  docNo: r.doc_no,
  party: partnerOf(s, r.party)?.name ?? null,
  day: r.posting_date,
  amountPaise: salaryFree(a, r.module, r.project_id) ? r.amount_paise : null,
  reason: r.reason,
  facts: factsFor(a, r.module, r.project_id, JSON.parse(r.facts)),
  fixedBy: r.fixed_by,
  tries: r.tries,
  triedAt: r.updated_at,
  canRepost: can(a, postingsRun, { projectId: r.project_id }),
});
/** The failed papers, one row for one paper. */
export function failedPostings(deps, a, q = {}) {
  const { s, projects, list } = open(deps, a, q.projectId);
  const rows = s.all(
    `SELECT g.*,q.doc_type,q.doc_no,q.doc_id,q.party,q.posting_date,q.amount_paise FROM fin_posting_log g JOIN core_posting_queue q ON q.id=g.queue_id
     WHERE g.company_id=? AND g.result='FAILED' AND g.deleted_at IS NULL AND g.project_id IN (SELECT value FROM json_each(?)) ORDER BY q.posting_date DESC,q.doc_no,q.rowid`,
    s.c,
    list,
  );
  // The steps of one bill fail together and are one line.
  const papers = new Map();
  for (const r of rows) {
    const key = sourceKey(r);
    if (!papers.has(key)) papers.set(key, r);
  }
  return {
    projects,
    rows: [...papers.values()].map((r) => failedRow(s, a, r)),
    waiting: s.one(
      "SELECT count(*) n FROM core_posting_queue WHERE company_id=? AND state='WAITING' AND deleted_at IS NULL AND project_id IN (SELECT value FROM json_each(?))",
      s.c,
      list,
    ).n,
    canRun: can(a, postingsRun),
  };
}
const journalName = (words) => {
  const [number, id] = words.split(" ");
  return { id, number };
};
// What a check of a module says about one month: its papers with the amount of
// the module and the amount in the books.
function checkRows(s, c, from, to, codes) {
  const docs = s
    .all(c.sql, s.c, from, to)
    .filter((d) => codes.includes(d.project));
  if (!docs.length) return [];
  const sign =
      c.side === "DR"
        ? "l.debit_paise-l.credit_paise"
        : "l.credit_paise-l.debit_paise",
    books = new Map(
      s
        .all(
          `SELECT j.source_id id,SUM(${sign}) n,MIN(j.number||' '||j.id) journal FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id
           WHERE l.company_id=? AND l.rule_side=? AND l.event_name IN (SELECT value FROM json_each(?)) AND l.figure IN (SELECT value FROM json_each(?))
           AND j.source_id IN (SELECT value FROM json_each(?)) AND ${standing} GROUP BY j.source_id`,
          s.c,
          c.side,
          JSON.stringify(c.events),
          // A rule of two lines posts the whole amount.
          JSON.stringify([...c.figures, "amount"]),
          JSON.stringify(docs.map((d) => d.id)),
        )
        .map((r) => [r.id, r]),
    ),
    why = new Map(
      s
        .all(
          `SELECT q.doc_id id,q.state,g.reason,g.facts FROM core_posting_queue q LEFT JOIN fin_posting_log g ON g.queue_id=q.id
           WHERE q.company_id=? AND q.journal_id IS NULL AND q.event_name IN (SELECT value FROM json_each(?)) AND q.doc_id IN (SELECT value FROM json_each(?))`,
          s.c,
          JSON.stringify(c.events),
          JSON.stringify(docs.map((d) => d.id)),
        )
        .map((r) => [r.id, r]),
    );
  return docs.map((d) => {
    const own = books.get(d.id),
      booksPaise = own?.n ?? 0,
      reason = why.get(d.id);
    return {
      id: d.id,
      no: d.no,
      project: d.project,
      label: c.label,
      modulePaise: d.amount,
      booksPaise,
      differencePaise: d.amount - booksPaise,
      // In the module and never sent to the books: the worst of the three.
      why:
        d.amount === booksPaise
          ? null
          : (reason?.reason ?? (reason ? "WAITING" : "NOT_SENT")),
      facts: JSON.parse(reason?.facts ?? "{}"),
      journal: own ? journalName(own.journal) : null,
    };
  });
}
// The events that no module check covers are matched with what the module sent.
function sentRows(s, module, from, to, codes) {
  const covered = new Set(moduleChecks.flatMap((c) => c.events)),
    events = [...postingEvents]
      .filter(
        ([e, x]) =>
          x.module === module && !x.memo && !x.group && !covered.has(e),
      )
      .map(([e]) => e);
  if (!events.length) return [];
  return s
    .all(
      `SELECT q.id,q.doc_id,q.doc_no,q.project_id,q.event_name,q.amount_paise,q.journal_id,q.state,g.reason,g.facts,j.number FROM core_posting_queue q LEFT JOIN fin_posting_log g ON g.queue_id=q.id
       LEFT JOIN fin_journals j ON j.id=q.journal_id
       WHERE q.company_id=? AND q.deleted_at IS NULL AND q.posting_date BETWEEN ? AND ? AND q.event_name IN (SELECT value FROM json_each(?))`,
      s.c,
      from,
      to,
      JSON.stringify(events),
    )
    .filter((r) => codes.includes(r.project_id))
    .map((r) => {
      // The books are read from the journal itself, not from the mark of the queue.
      const booksPaise = r.journal_id
        ? (s.one(
            `SELECT SUM(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id
             WHERE j.id=? AND l.event_name=? AND l.rule_side='DR' AND l.figure IN ('value','amount','sent') AND ${standing}`,
            r.journal_id,
            r.event_name,
          ).n ?? 0)
        : 0;
      return {
        id: r.doc_id,
        no: r.doc_no,
        project: r.project_id,
        label: postingEvents.get(r.event_name).label,
        modulePaise: r.amount_paise,
        booksPaise,
        differencePaise: r.amount_paise - booksPaise,
        why: r.amount_paise === booksPaise ? null : (r.reason ?? "WAITING"),
        facts: JSON.parse(r.facts ?? "{}"),
        journal: r.journal_id ? { id: r.journal_id, number: r.number } : null,
      };
    });
}
/** The papers of a month by module, with their amounts in the books. The month
 * close asks `differences` of it: with one, the month stays open. */
export function matchOf(s, { from, to, codes }) {
  return Object.keys(postingModules)
    .map((module) => {
      const papers = [
        ...moduleChecks
          .filter((c) => c.module === module)
          .flatMap((c) => checkRows(s, c, from, to, codes)),
        ...sentRows(s, module, from, to, codes),
      ];
      const sum = (k) => papers.reduce((n, p) => n + p[k], 0),
        wrong = papers.filter((p) => p.differencePaise);
      return {
        module,
        papers: papers.length,
        modulePaise: sum("modulePaise"),
        booksPaise: sum("booksPaise"),
        differencePaise: sum("differencePaise"),
        state: wrong.length ? "DIFFERENT" : "EQUAL",
        wrong,
        all: papers,
        projects: [...new Set(papers.map((p) => p.project))],
      };
    })
    .filter((m) => m.papers);
}
export function moduleMatch(deps, a, q = {}) {
  const { s, codes, projects } = open(deps, a, q.projectId),
    { month, from, to } = monthOf(deps, q.month),
    rows = matchOf(s, { from, to, codes });
  const bare = { modulePaise: null, booksPaise: null, differencePaise: null };
  return {
    month,
    projects,
    rows: rows.map(({ projects: of, wrong, all, ...m }) => {
      const shown = of.every((p) => salaryFree(a, m.module, p)),
        // The papers of one module, when it is opened: the wrong ones first.
        list = [
          ...wrong,
          ...(q.module === m.module
            ? all.filter((p) => !p.differencePaise)
            : []),
        ];
      return {
        ...m,
        hidden: !shown,
        ...(!shown && bare),
        wrong: wrong.length,
        list: list.slice(0, 200).map((p) =>
          shown
            ? p
            : {
                ...p,
                ...bare,
                facts: factsFor(a, m.module, p.project, p.facts),
              },
        ),
      };
    }),
    differences: rows.reduce((n, m) => n + m.wrong.length, 0),
  };
}
/** One journal with its lines, its rule versions and what reversed it. */
export function oneJournal(deps, a, id) {
  const { s, codes } = open(deps, a),
    j = s.find("fin_journals", String(id));
  check(j, 404, "Journal not found");
  const lines = journalLines(s, j.id),
    places = [
      ...new Set([j.project_id, ...lines.map((l) => l.project_id)]),
    ].filter(Boolean);
  check(
    places.length
      ? places.some((p) => codes.includes(p))
      : // A voucher of the company itself names no project.
        can(a, postingsView, { projectId: null }),
    403,
    "Project access denied",
  );
  check(
    salaryFree(a, j.module, j.project_id),
    403,
    "Salary figures are for people who may see salaries",
  );
  const other = (r) => r && { id: r.id, number: r.number };
  return {
    id: j.id,
    number: j.number,
    type: j.voucher_type,
    kind: j.kind,
    day: j.posting_date,
    module: j.module,
    project: j.project_id,
    source: { type: j.source_type, id: j.source_id, no: j.source_no },
    narration: j.narration,
    rules: JSON.parse(j.rules),
    reason: j.reason,
    madeAt: j.created_at,
    debitPaise: j.debit_paise,
    creditPaise: j.credit_paise,
    reverses: other(j.reverses_id && s.find("fin_journals", j.reverses_id)),
    reversedBy: other(
      s.one(
        "SELECT id,number FROM fin_journals WHERE company_id=? AND reverses_id=?",
        s.c,
        j.id,
      ),
    ),
    lines: lines.map((l) => ({
      no: l.line_no,
      account: l.account,
      accountName: l.account_name,
      debitPaise: l.debit_paise,
      creditPaise: l.credit_paise,
      project: l.project_id,
      wbs: l.wbs_code,
      costCode: l.cost_code,
      department: l.department,
      employee: l.employee_code,
      machine:
        l.machine_id && (s.find("plant_machines", l.machine_id)?.code ?? null),
      partner: l.partner_name,
      gstin: l.gstin,
      itemCategory: l.item_category,
      reference: l.reference,
      figure: l.figure,
    })),
  };
}
/** The posted journals of a month, the newest first. */
export function listJournals(deps, a, q = {}) {
  const { s, list } = open(deps, a, q.projectId),
    { month, from, to } = monthOf(deps, q.month),
    page = Math.max(1, Number.parseInt(q.page, 10) || 1),
    size = 50;
  const rows = s.all(
    `SELECT j.*,(SELECT r.number FROM fin_journals r WHERE r.reverses_id=j.id) reversed_by FROM fin_journals j
     WHERE j.company_id=? AND j.posting_date BETWEEN ? AND ? AND j.project_id IN (SELECT value FROM json_each(?)) AND (? IS NULL OR j.source_id=?)
     ORDER BY j.posting_date DESC,j.number DESC LIMIT ? OFFSET ?`,
    s.c,
    from,
    to,
    list,
    q.sourceId ?? null,
    q.sourceId ?? null,
    size + 1,
    (page - 1) * size,
  );
  return {
    month,
    page,
    more: rows.length > size,
    rows: rows.slice(0, size).map((j) => ({
      id: j.id,
      number: j.number,
      kind: j.kind,
      day: j.posting_date,
      module: j.module,
      project: j.project_id,
      sourceNo: j.source_no,
      narration: salaryFree(a, j.module, j.project_id)
        ? j.narration
        : j.source_no,
      amountPaise: salaryFree(a, j.module, j.project_id) ? j.debit_paise : null,
      reversedBy: j.reversed_by ?? null,
    })),
  };
}
