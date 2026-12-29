// The use log: every time a record of the ERP named a drawing, and what the
// check of the drawing said.
import { createHash } from "node:crypto";
import { emit, on } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import {
  drawingView,
  usesFlag as flag,
  usesPath,
  usesView,
} from "../../../shared/engg.js";
import { pageBuilt } from "../../../shared/enggPages.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { reportPaper } from "../core/reportPaper.js";
import { instant, offset, store, today } from "../updates/store.js";
import { drawingFields } from "./events.js";
import { optionOf } from "./options.js";
import { chosenProjects, dayOf, drawings, recordScope } from "./service.js";
export const uses = "engg_drawing_uses";
// ---------- the records that name drawings ----------
const sources = new Map();
const sourceKey = (module, docType) => module + ":" + docType;
// Every module says once, when it is loaded, which of its records are open:
//   isOpen({ deps, actor, s, projectId, docId })
//     answers false for a record that is closed or gone, true for an open one, or
//     { makerId, holders, revisionIds }: who made it, who else has the work in
//     hand, and the revisions it names now
//   name  the word for the record, as in "Measurement sheet"
//   link  ({ docId, projectId }) => the address of its page
export function registerDrawingUseSource(
  module,
  docType,
  isOpen,
  { name = "", link = undefined } = {},
) {
  check(
    valid(module) && valid(docType) && typeof isOpen === "function",
    422,
    "Say which record names the drawing",
  );
  sources.set(sourceKey(module, docType), { isOpen, name, link });
}
const sourceOf = (row) =>
  sources.get(sourceKey(row.source_module, row.source_type));
// The open record behind a row of the log, or null. A record that dropped the
// revision since then does not name it any more.
function openRecord(g, row) {
  const answer =
    row.source_id &&
    sourceOf(row)?.isOpen({
      deps: g.deps,
      actor: g.actor,
      s: g.s,
      projectId: row.project_id,
      docId: row.source_id,
    });
  if (!answer) return null;
  if (answer.revisionIds && !answer.revisionIds.includes(row.revision_id))
    return null;
  return { makerId: answer.makerId ?? row.used_by, holders: answer.holders ?? [] };
}
const linkOf = (row) => {
  const link =
    row.source_id &&
    sourceOf(row)?.link?.({ docId: row.source_id, projectId: row.project_id });
  return link && pageBuilt(link.split("?")[0]) ? link : null;
};
// ---------- the log ----------
// source: { module, docType, docId, docNo, fresh }. A fresh record that is refused
// is gone again with its number, so the log does not name it. A record that is saved again with the same revision
// keeps its line: the log says which records name which revision, once.
export function logUse(g, source, drawing, revision, refusal) {
  check(
    valid(source?.module) && valid(source.docType),
    422,
    "Say which record names the drawing",
  );
  const same =
    !refusal?.refused &&
    source.docId &&
    g.s.one(
      "SELECT id FROM engg_drawing_uses WHERE company_id=? AND source_module=? AND source_type=? AND source_id=? AND revision_id=? AND result='OK' AND words IS ? AND superseded_at IS NULL AND deleted_at IS NULL",
      g.s.c,
      source.module,
      source.docType,
      source.docId,
      revision.id,
      refusal?.words ?? null,
    );
  if (same) return same.id;
  const record = refusal?.refused && source.fresh ? {} : source;
  const id = g.s.save(uses, {
    project_id: g.projectId,
    source_module: source.module,
    source_type: source.docType,
    source_id: record.docId ?? null,
    source_no: record.docNo ?? null,
    drawing_id: drawing.id,
    revision_id: revision.id,
    drawing_no: drawing.drawing_no,
    revision: revision.revision,
    used_at: instant(g.deps),
    used_by: g.actor.userId,
    result: refusal?.refused ? "REFUSED" : "OK",
    reason: refusal?.reason ?? null,
    words: refusal?.words ?? null,
  });
  emit(
    g.deps,
    g.actor,
    refusal?.refused ? "engg.drawing.use_refused" : "engg.drawing.used",
    {
      ...drawingFields(drawing, revision),
      projectId: g.projectId,
      useId: id,
      sourceModule: source.module,
      sourceType: source.docType,
      sourceId: record.docId ?? null,
      sourceNo: record.docNo ?? null,
      ...(refusal?.refused && { reason: refusal.reason }),
    },
  );
  return id;
}
export const refusedIn = (g, from, to) =>
  g.s.one(
    "SELECT count(*) n FROM engg_drawing_uses WHERE company_id=? AND project_id=? AND result='REFUSED' AND used_at>=? AND used_at<? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    from,
    to,
  ).n;
