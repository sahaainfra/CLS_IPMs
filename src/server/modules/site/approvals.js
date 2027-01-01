// Site work approvals (ERP-098): everything of the site that waits for a person
// and everything that is on its way, each with its steps, since when, and how
// long it may take. The approval engine holds and decides all of it; this page
// reads it. Also here: the threads of the records and the group of a project.
import {
  approvalFlag as flag,
  deskView,
  itemType,
} from "../../../shared/site.js";
import {
  approvalsPath,
  groupEntity,
  paperOf,
  requestType,
  sitePapers,
} from "../../../shared/siteApprovals.js";
import {
  reqFlag,
  requisitionsPath,
  storesHome,
} from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { registerCommentRecord } from "../ui/comments.js";
import { instant, store } from "../updates/store.js";
import { run, visibleItems } from "./desk.js";
import { carried, saidOf } from "./protocol.js";
import { siteProjects, siteScope } from "./service.js";
import { seesItem } from "./workItems.js";
const pageSize = 20,
  types = [...Object.keys(sitePapers), requestType],
  quoted = (names) => names.map((x) => `'${x}'`).join(),
  on = (deps, actor, key) =>
    isEnabled(deps.db, key, deps.config.mode, actor.companyId);
// ---------- what a person may read ----------
// The same rules as canView of each paper, for a whole list: the right and the
// switch of its kind, a work item only when the person sees the item, and a
// requisition of the desk only with the right to Stores.
function readable(deps, actor, s, projects) {
  const args = { c: s.c, me: actor.userId },
    parts = projects.flatMap(({ code: projectId }, n) => {
      args["q" + n] = projectId;
      const open = Object.entries(sitePapers)
          .filter(
            ([type, p]) =>
              type !== itemType &&
              can(actor, p.right, { projectId }) &&
              on(deps, actor, p.flag),
          )
          .map(([type]) => type),
        out = open.length
          ? [`(w.project_id=:q${n} AND w.doc_type IN (${quoted(open)}))`]
          : [];
      if (
        can(actor, storesHome, { projectId }) &&
        on(deps, actor, reqFlag)
      )
        out.push(
          `(w.project_id=:q${n} AND w.doc_type='${requestType}' AND EXISTS (SELECT 1 FROM inv_requisitions r WHERE r.id=w.doc_id AND r.source_work_item_id IS NOT NULL))`,
        );
      return out;
    }),
    scopes = projects
      .map((p) => ({ deps, actor, s, projectId: p.code }))
      .filter((g) => can(actor, deskView, g));
  if (scopes.length && on(deps, actor, sitePapers[itemType].flag)) {
    const items = visibleItems(scopes);
    Object.assign(args, items.args);
    parts.push(
      `(w.doc_type='${itemType}' AND EXISTS (SELECT 1 FROM site_work_items i WHERE i.id=w.doc_id AND ${items.where}))`,
    );
  }
  return {
    from: `FROM wf_instances w LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL WHERE w.company_id=:c AND w.deleted_at IS NULL AND (${parts.join(" OR ") || "0"})`,
    args,
  };
}
const states = {
    open: "w.status IN ('SUBMITTED','RETURNED')",
    done: "w.status IN ('APPROVED','REJECTED')",
  },
  // What is due first stands first.
  order = {
    open: "coalesce(t.due_by,'9'),w.doc_no",
    done: "w.updated_at DESC,w.doc_no",
  };
