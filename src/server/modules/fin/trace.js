import { postingsView } from "../../../shared/finPostings.js";
import { traceFlag, traceView } from "../../../shared/finTrace.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check } from "../eng/validators.js";
import { finScope } from "./access.js";
import { journalType } from "./doc-links.js";
import { chains, documentOf, documents, namesOf } from "./documents.js";
import { factsFor, salaryFree } from "./salary.js";
// Where the money of a paper came from and where it went: the papers before and
// after it, what of each is still open, and its journals. A paper that the person
// may not open is named by its step only: no number, no amount, no party.
const finished = [
    "APPROVED",
    "ISSUED",
    "ACCEPTED",
    "ACCEPTED_WITH_REMARKS",
    "CERTIFIED",
    "POSTED",
    "DISPATCHED",
    "RECEIVED",
    "CLOSED",
  ],
  stopped = [
    "CANCELLED",
    "WITHDRAWN",
    "REJECTED",
    "SUPERSEDED",
    "REVERSED",
    "DROPPED",
  ],
  drafts = ["DRAFT", "RETURNED"];
/** One word for the state of a paper, from its own state and its approval. */
export function stateOf(spec, row, approval) {
  const own = spec.state ? spec.state(row) : row.state,
    word = own ?? approval;
  if (word == null) return "DONE";
  if (stopped.includes(word)) return "STOPPED";
  if ((spec.done ?? finished).includes(word)) return "DONE";
  if (drafts.includes(word)) return "DRAFT";
  return approval === "APPROVED" ? "DONE" : "WAITING";
}
const keyOf = (type, id) => type + "|" + id;
/** The papers of these kinds and ids. One that is gone is left out. Each is read with
 * its own right, and with `view`, the right of the page that asks; null asks no other.
 * @returns {Map<string,any>} */
export function readPapers(s, a, wanted, view = traceView) {
  const papers = new Map(),
    approvals = Map.groupBy(
      s.all(
        `SELECT w.doc_id,w.doc_type,w.id,w.cycle,w.status FROM wf_instances w WHERE w.company_id=? AND w.deleted_at IS NULL AND w.doc_id IN (SELECT value FROM json_each(?)) ORDER BY w.created_at`,
        s.c,
        JSON.stringify(wanted.map((x) => x.id)),
      ),
      (w) => w.doc_id,
    );
  for (const [type, list] of Map.groupBy(wanted, (x) => x.type)) {
    const spec = documents.get(type);
    if (!spec) continue;
    for (const row of s.all(
      `SELECT * FROM ${spec.table} WHERE company_id=? AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))${spec.where ? " AND " + spec.where : ""}`,
      s.c,
      JSON.stringify(list.map((x) => x.id)),
    )) {
      const names = [...namesOf(spec), ...(spec.papers?.(row) ?? [])],
        approval = (approvals.get(row.id) ?? [])
          .filter((w) => names.includes(w.doc_type))
          .at(-1),
        project = spec.project ? spec.project(row, s) : row.project_id,
        // Without a project the paper belongs to the company.
        at = { projectId: project ?? null },
        visible = (!view || can(a, view, at)) && can(a, spec.right, at),
        priced =
          visible &&
          (!spec.money || can(a, spec.money, at)) &&
          salaryFree(a, spec.module, project ?? null);
      papers.set(keyOf(type, row.id), {
        key: keyOf(type, row.id),
        type,
        id: row.id,
        spec,
        row,
        project,
        approval,
        visible,
        priced,
        state: stateOf(spec, row, approval?.status),
        amount: spec.amount ? spec.amount(row) : (row.amount_paise ?? null),
      });
    }
  }
  return papers;
}
// The links on one side of a paper, step by step. A long chain ends at the limit.
const limit = 400;
export function walk(s, root, forward) {
  const [near, far] = forward ? ["from", "to"] : ["to", "from"],
    seen = new Set([keyOf(root.type, root.id)]),
    found = [];
  let edge = [root];
  while (edge.length && seen.size < limit) {
    const next = [];
    for (const l of s.all(
      `SELECT * FROM fin_doc_links WHERE company_id=? AND kind='CHAIN' AND deleted_at IS NULL AND ${near}_id IN (SELECT value FROM json_each(?)) ORDER BY created_at,rowid`,
      s.c,
      JSON.stringify(edge.map((x) => x.id)),
    )) {
      if (!seen.has(keyOf(l[near + "_type"], l[near + "_id"]))) continue;
      found.push(l);
      const key = keyOf(l[far + "_type"], l[far + "_id"]);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push({ type: l[far + "_type"], id: l[far + "_id"] });
    }
    edge = next;
  }
  return found;
}
/** The steps of a chain that some module fills today. A paper that stands aside hands no
 * money on. */