// ---------- a later revision ----------
const taskId = (row, drawingId) =>
  ["engg-use", row.module, row.docType, row.docId, drawingId].join(":");
function tell(g, row, said, owner) {
  const id =
      taskId(
        {
          module: row.source_module,
          docType: row.source_type,
          docId: row.source_id,
        },
        row.drawing_id,
      ) +
      ":" +
      owner,
    person = g.s.person(owner),
    old = g.s.find("ui_work_items", id),
    title = `${row.source_no ?? (sourceOf(row)?.name || row.source_type)}: ${row.drawing_no} Rev ${row.revision} is ${said.word}`,
    { detail } = said;
  // A person who left the project is not told, and the release goes on.
  if (!person || !can(person, "ui.home.view", { projectId: row.project_id }))
    return;
  if (old)
    g.s.save("ui_work_items", { title, detail, completed_at: null }, old);
  else
    g.s.assign(
      id,
      owner,
      row.project_id,
      "engg",
      title,
      detail,
      g.day,
      linkOf(row) ?? "/work",
    );
}
// The people whose turn it is on the paper of a record.
const approvers = (g, row) =>
  g.s
    .all(
      `SELECT DISTINCT t.role FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id
       WHERE i.company_id=? AND i.doc_type=? AND i.doc_id=? AND i.status='SUBMITTED' AND t.action IS NULL AND t.cycle=i.cycle AND t.deleted_at IS NULL AND i.deleted_at IS NULL`,
      g.s.c,
      row.source_type,
      row.source_id,
    )
    .map((t) => g.s.role(t.role, row.project_id)?.id)
    .filter(Boolean);
