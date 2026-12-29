// What the pages of the controlled copies read: who holds which revision, what
// is late, and one copy with what it replaces.
import {
  copyAcknowledge,
  movementFlag,
  transmittalCreate,
  transmittalFlag as flag,
  transmittalView,
} from "../../../shared/engg.js";
import { copyViews } from "../../../shared/enggMovement.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { atomic, store } from "../updates/store.js";
import {
  acknowledgeCopy,
  copies,
  copyWord,
  lateSince,
  recordScopeOfCopy,
} from "./copies.js";
import { recordHistory } from "./history.js";
import { fileUrl } from "./registerList.js";
import { chosenProjects, may } from "./service.js";
import { copyTold } from "./transmittalPages.js";
const json = JSON.stringify,
  fields = `c.*,r.revision,r.file_id,r.superseded_at AS replaced_at,d.id AS drawing_id,d.drawing_no,d.title,t.reference AS letter,u.name AS acknowledged_name,
  (SELECT o.revision FROM engg_drawing_revisions o WHERE o.superseded_by_id=r.id AND o.deleted_at IS NULL ORDER BY o.sequence DESC LIMIT 1) AS replaces,
  (SELECT n.revision FROM engg_drawing_revisions n WHERE n.id=r.superseded_by_id) AS replaced_by`,
  from =
    "engg_copies c JOIN engg_drawing_revisions r ON r.id=c.revision_id JOIN engg_drawings d ON d.id=r.drawing_id LEFT JOIN engg_transmittals t ON t.id=c.transmittal_id LEFT JOIN iam_users u ON u.id=c.acknowledged_by",
  // The hours of the setting differ by project: json_each(?) holds the moment of
  // each project before which an open copy is late.
  lateSql = "c.state='SENT' AND c.sent_at<(SELECT j.value FROM json_each(?) j WHERE j.key=c.project_id)",
  viewSql = {
    OPEN: "c.state='SENT'",
    LATE: lateSql,
    MINE: "c.state='SENT' AND c.holder_id=?",
    DONE: "c.state='ACKNOWLEDGED'",
  };
// The holder acknowledges. A firm does not sign in: the Document Controller
// records it when the firm has signed.
const mayAcknowledge = (g, c) =>
  c.state === "SENT" &&
  (c.holder_id
    ? c.holder_id === g.actor.userId && may(g, copyAcknowledge)
    : may(g, transmittalCreate));
const shape = (g, c) => ({
  id: c.id,
  projectId: c.project_id,
  drawingId: c.drawing_id,
  revisionId: c.revision_id,
  number: c.drawing_no,
  revision: c.revision,
  title: c.title,
  replaces: c.replaces,
  replacedBy: c.replaced_by,
  holder: c.holder_name,
  mine: c.holder_id === g.actor.userId,
  firm: !c.holder_id,
  place: c.place,
  sentAt: c.sent_at,
  at: c.acknowledged_at,
  by: c.acknowledged_name,
  device: c.device,
  word: copyWord(g, c),
  letter: c.transmittal_id && { id: c.transmittal_id, reference: c.letter },
  fileUrl: fileUrl({ id: c.revision_id, file_id: c.file_id }),
  canAcknowledge: mayAcknowledge(g, c),
});
const scopesOf = (deps, actor, projects) => {
  const s = store(deps, actor);
  return new Map(
    projects.map((p) => [p.code, { deps, actor, s, projectId: p.code }]),
  );
};
const lateBy = (scopes) =>
  json(Object.fromEntries([...scopes].map(([code, g]) => [code, lateSince(g)])));
// The open copies that are late, for My work and the dashboard.
export const openCopies = (g, { late = false, mine = false } = {}) =>
  g.s
    .all(
      `SELECT ${fields} FROM ${from} WHERE c.company_id=? AND c.project_id=? AND c.state='SENT' AND c.deleted_at IS NULL${late ? " AND c.sent_at<?" : ""}${mine ? " AND c.holder_id=?" : ""} ORDER BY c.sent_at,c.holder_name LIMIT 200`,
      g.s.c,
      g.projectId,
      ...(late ? [lateSince(g)] : []),
      ...(mine ? [g.actor.userId] : []),
    )
    .map((c) => ({ ...shape(g, c), updatedAt: c.updated_at }));