const filled = (chain) =>
  new Set([...documents.values()].filter((d) => !d.aside).map((d) => d.steps?.[chain]).filter(Boolean));
/**
 * What of each step is done and what is open. `papers` and `links` are those of
 * one chain; `at` is the place of the paper that was asked for. Open is what the
 * papers of a step do not take of the paper before them. It is null, and never a
 * guess, where an amount is not known or not shown to the person.
 */
export function stepsOf({ steps, papers, links, at, built }) {
  const place = (p) => steps.indexOf(p.step),
    of = new Map(papers.map((p) => [p.key, p])),
    open = new Map();
  for (const p of papers) {
    const i = place(p);
    if (i < at || p.state !== "DONE" || p.spec?.aside) continue;
    const target =
      steps.find((step, j) => j > i && built.has(step)) ??
      (steps[i + 1] !== "BANK" ? steps[i + 1] : undefined);
    if (!target) continue;
    const taken = links.filter(
        (l) => l.from === p.key && place(of.get(l.to) ?? { step: "" }) > i && !of.get(l.to).spec?.aside,
      ),
      known =
        p.visible &&
        p.priced &&
        p.amount != null &&
        taken.every((l) => {
          const c = of.get(l.to);
          return (
            c.visible &&
            c.priced &&
            (c.state !== "DONE" || l.whole || l.amount != null)
          );
        }),
      sum = open.get(target) ?? { paise: 0, due: null, known: true };
    open.set(target, sum);
    if (!known) sum.known = false;
    else {
      const left = Math.max(
        0,
        p.amount -
          p.settled -
          taken
            .filter((l) => of.get(l.to).state === "DONE")
            .reduce((n, l) => n + (l.whole ? Infinity : l.amount), 0),
      );
      sum.paise += left;
      if (left && p.due && (!sum.due || p.due < sum.due)) sum.due = p.due;
    }
  }
  // An older bill that was paid without papers here has none to come.
  const asked = papers.filter((p) => place(p) === at && p.state === "DONE"),
    closed =
      asked.length > 0 &&
      asked.every((p) => p.amount > 0 && p.settled >= p.amount);
  return steps.map((step, i) => {
    const own = papers.filter((p) => p.step === step),
      left = open.get(step),
      openPaise = left ? (left.known ? left.paise : null) : null,
      states = own.map((p) => (p.visible ? p.state : "HIDDEN"));
    return {
      step,
      openPaise,
      due: openPaise ? left.due : null,
      state: openPaise
        ? "OPEN"
        : (["DONE", "WAITING", "DRAFT", "HIDDEN", "STOPPED"].find((x) =>
            states.includes(x),
          ) ?? (i < at || closed ? "NONE" : "NOT_YET")),
      papers: own,
    };
  });
}
/** The journals of these papers and what the posting queue says of them. */
function booksOf(s, a, papers) {
  const ids = JSON.stringify(papers.map((p) => p.id)),
    of = new Map(papers.map((p) => [p.key, p])),
    journals = s
      .all(
        `SELECT l.from_type,l.from_id,j.*,(SELECT r.number FROM fin_journals r WHERE r.reverses_id=j.id) reversed_by FROM fin_doc_links l JOIN fin_journals j ON j.id=l.to_id
         WHERE l.company_id=? AND l.kind='JOURNAL' AND l.deleted_at IS NULL AND l.from_id IN (SELECT value FROM json_each(?)) ORDER BY j.posting_date,j.number`,
        s.c,
        ids,
      )
      .filter(
        (j) =>
          of.has(keyOf(j.from_type, j.from_id)) &&
          can(a, postingsView, { projectId: j.project_id }),
      ),
    queue = s.all(
      `SELECT q.doc_type,q.doc_id,q.module,q.project_id,q.state,g.result,g.reason,g.facts FROM core_posting_queue q LEFT JOIN fin_posting_log g ON g.queue_id=q.id
       WHERE q.company_id=? AND q.deleted_at IS NULL AND q.doc_id IN (SELECT value FROM json_each(?)) ORDER BY q.created_at,q.rowid`,
      s.c,
      ids,
    );
  const posted = (p) => {
    const own = journals.filter((j) => keyOf(j.from_type, j.from_id) === p.key),
      sent = queue.filter(
        (q) => q.doc_id === p.id && namesOf(p.spec).includes(q.doc_type),
      ),
      failed = sent.find((q) => q.state === "FAILED"),
      counts = own.some((j) => j.kind !== "REVERSAL" && !j.reversed_by);
    return {
      state: failed
        ? "FAILED"
        : counts
          ? "POSTED"
          : sent.some((q) => q.state === "WAITING")
            ? "WAITING"
            : sent.some((q) => q.result === "MEMO")
              ? "MEMO"
              : "NONE",
      reason: failed?.reason ?? null,
      facts: failed
        ? factsFor(
            a,
            failed.module,
            failed.project_id,
            JSON.parse(failed.facts ?? "{}"),
          )
        : {},
      journals: own.map((j) => ({
        id: j.id,
        number: j.number,
        kind: j.kind,
        reversedBy: j.reversed_by ?? null,
      })),
    };
  };
  return { journals, posted };
}
function linesOf(s, a, journals) {
  const lines = Map.groupBy(
    s.all(
      `SELECT l.*,c.code account,c.name account_name FROM fin_journal_lines l JOIN fin_accounts c ON c.id=l.account_id
       WHERE l.company_id=? AND l.journal_id IN (SELECT value FROM json_each(?)) ORDER BY l.line_no`,
      s.c,
      JSON.stringify(journals.map((j) => j.id)),
    ),
    (l) => l.journal_id,
  );
  return journals.map((j) => {
    const free = salaryFree(a, j.module, j.project_id);
    return {
      id: j.id,
      number: j.number,
      kind: j.kind,
      day: j.posting_date,
      project: j.project_id,
      paper: { type: j.from_type, id: j.from_id, no: j.source_no },
      reversedBy: j.reversed_by ?? null,
      debitPaise: free ? j.debit_paise : null,
      creditPaise: free ? j.credit_paise : null,
      lines: (lines.get(j.id) ?? []).map((l) => ({
        no: l.line_no,
        account: l.account,
        accountName: l.account_name,
        debitPaise: free ? l.debit_paise : null,
        creditPaise: free ? l.credit_paise : null,
        ...placesOf(l),
      })),
    };
  });
}
/** The places of a line of the books, in the names of the API. */
export const placesOf = (l) => ({
  project: l.project_id,
  wbs: l.wbs_code,
  costCode: l.cost_code,
  department: l.department,
  employee: l.employee_code,
  partner: l.partner_name,
  gstin: l.gstin,
  itemCategory: l.item_category,
  reference: l.reference,
});
/** The number, the page and the name of a paper, or null to a person who may not
 * open it. Used for each line of a drill. */
