// Quality approvals (ERP-112): everything of Quality that waits for a decision, with its
// step, the person, since when and until when. The papers stand in the approval engine;
// the decision of an NCR, the acceptance of a lot and the signature of the client are
// taken on their own pages and stand in the same list. Also here: the thread of every
// record and the Quality group of a project.
import {
  approvalFlag as flag,
  closureType,
  homeView,
  ncrDecide,
  ncrFlag,
  ncrView,
  requestFlag,
  requestType,
  requestView,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { approvalsPath, groupEntity, qaPapers, slaOf } from "../../../shared/qaApprovals.js";
import { lotApprove } from "../../../shared/qaTests.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { peopleOf } from "../../platform/workflow/paperFacts.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { linksNamed, registerCommentRecord } from "../ui/comments.js";
import { instant, store } from "../updates/store.js";
import { noShowFrom } from "./inspect.js";
import { lotsToDecide } from "./lots.js";
import { askedFor, factOf, saidOf } from "./protocol.js";
import { qaProjects, qaScope } from "./service.js";
const pageSize = 20,
  hour = 3600000,
  plain = 24,
  quoted = (names) => names.map((x) => `'${x}'`).join(),
  on = (deps, actor, key) => isEnabled(deps.db, key, deps.config.mode, actor.companyId),
  plus = (at, hours) => new Date(Date.parse(at) + hours * hour).toISOString(),
  link = (path, id, project) => path + "?" + new URLSearchParams({ id, project });
// ---------- the papers of the engine ----------
// The same rule as canView of each paper, for a whole list.
function readable(deps, actor, projects) {
  const parts = projects.flatMap(({ code }) => {
    const types = Object.entries(qaPapers)
      .filter(([, p]) => can(actor, p.right, { projectId: code }) && on(deps, actor, p.flag))
      .map(([type]) => type);
    return types.length ? [`(w.project_id='${code.replaceAll("'", "''")}' AND w.doc_type IN (${quoted(types)}))`] : [];
  });
  return `FROM wf_instances w LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL WHERE w.company_id=? AND w.deleted_at IS NULL AND (${parts.join(" OR ") || "0"})`;
}
function paperRow(g, flow, id) {
  const { s, actor } = g,
    paper = s.find("wf_instances", id),
    { doc_type: docType, doc_id: docId } = paper,
    { title, entity } = qaPapers[docType],
    row = s.find(entity, docId),
    p = flow.describe(actor, id),
    waiting = p.waitingWith,
    now = instant(g.deps),
    task = waiting && s.one("SELECT due_by FROM wf_tasks WHERE id=?", p.taskId),
    asked = waiting && askedFor(docType, row);
  return {
    id,
    docType,
    docId,
    entity,
    title,
    reference: p.docNo,
    project: paper.project_id,
    fact: factOf(s, docType, row),
    by: p.generatedBy.name,
    madeAt: p.generatedBy.at,
    offline: !!(row.entered_offline ?? row.raised_offline),
    cycle: p.cycle,
    status: p.status,
    step: waiting?.step ?? null,
    names: waiting?.names ?? [],
    cover: waiting?.cover?.cover ?? null,
    since: waiting?.since ?? null,
    due: waiting ? (asked ?? task.due_by) : null,
    sla: waiting ? slaOf({ since: waiting.since, due: task.due_by, soon: asked }, now) : null,
    decidedAt: waiting ? null : paper.updated_at,
    remark:
      p.status === "RETURNED"
        ? (p.history.findLast((h) => h.action === "return")?.remark ?? null)
        : null,
    blocked: p.blocked ?? null,
    said: p.said ?? saidOf(s, docType, docId),
    steps: p.steps.map((x) => ({ label: x.label, state: x.state, by: x.by ?? null })),
    link: p.card?.link ?? null,
  };
}
// ---------- the decisions on their own pages ----------
const decision = (g, x) => ({
  id: x.key,
  entity: null,
  project: g.projectId,
  offline: false,
  cycle: 1,
  status: "SUBMITTED",
  cover: null,
  decidedAt: null,
  remark: null,
  blocked: null,
  said: 0,
  steps: [],
  note: null,
  due: null,
  ...x,
  sla: x.sla ?? slaOf(x, instant(g.deps)),
});
// An NCR without a decision waits for the Quality Manager. While its test is out, the time
// of the decision does not run.
function dispositions(g) {
  if (!can(g.actor, ncrView, g) || !on(g.deps, g.actor, ncrFlag)) return [];
  return g.s
    .all(
      "SELECT n.*,u.name maker FROM qa_ncrs n JOIN iam_users u ON u.id=n.created_by WHERE n.company_id=? AND n.project_id=? AND n.status='OPEN' AND n.disposition IS NULL AND n.deleted_at IS NULL",
      g.s.c,
      g.projectId,
    )
    .map((n) => {
      const test = g.s.one(
        "SELECT reference,title,due_on FROM qa_test_requests WHERE company_id=? AND ncr_id=? AND done_on IS NULL AND state NOT IN ('DONE','CANCELLED') AND deleted_at IS NULL ORDER BY due_on LIMIT 1",
        g.s.c,
        n.id,
      );
      return decision(g, {
        key: "ncr_" + n.id,
        docType: closureType,
        docId: n.id,
        entity: "qa_ncrs",
        title: "Decision of an NCR",
        reference: n.reference,
        fact: n.defect,
        by: n.maker,
        madeAt: n.created_at,
        step: "Severity and decision",
        names: peopleOf(g.s, "QCMGR", g.projectId),
        since: n.created_at,
        due: test ? null : plus(n.created_at, plain),
        ...(test && { sla: "TEST", note: [test.reference, test.title, test.due_on] }),
        blocked: qaPapers[closureType].stops,
        said: saidOf(g.s, closureType, n.id),
        link: link("/qa/ncrs", n.id, g.projectId),
        mine: can(g.actor, ncrDecide, g),
      });
    });
}
function lotDecisions(g) {
  if (!can(g.actor, testView, g) || !on(g.deps, g.actor, testFlag)) return [];
  return lotsToDecide(g).map((x) =>
    decision(g, {
      key: "lot_" + x.id,
      docType: "QA_LOT",
      docId: x.id,
      title: "Acceptance of a lot",
      reference: x.reference,
      fact: [x.item, x.supplier].filter(Boolean).join(" · "),
      by: null,
      madeAt: x.created_at,
      step: "Quality Manager",
      names: peopleOf(g.s, "QCMGR", g.projectId),
      since: x.since,
      due: plus(x.since, plain),
      blocked: "The lot stays on quality hold in Stores",
      note: x.failed ? ["A test of this lot failed. Reject the lot"] : null,
      link: `/qa/test-tracker?${new URLSearchParams({ id: "lot_" + x.id, project: g.projectId })}`,
      mine: can(g.actor, lotApprove, g) && x.receiver !== g.actor.userId,
    }),
  );
}
// The client's consultant signs in the portal; here it only says for whom we wait.
function signatures(g) {
  if (!can(g.actor, requestView, g) || !on(g.deps, g.actor, requestFlag)) return [];
  return g.s
    .all(
      "SELECT r.*,u.name maker FROM qa_inspection_requests r JOIN iam_users u ON u.id=r.created_by WHERE r.company_id=? AND r.project_id=? AND r.state='WITNESS' AND r.deleted_at IS NULL",
      g.s.c,
      g.projectId,
    )
    .map((r) =>
      decision(g, {
        key: "sign_" + r.id,
        docType: requestType,
        docId: r.id,
        entity: "qa_inspection_requests",
        title: qaPapers[requestType].title,
        reference: r.reference,
        fact: r.title,
        by: r.maker,
        madeAt: r.created_at,
        step: "Signature of the client",
        names: peopleOf(g.s, "CONSULTANT", g.projectId),
        since: r.decided_at,
        due: noShowFrom(g, r),
        blocked: qaPapers[requestType].stops,
        said: saidOf(g.s, requestType, r.id),
        link: link("/qa/inspection-requests", r.id, g.projectId),
        mine: false,
      }),
    );
}
const ownDecisions = (g) => [...dispositions(g), ...lotDecisions(g), ...signatures(g)];
// Late first, then what is due first; what has no time of its own stands last.
const first = (a, b) =>
  (a.due ?? "9").localeCompare(b.due ?? "9") || String(a.reference).localeCompare(String(b.reference));
// GET qa/approvals?projectId=&waitingWith=me&status=done&offset=
export function listApprovals(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, homeView, flag),
    offset = Number(q.offset ?? 0),
    list = q.waitingWith ? "me" : (q.status ?? "open"),
    s = store(deps, actor),
    flow = workflow(deps),
    g = { deps, actor, s };
  check(Number.isSafeInteger(offset) && offset >= 0, 422, "Check the page");
  check(
    (!q.waitingWith || q.waitingWith === "me") && ["me", "open", "done"].includes(list),
    422,
    "Choose a list",
  );
  const from = readable(deps, actor, projects),
    light = (x) => ({ id: x.id, paper: true, due: x.due_by, reference: x.doc_no }),
    waiting = s
      .all(`SELECT w.id,w.doc_no,t.due_by ${from} AND w.status IN ('SUBMITTED','RETURNED')`, s.c)
      .map(light),
    own = projects.flatMap((p) => ownDecisions({ ...g, projectId: p.code })),
    // The engine says what waits for this person: the role, the stand-in, the limits, and
    // never the own paper.
    asked = new Set(
      projects
        .flatMap((p) => flow.homeItems(actor, "waiting", p.code))
        .filter((d) => Object.hasOwn(qaPapers, d.docType))
        .map((d) => d.id),
    ),
    lists = {
      me: [...waiting.filter((x) => asked.has(x.id)), ...own.filter((x) => x.mine)].sort(first),
      open: [...waiting, ...own].sort(first),
    },
    counts = {
      me: lists.me.length,
      open: lists.open.length,
      done: s.one(`SELECT count(*) n ${from} AND w.status IN ('APPROVED','REJECTED')`, s.c).n,
    },
    rows =
      list === "done"
        ? s
            .all(
              `SELECT w.id,w.doc_no,t.due_by ${from} AND w.status IN ('APPROVED','REJECTED') ORDER BY w.updated_at DESC,w.doc_no LIMIT ? OFFSET ?`,
              s.c,
              pageSize,
              offset,
            )
            .map(light)
        : lists[list].slice(offset, offset + pageSize);
  return {
    projects,
    list,
    counts,
    rows: rows.map(({ mine: _mine, ...x }) => (x.paper ? paperRow(g, flow, x.id) : x)),
    total: counts[list],
    offset,
    limit: pageSize,
  };
}
// ---------- the threads ----------
// A message that names a record of the project links to it, for a reader who may open that
// record. It never changes the record.
const kinds = Object.fromEntries(
  Object.entries(qaPapers)
    .filter(([, p]) => p.prefix)
    .map(([type, p]) => [p.prefix, type]),
);
const linksIn = (deps, actor, projectId) => {
  const s = store(deps, actor);
  return linksNamed((reference) => {
    const type = kinds[reference.split("-")[0]],
      row =
        type &&
        s.one(
          `SELECT id FROM ${qaPapers[type].entity} WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
          s.c,
          projectId,
          reference,
        ),
      resolver = deps.workflowResolvers[type];
    return row && resolver.canView(actor, row.id, projectId) === true
      ? resolver.card({ doc_id: row.id, project_id: projectId }).link
      : null;
  });
};
for (const entity of new Set(Object.values(qaPapers).map((p) => p.entity))) {
  const [type, paper] = Object.entries(qaPapers).find(([, p]) => p.entity === entity);
  registerCommentRecord(entity, (deps, actor, id) => {
    const row = store(deps, actor).find(entity, id),
      resolver = deps.workflowResolvers[type];
    check(
      row &&
        on(deps, actor, flag) &&
        // A draft belongs to the person who writes it.
        (row.state !== "DRAFT" || entity !== "qa_inspection_requests") &&
        resolver.canView(actor, id, row.project_id) === true,
      404,
      "Record not found",
    );
    return {
      projectId: row.project_id,
      module: "qa",
      permission: paper.right,
      title: row.reference ?? paper.title,
      link: resolver.card({ doc_id: id, project_id: row.project_id }).link,
      links: linksIn(deps, actor, row.project_id),
    };
  });
}
// The Quality group of a project: one thread for its people. Supervisors and Site
// Engineers belong to it, so it opens with the right to see the requests.
registerCommentRecord(groupEntity, (deps, actor, projectId) => {
  qaScope(deps, actor, projectId, requestView, flag);
  return {
    projectId,
    module: "qa",
    permission: requestView,
    title: "Quality group " + projectId,
    link: "/qa/inspection-requests?" + new URLSearchParams({ project: projectId, q: "group" }),
    links: linksIn(deps, actor, projectId),
  };
});
export const routes = [["get", approvalsPath, homeView, listApprovals]];