// The record was put right: nobody has to look at it any more.
export function finishTasks(g, source, drawingIds) {
  if (!source?.docId) return;
  for (const drawingId of drawingIds) {
    const id = taskId(source, drawingId) + ":";
    for (const x of g.s.all(
      "SELECT id FROM ui_work_items WHERE company_id=? AND id>=? AND id<? AND completed_at IS NULL AND deleted_at IS NULL",
      g.s.c,
      id,
      id + "~",
    ))
      g.s.finish(x.id);
  }
}
// The open records that name the old revision are marked, and the maker and the
// person whose turn it is are told. A closed record stays as it was.
function eachOpenUse(deps, actor, p, said, mark = () => {}) {
  const s = store(deps, actor),
    g = { deps, actor, s, day: today(deps) };
  if (!optionOf(s, p.projectId, "engg.opt.reflag_on_new_revision")) return;
  for (const row of s.all(
    "SELECT * FROM engg_drawing_uses WHERE company_id=? AND revision_id=? AND result='OK' AND source_id IS NOT NULL AND superseded_at IS NULL AND deleted_at IS NULL ORDER BY used_at",
    s.c,
    p.revisionId,
  )) {
    const record = openRecord(g, row);
    if (!record) continue;
    mark(s, row);
    for (const owner of new Set([record.makerId, ...record.holders, ...approvers(g, row)]))
      tell(g, row, said, owner);
  }
}
on("engg.revision.superseded", (p, actor, deps) => {
  const said = {
    word: "superseded",
    detail: `Rev ${p.byRevision} is now in force. Check the work against Rev ${p.byRevision}.`,
  };
  eachOpenUse(deps, actor, p, said, (s, row) => {
    s.save(uses, { superseded_at: p.at }, row);
    emit(deps, actor, "engg.drawing.use_superseded", {
      projectId: row.project_id,
      drawingId: row.drawing_id,
      revisionId: row.revision_id,
      drawingNo: row.drawing_no,
      revision: row.revision,
      byRevisionId: p.byRevisionId,
      byRevision: p.byRevision,
      useId: row.id,
      sourceModule: row.source_module,
      sourceType: row.source_type,
      sourceId: row.source_id,
      sourceNo: row.source_no,
    });
  });
});
// No other revision takes the place of a withdrawn one, so the record keeps its
// drawing and the people decide what to do.
on("engg.revision.withdrawn", (p, actor, deps) =>
  eachOpenUse(deps, actor, p, {
    word: "withdrawn",
    detail: "Do not work to it. Ask the Document Controller which drawing to use.",
  }),
);
// ---------- the pages ----------
const shown = (row) => ({
  id: row.id,
  usedAt: row.used_at,
  person: row.person,
  projectId: row.project_id,
  source: sourceKey(row.source_module, row.source_type),
  sourceName: sourceOf(row)?.name || null,
  sourceNo: row.source_no,
  link: linkOf(row),
  drawingId: row.drawing_id,
  revisionId: row.revision_id,
  drawingNo: row.drawing_no,
  revision: row.revision,
  result: row.result,
  reason: row.reason,
  words: row.words,
  supersededAt: row.superseded_at,
  inForce: row.in_force,
});
const from = `FROM engg_drawing_uses x JOIN iam_users u ON u.id=x.used_by JOIN engg_drawing_revisions r ON r.id=x.revision_id LEFT JOIN engg_drawing_revisions n ON n.id=r.superseded_by_id
  WHERE x.company_id=? AND x.deleted_at IS NULL`,
  fields = "SELECT x.*,u.name AS person,n.revision AS in_force";