export function paperLinks(s, a, list) {
  const papers = readPapers(
    s,
    a,
    list.flatMap(({ type, id }) => {
      const spec = documentOf(type);
      return spec ? [{ type: spec.type, id }] : [];
    }),
  );
  return (type, id) => {
    const spec = documentOf(type),
      p = spec && papers.get(keyOf(spec.type, id));
    return p?.visible ? { ...brief(p), label: p.spec.label } : null;
  };
}
export const numberOf = (p) =>
  p.spec.no ? p.spec.no(p.row) : (p.row.reference ?? "");
const brief = (p) => ({
  type: p.type,
  id: p.id,
  no: numberOf(p),
  page: p.spec.page ?? null,
});
// The paper as the page shows it.
function nodeOf(s, a, p, { names, notes, posted }) {
  if (!p.visible) return { hidden: true, step: p.step ?? null };
  return {
    ...brief(p),
    label: p.spec.label,
    step: p.step ?? null,
    day: p.spec.day?.(p.row)?.slice(0, 10) ?? null,
    amountPaise: p.priced ? p.amount : null,
    party: p.spec.party?.(s, p.row) ?? null,
    project: p.project ?? null,
    state: p.state,
    waitingWith: names.waiting(p),
    approvedBy: names.approved(p),
    note: notes.get(p.key) ?? null,
    posted: posted(p),
  };
}
function people(s, deps, a, papers) {
  const shown = papers.filter((p) => p.visible && p.approval),
    last = new Map(
      s
        .all(
          `SELECT h.instance_id,h.actor_name name,h.role,h.created_at FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id AND w.cycle=h.cycle
           WHERE h.company_id=? AND h.action='approve' AND h.instance_id IN (SELECT value FROM json_each(?)) ORDER BY h.seq,h.ordinal,h.created_at`,
          s.c,
          JSON.stringify(shown.map((p) => p.approval.id)),
        )
        .map((h) => [h.instance_id, h]),
    ),
    flow = workflow(deps);
  return {
    waiting: (p) =>
      p.state === "WAITING" && p.approval?.status === "SUBMITTED"
        ? flow.waitingNames(a, p.approval.doc_type, p.id)
        : [],
    approved(p) {
      const h =
        p.approval?.status === "APPROVED" ? last.get(p.approval.id) : null;
      return h ? { name: h.name, role: h.role, at: h.created_at } : null;
    },
  };
}
// The paper that was asked for. A journal stands for its paper.
function rootOf(s, a, type, id) {
  const spec = documentOf(String(type));
  check(spec, 404, "This kind of paper is not known");
  check(can(a, spec.right), 403, "You may not open this paper");
  // Some pages open a paper by its number: PO-0398.
  const key =
      s.one(
        `SELECT id FROM ${spec.table} WHERE company_id=?1 AND id=?2 AND deleted_at IS NULL`,
        s.c,
        String(id),
      )?.id ??
      (spec.no
        ? null
        : s.one(
            `SELECT id FROM ${spec.table} WHERE company_id=?1 AND reference=?2 AND deleted_at IS NULL`,
            s.c,
            String(id),
          )?.id),
    root = readPapers(s, a, [{ type: spec.type, id: key ?? "" }]).get(
      keyOf(spec.type, key ?? ""),
    );
  check(root, 404, "Paper not found");
  check(root.visible, 403, "You may not open this paper");
  if (spec.type !== journalType) return root;
  const { source_type, source_id } = root.row;
  return documentOf(source_type)
    ? { ...rootOf(s, a, source_type, source_id), journal: root }
    : root;
}
function chainOf(deps, a, type, id) {
  const s = finScope(deps, a, traceView, traceFlag),
    root = rootOf(s, a, type, id),
    rows = [...walk(s, root, false), ...walk(s, root, true)],
    chain = Object.keys(root.spec.steps ?? {})[0] ?? null,
    papers = readPapers(s, a, [
      root,
      ...rows.flatMap((l) => [
        { type: l.from_type, id: l.from_id },
        { type: l.to_type, id: l.to_id },
      ]),
    ]);
  for (const p of papers.values())
    Object.assign(p, {
      step: chain ? p.spec.steps?.[chain] : undefined,
      settled: p.spec.settled?.(p.row, s) ?? 0,
      due: p.spec.due?.(p.row, s) ?? null,
    });
  // Several rows of one bill take from the same paper: they are one link.
  const links = new Map(),
    notes = new Map();
  for (const l of rows) {
    const [from, to] = [
      keyOf(l.from_type, l.from_id),
      keyOf(l.to_type, l.to_id),
    ];
    if (!papers.has(from) || !papers.has(to)) continue;
    const key = from + ">" + to,
      old = links.get(key),
      ids = old?.ids ?? new Set();
    if (l.note && papers.get(from).visible) notes.set(to, l.note);
    if (ids.has(l.id)) continue;
    links.set(key, {
      from,
      to,
      ids: ids.add(l.id),
      whole: !!l.whole || !!old?.whole,
      amount:
        l.amount_paise == null || old?.amount === null
          ? null
          : (old?.amount ?? 0) + l.amount_paise,
    });
  }
  const all = [...papers.values()],
    steps = chain
      ? stepsOf({
          steps: chains[chain],
          papers: all.filter((p) => p.step),
          links: [...links.values()],
          at: chains[chain].indexOf(papers.get(root.key).step),
          built: filled(chain),
        })
      : [];
  return {
    s,
    root: papers.get(root.key),
    journal: root.journal,
    chain,
    steps,
    all,
    notes,
  };
}
const openOf = (steps) =>
  steps
    .filter((x) => x.openPaise)
    .map(({ step, openPaise, due }) => ({ step, openPaise, due }));