const on = (deps, actor) =>
  check(
    isEnabled(deps.db, movementFlag, deps.config.mode, actor?.companyId),
    404,
    "Page unavailable",
  );
function listCopies(deps, r) {
  const { actor, query: q = {} } = r,
    projects = chosenProjects(deps, actor, q.projectId, transmittalView, flag);
  on(deps, actor);
  const scopes = scopesOf(deps, actor, projects),
    s = store(deps, actor),
    late = lateBy(scopes),
    { page, size, skip } = pageOf({
      size: 25,
      ...(q.page !== undefined && { page: q.page }),
      ...(q.size !== undefined && { size: q.size }),
    }),
    where = ["c.company_id=?", "c.project_id IN (SELECT value FROM json_each(?))", "c.deleted_at IS NULL"],
    args = [s.c, json(projects.map((p) => p.code))];
  check(!q.view || copyViews.includes(q.view), 422, "Check the filter");
  check(q.q === undefined || (typeof q.q === "string" && q.q.length <= 100), 422, "Check the search");
  if (q.q?.trim()) {
    where.push(
      "(instr(lower(d.drawing_no),lower(?))>0 OR instr(lower(d.title),lower(?))>0 OR instr(lower(c.holder_name),lower(?))>0)",
    );
    args.push(...Array(3).fill(q.q.trim()));
  }
  const scope = where.join(" AND "),
    counts = s.one(
      `SELECT count(*) AS "ALL",${copyViews.map((k) => `count(*) FILTER (WHERE ${viewSql[k]}) AS ${k}`).join()} FROM engg_copies c JOIN engg_drawing_revisions r ON r.id=c.revision_id JOIN engg_drawings d ON d.id=r.drawing_id WHERE ${scope}`,
      late,
      actor.userId,
      ...args,
    );
  return {
    projects,
    counts,
    rows: s
      .all(
        // What is still open first, the oldest one on top.
        `SELECT ${fields} FROM ${from} WHERE ${scope}${q.view ? " AND " + viewSql[q.view] : ""}
         ORDER BY c.state<>'SENT',CASE WHEN c.state='SENT' THEN c.sent_at END,c.sent_at DESC,c.holder_name LIMIT ? OFFSET ?`,
        ...args,
        ...({ LATE: [late], MINE: [actor.userId] }[q.view] ?? []),
        size,
        skip,
      )
      .map((c) => shape(scopes.get(c.project_id), c)),
    page: { page, size, total: counts[q.view || "ALL"] },
  };
}
export function getCopy(deps, r) {
  const { row, ...g } = recordScopeOfCopy(deps, r.actor, r.params.id),
    c = g.s.one(`SELECT ${fields} FROM ${from} WHERE c.id=?`, row.id),
    f =
      c.photo_id && may(g, "core.file.view")
        ? files(deps).get(r.actor, c.photo_id)
        : null;
  on(deps, r.actor);
  return {
    ...shape(g, c),
    replacedAt: c.replaced_at,
    photo: f && { name: f.name, url: f.downloadUrl, picture: f.previewUrl ?? f.downloadUrl },
    history: recordHistory(g, [{ entity: copies, ids: [c.id], tell: copyTold }]),
  };
}
export const routes = [
  ["get", "/engg/copies", transmittalView, listCopies],
  ["get", "/engg/copies/:id", transmittalView, getCopy],
  [
    "post",
    "/engg/copies/:id/acknowledge",
    copyAcknowledge,
    (d, r) =>
      atomic(d.db, () => {
        acknowledgeCopy(d, r);
        return getCopy(d, r);
      }),
  ],
];