// ---------- what a paper is about ----------
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0),
  work = (rows) =>
    rows.length
      ? {
          text: rows[0].name,
          milli: rows[0].milli,
          unit: rows[0].unit,
          more: rows.length - 1,
        }
      : {},
  facts = {
    site_work_items: (s, row) => ({ text: row.title }),
    site_daily_labour: (s, row) => ({
      day: row.day,
      people: sum(
        s.all(
          "SELECT headcount n FROM site_daily_labour_lines WHERE company_id=? AND labour_id=? AND deleted_at IS NULL",
          s.c,
          row.id,
        ),
        "n",
      ),
    }),
    site_daily_measure_sheets: (s, row) => ({
      day: row.day,
      ...work(
        s.all(
          "SELECT a.title name,r.quantity_milli milli,r.unit FROM site_daily_measures r JOIN plan_activities a ON a.id=r.activity_id WHERE r.company_id=? AND r.sheet_id=? AND r.deleted_at IS NULL ORDER BY a.code,r.rowid",
          s.c,
          row.id,
        ),
      ),
    }),
    site_hindrances: (s, row) => ({ text: row.title, cause: row.cause }),
    site_dprs: (s, row) => ({ day: row.day }),
    site_quantity_sheets: (s, row) => ({
      text: s.one(
        "SELECT d.drawing_no||' Rev '||r.revision name FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND r.id=?",
        s.c,
        row.revision_id,
      )?.name,
    }),
    inv_requisitions: (s, row) =>
      work(
        s.all(
          "SELECT i.name,l.quantity_milli milli,l.unit FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.requisition_id=? AND l.deleted_at IS NULL ORDER BY l.position",
          s.c,
          row.id,
        ),
      ),
  };
function rowOf(g, flow, id) {
  const { s, actor } = g,
    paper = s.find("wf_instances", id),
    { doc_type: docType, doc_id: docId, project_id: projectId } = paper,
    { title, entity } = paperOf(docType),
    row = s.find(entity, docId),
    p = flow.describe(actor, id),
    waiting = p.waitingWith;
  return {
    id,
    taskId: p.taskId,
    docType,
    docId,
    title,
    reference: p.docNo,
    project: projectId,
    fact: facts[entity](s, row),
    by: p.generatedBy.name,
    madeAt: p.generatedBy.at,
    offline: !!row.entered_offline,
    cycle: p.cycle,
    status: p.status,
    step: waiting?.step ?? null,
    kind: p.steps.find((x) => x.state === "WAITING")?.kind ?? null,
    names: waiting?.names ?? [],
    cover: waiting?.cover ?? null,
    // The bar: who made it, and each step with its state.
    steps: p.steps.map((x) => ({
      label: x.label,
      state: x.state,
      by: x.by ?? null,
    })),
    since: waiting?.since ?? null,
    due: waiting?.dueBy ?? null,
    slaHours: waiting?.dueBy
      ? Math.round(
          (Date.parse(waiting.dueBy) - Date.parse(waiting.since)) / 3600000,
        )
      : null,
    overdue: !!waiting?.dueBy && waiting.dueBy < instant(g.deps),
    decidedAt: waiting ? null : paper.updated_at,
    remark:
      p.status === "RETURNED"
        ? (p.history.findLast((h) => h.action === "return")?.remark ?? null)
        : null,
    blocked: p.blocked ?? null,
    carried: p.carried ?? carried({ ...g, projectId }, docType, row),
    said: p.said ?? saidOf(s, docType, docId),
    canAct: p.canAct.filter((x) => x !== "reject"),
    // A code of the person is asked on the paper itself.
    onPaper: !!p.review?.stepUp,
    link: p.card?.link ?? null,
  };
}
// GET site/approvals?projectId=&waitingWith=me&status=done&offset=
export function listApprovals(deps, { actor, query: q = {} }) {
  const projects = siteProjects(deps, actor, q.projectId, deskView, flag),
    offset = Number(q.offset ?? 0),
    list = q.waitingWith ? "me" : (q.status ?? "open"),
    s = store(deps, actor),
    g = { deps, actor, s },
    flow = workflow(deps);
  check(Number.isSafeInteger(offset) && offset >= 0, 422, "Check the page");
  check(
    (!q.waitingWith || q.waitingWith === "me") && (list === "me" || states[list]),
    422,
    "Choose a list",
  );
  // The engine says what waits for this person: the role, the stand-in, the
  // limits, and never the own paper.
  const mine = projects
      .flatMap((p) => flow.homeItems(actor, "waiting", p.code))
      .filter(
        (d) =>
          types.includes(d.docType) &&
          (d.docType !== requestType ||
            s.find("inv_requisitions", d.docId)?.source_work_item_id),
      )
      .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.docNo.localeCompare(b.docNo)),
    { from, args } = readable(deps, actor, s, projects),
    count = (x) => run(s, "get", `SELECT count(*) n ${from} AND ${states[x]}`, args).n,
    counts = { me: mine.length, open: count("open"), done: count("done") },
    ids =
      list === "me"
        ? mine.slice(offset, offset + pageSize)
        : run(
            s,
            "all",
            `SELECT w.id ${from} AND ${states[list]} ORDER BY ${order[list]} LIMIT :size OFFSET :skip`,
            { ...args, size: pageSize, skip: offset },
          );
  return {
    projects,
    list,
    counts,
    rows: ids.map((x) => rowOf(g, flow, x.id)),
    total: counts[list],
    offset,
    limit: pageSize,
  };
}
// ---------- the threads ----------
// A message that names a record of the project links to it, for a reader who may
// open that record. It never changes the record.
const kinds = Object.fromEntries(
  types.map((type) => [paperOf(type).prefix, type]),
);
const linkOf = (resolver, type, id, projectId) =>
  type === requestType
    ? requisitionsPath + "?" + new URLSearchParams({ id, project: projectId })
    : resolver.card({ doc_id: id, project_id: projectId }).link;