// A step lists this many papers. The rest stay in their own register.
const shownPapers = 40;
/** The chain of a paper, its journals with their lines, and what is open. */
export function trace(deps, a, type, id) {
  const { s, root, journal, chain, steps, all, notes } = chainOf(
      deps,
      a,
      type,
      id,
    ),
    visible = all.filter((p) => p.visible),
    { journals, posted } = booksOf(s, a, visible),
    kit = { names: people(s, deps, a, visible), notes, posted },
    node = (p) => nodeOf(s, a, p, kit);
  return {
    paper: {
      ...node(root),
      projectName:
        s.one(
          "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
          s.c,
          root.project ?? "",
        )?.name ?? null,
    },
    journalId: journal?.id ?? null,
    chain,
    steps: steps.map(({ papers, ...x }) => ({
      ...x,
      count: papers.length,
      papers: papers.slice(0, shownPapers).map(node),
    })),
    related: all.filter((p) => !p.step && p !== root && p.visible).map(node),
    open: openOf(steps),
    journalCount: journals.length,
    journals: linesOf(
      s,
      a,
      // The journals of the paper itself come first.
      journals
        .sort(
          (x, y) =>
            Number(y.from_id === root.id) - Number(x.from_id === root.id),
        )
        .slice(0, 50),
    ),
  };
}
/** One line for the page of a paper: is it in the books, and where is its money. */
export function docBar(deps, a, type, id) {
  const { s, root, steps } = chainOf(deps, a, type, id),
    { posted } = booksOf(s, a, [root]),
    at = steps.findIndex((x) => x.step === root.step),
    names = (list) =>
      list.flatMap((x) =>
        x.papers
          .filter((p) => p.visible && p !== root)
          .slice(-3)
          .map((p) => ({
            ...brief(p),
            label: p.spec.label,
            step: x.step,
            state: p.state,
            day: p.spec.day?.(p.row)?.slice(0, 10) ?? null,
          })),
      );
  return {
    ...brief(root),
    posted: posted(root),
    previous: names(steps.slice(0, Math.max(0, at))),
    next: names(at < 0 ? [] : steps.slice(at + 1)),
    open: openOf(steps),
  };
}