// The first moment of a day in India, as the times are kept.
const start = (day) => new Date(day + "T00:00:00+05:30").toISOString();
function filtered(deps, r) {
  const q = r.query ?? {},
    projects = chosenProjects(deps, r.actor, q.projectId, usesView, flag),
    s = store(deps, r.actor),
    first = dayOf(q.from, "Check the date"),
    last = dayOf(q.to, "Check the date"),
    [module, docType = null] = String(q.source ?? "").split(":");
  check(!q.result || ["OK", "REFUSED"].includes(q.result), 422, "Check the filter");
  const where =
      " AND x.project_id IN (SELECT value FROM json_each(?)) AND (? IS NULL OR x.drawing_id=?) AND (?='' OR x.source_module=?) AND (? IS NULL OR x.source_type=?) AND (? IS NULL OR x.used_at>=?) AND (? IS NULL OR x.used_at<?)",
    args = [
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
      q.drawingId || null,
      q.drawingId || null,
      module,
      module,
      docType,
      docType,
      first && start(first),
      first && start(first),
      last && start(offset(last, 1)),
      last && start(offset(last, 1)),
    ],
    chip =
      (q.result ? " AND x.result='" + q.result + "'" : "") +
      (q.superseded === "1" ? " AND x.superseded_at IS NOT NULL" : "");
  return { s, q, projects, where, args, chip, first, last };
}
function listUses(deps, r) {
  const { s, q, projects, where, args, chip } = filtered(deps, r),
    { page, size, skip } = pageOf(q),
    counts = s.one(
      "SELECT count(*) AS total,count(*) FILTER (WHERE x.result='REFUSED') AS refused,count(*) FILTER (WHERE x.superseded_at IS NOT NULL) AS superseded " +
        from +
        where,
      ...args,
    );
  return {
    projects,
    counts,
    rows: s
      .all(
        `${fields} ${from}${where}${chip} ORDER BY x.used_at DESC,x.id LIMIT ? OFFSET ?`,
        ...args,
        size,
        skip,
      )
      .map(shown),
    page: {
      page,
      size,
      total: s.one("SELECT count(*) AS n " + from + where + chip, ...args).n,
    },
  };
}
const columns = [
  ["time", "Time", 22],
  ["person", "Person", 18],
  ["project", "Project", 12],
  ["record", "Record", 22],
  ["drawing", "Drawing", 20],
  ["revision", "Revision", 10],
  ["result", "Result", 12],
  ["words", "Reason", 40],
].map(([key, label, width]) => ({ key, label, width }));
export const usesReport = "engg-uses";
const most = 5000;
function usesFile(deps, r) {
  const { s, q, projects, where, args, chip, first, last } = filtered(deps, r);
  check(q.format === "xlsx", 422, "Choose Excel");
  // A file that leaves rows out would look like the whole log.
  check(
    s.one("SELECT count(*) AS n " + from + where + chip, ...args).n <= most,
    422,
    "More than 5000 rows match. Choose a shorter period",
  );
  const rows = s
      .all(`${fields} ${from}${where}${chip} ORDER BY x.used_at DESC,x.id`, ...args)
      .map((x) => ({
        time: longDateTime(x.used_at),
        person: x.person,
        project: x.project_id,
        record: [sourceOf(x)?.name, x.source_no].filter(Boolean).join(" "),
        drawing: x.drawing_no,
        revision: "Rev " + x.revision,
        result: x.result === "OK" ? "Used" : "Refused",
        words: [
          x.words ?? "",
          x.superseded_at &&
            `Rev ${x.in_force ?? "—"} is in force since ${fullDate(x.superseded_at)}`,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    data = {
      key: "drawing-uses",
      logKey: usesReport,
      title: "Drawing use log",
      projectId: projects.length === 1 ? projects[0].code : "all",
      asOf: today(deps),
      from: first ?? undefined,
      to: last ?? undefined,
      filters: { result: q.result, source: q.source, drawingId: q.drawingId },
      rows,
      columns,
    };
  return reportPaper(
    deps,
    r.actor,
    {
      ...data,
      digest: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
    },
    q,
  );
}
const usesPage = (deps, r) =>
  r.query?.format ? usesFile(deps, r) : listUses(deps, r);
// What one record names, for its own page.
function bySource(deps, r) {
  const { module, docType, docId } = r.query ?? {};
  check(
    [module, docType, docId].every(valid),
    422,
    "Say which record names the drawing",
  );
  const { s, where, args } = filtered(deps, {
    actor: r.actor,
    query: { projectId: r.query.projectId },
  });
  return s
    .all(
      `${fields} ${from}${where} AND x.source_module=? AND x.source_type=? AND x.source_id=? ORDER BY x.used_at DESC,x.id LIMIT 200`,
      ...args,
      module,
      docType,
      docId,
    )
    .map(shown);
}
// The open records that name each revision of a drawing.
function whereUsed(deps, r) {
  const { row: drawing, ...g } = recordScope(
      deps,
      r.actor,
      drawings,
      r.query?.drawingId,
      drawingView,
      flag,
    ),
    seen = new Set();
  return g.s
    .all(
      `${fields} ${from} AND x.drawing_id=? AND x.result='OK' AND x.source_id IS NOT NULL ORDER BY x.used_at DESC,x.id LIMIT 500`,
      g.s.c,
      drawing.id,
    )
    .filter((x) => {
      const key = [x.source_module, x.source_type, x.source_id, x.revision_id].join();
      if (seen.has(key)) return false;
      seen.add(key);
      return !!openRecord(g, x);
    })
    .map(shown);
}
export const routes = [
  ["get", usesPath, usesView, usesPage],
  ["get", usesPath + "/by-source", usesView, bySource],
  ["get", usesPath + "/where", drawingView, whereUsed],
];