const linksIn = (deps, actor, projectId) => (texts) => {
  const s = store(deps, actor),
    found = new Set(
      texts.flatMap((x) => x.match(/\b[A-Z]{2,3}-\d{3,}\b/g) ?? []),
    ),
    out = {};
  for (const reference of [...found].slice(-100)) {
    const type = kinds[reference.split("-")[0]],
      row =
        type &&
        s.one(
          `SELECT id FROM ${paperOf(type).entity} WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL`,
          s.c,
          projectId,
          reference,
        ),
      resolver = deps.workflowResolvers[type];
    if (row && resolver.canView(actor, row.id, projectId) === true)
      out[reference] = linkOf(resolver, type, row.id, projectId);
  }
  return out;
};
for (const [type, paper] of Object.entries(sitePapers))
  // A work item keeps its words in its own history.
  if (type !== itemType)
    registerCommentRecord(paper.entity, (deps, actor, id) => {
      const row = store(deps, actor).find(paper.entity, id),
        resolver = deps.workflowResolvers[type];
      check(
        row && resolver.canView(actor, id, row.project_id) === true,
        404,
        "Record not found",
      );
      return {
        projectId: row.project_id,
        module: "site",
        permission: paper.right,
        title: row.reference,
        link: linkOf(resolver, type, id, row.project_id),
        links: linksIn(deps, actor, row.project_id),
      };
    });
// The requisition of the desk: the people of Stores, and those who see the work
// that asked for it.
registerCommentRecord("inv_requisitions", (deps, actor, id) => {
  const s = store(deps, actor),
    row = s.find("inv_requisitions", id),
    projectId = row?.project_id,
    item = row?.source_work_item_id && s.find("site_work_items", row.source_work_item_id),
    stores = !!row && deps.workflowResolvers[requestType].canView(actor, id, projectId);
  check(
    stores || (item && seesItem({ deps, actor, s, projectId }, item)),
    404,
    "Record not found",
  );
  return {
    projectId,
    module: stores ? "inv" : "site",
    permission: stores ? storesHome : deskView,
    title: row.reference,
    link: item
      ? "/site/desk?" + new URLSearchParams({ id: item.id, project: projectId })
      : linkOf(null, requestType, id, projectId),
    links: linksIn(deps, actor, projectId),
  };
});
// The Site work group of a project: one thread for its people.
registerCommentRecord(groupEntity, (deps, actor, projectId) => {
  siteScope(deps, actor, projectId, deskView, flag);
  return {
    projectId,
    module: "site",
    permission: deskView,
    title: "Site work group " + projectId,
    link:
      approvalsPath + "?" + new URLSearchParams({ project: projectId, q: "group" }),
    links: linksIn(deps, actor, projectId),
  };
});
export const routes = [["get", approvalsPath, deskView, listApprovals]];
