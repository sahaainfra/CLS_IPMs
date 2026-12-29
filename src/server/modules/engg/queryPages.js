// What the pages of the technical queries read, and what the look-ahead asks:
// which queries hold work.
import {
  priorities,
  queryAnswer,
  queryClose,
  queryCloseType,
  queryCreate,
  queryFlag as flag,
  queryIssueType,
  queryView,
} from "../../../shared/engg.js";
import {
  queryPath,
  queryViews,
  queryWords,
  recordLink,
  waitsForAnswer,
} from "../../../shared/enggMovement.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { registerCommentRecord } from "../ui/comments.js";
import { atomic, store, today } from "../updates/store.js";
import { shownRefs } from "./drawingRefs.js";
import { commentPart, recordHistory } from "./history.js";
import { optionOf } from "./options.js";
import { instanceOf } from "./papers.js";
import {
  answerKind,
  closeQuery,
  photoKind,
  queries,
  raiseQuery,
  recordAnswer,
  sendAgain,
  withdrawQuery,
} from "./queries.js";
import { revisionWord } from "./register.js";
import {
  chosenProjects,
  drawings,
  enggScope,
  may,
  maySee,
  recordScope,
  revisions,
} from "./service.js";
const json = JSON.stringify,
  states = (list) => "q.state IN (" + list.map((x) => `'${x}'`).join() + ")",
  viewSql = {
    ...Object.fromEntries(Object.entries(queryViews).map(([k, list]) => [k, states(list)])),
    OVERDUE: states(waitsForAnswer) + " AND q.due_on<?",
  },
  viewKeys = ["TO_SEND", "WITH_DESIGNER", "ANSWERED", "CLOSED", "OVERDUE"];
const fields = `q.*,p.name AS designer,u.name AS maker,(SELECT a.title FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.company_id=q.company_id AND a.project_id=q.project_id AND a.code=q.activity_code AND a.deleted_at IS NULL AND d.kind='SCHEDULE' ORDER BY d.state='APPROVED' DESC LIMIT 1) AS activity`,
  from = "engg_rfis q LEFT JOIN mdm_catalog p ON p.id=q.designer_id LEFT JOIN iam_users u ON u.id=q.created_by";
function shape(q, day) {
  const overdue = waitsForAnswer.includes(q.state) && q.due_on < day;
  return {
    id: q.id,
    projectId: q.project_id,
    reference: q.reference,
    question: q.question,
    wbsCode: q.wbs_code,
    location: q.location,
    activityCode: q.activity_code,
    activity: q.activity,
    priority: q.priority,
    holds: !!q.holds_activity,
    designer: q.designer,
    raisedOn: q.raised_on,
    raisedBy: q.maker,
    dueOn: q.due_on,
    state: q.state,
    overdue,
    word: overdue ? "Overdue" : queryWords[q.state],
    drawings: JSON.parse(q.drawing_refs_json).map((x) => ({
      number: x.drawingNo,
      revision: x.revision,
    })),
  };
}
function listQueries(deps, r) {
  const { actor, query: q = {} } = r,
    projects = chosenProjects(deps, actor, q.projectId, queryView, flag),
    s = store(deps, actor),
    day = today(deps),
    codes = projects.map((p) => p.code),
    { page, size, skip } = pageOf({
      size: 25,
      ...(q.page !== undefined && { page: q.page }),
      ...(q.size !== undefined && { size: q.size }),
    }),
    where = ["q.company_id=?", "q.project_id IN (SELECT value FROM json_each(?))", "q.deleted_at IS NULL"],
    args = [s.c, json(codes)];
  check(!q.view || viewKeys.includes(q.view), 422, "Check the filter");
  check(!q.priority || Object.hasOwn(priorities, q.priority), 422, "Choose the priority");
  check(q.q === undefined || (typeof q.q === "string" && q.q.length <= 100), 422, "Check the search");
  if (q.priority) (where.push("q.priority=?"), args.push(q.priority));
  if (q.q?.trim()) {
    where.push(
      "(instr(lower(q.reference),lower(?))>0 OR instr(lower(q.question),lower(?))>0 OR instr(lower(ifnull(q.location,'')),lower(?))>0 OR instr(lower(q.drawing_refs_json),lower(?))>0)",
    );
    args.push(...Array(4).fill(q.q.trim()));
  }
  const scope = where.join(" AND "),
    counts = s.one(
      `SELECT count(*) AS "ALL",${viewKeys.map((k) => `count(*) FILTER (WHERE ${viewSql[k]}) AS ${k}`).join()} FROM engg_rfis q WHERE ${scope}`,
      day,
      ...args,
    );
  return {
    projects,
    canRaise: codes.filter((projectId) => can(actor, queryCreate, { projectId })),
    counts,
    rows: s
      .all(
        // What still waits first, by its day. Then the newest number.
        `SELECT ${fields} FROM ${from} WHERE ${scope}${q.view ? " AND " + viewSql[q.view] : ""}
         ORDER BY q.state IN ('CLOSED','WITHDRAWN'),CASE WHEN q.state NOT IN ('CLOSED','WITHDRAWN') THEN q.due_on END,q.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        ...(q.view === "OVERDUE" ? [day] : []),
        size,
        skip,
      )
      .map((x) => shape(x, day)),
    page: { page, size, total: counts[q.view || "ALL"] },
  };
}
// ---------- one query ----------
const told = {
  SUBMITTED_WITH_DESIGNER: "Sent to the designer",
  SUBMITTED_DRAFT: "Sent back",
  DRAFT_SUBMITTED: "Sent again to the Design Coordinator",
  DRAFT_WITHDRAWN: "Withdrawn",
  WITH_DESIGNER_ANSWERED: "Answer recorded",
  ANSWERED_CLOSING: "Sent for closing",
  CLOSING_ANSWERED: "Closing sent back",
  CLOSING_CLOSED: "Closed",
};
const historyOf = (g, q) =>
  recordHistory(g, [
    {
      entity: queries,
      ids: [q.id],
      tell(after, before) {
        if (!before) return { what: "Question raised" };
        const what = before.state !== after.state && told[before.state + "_" + after.state];
        return (
          what && {
            what,
            note:
              { DRAFT: after.sent_back, WITHDRAWN: after.withdrawn_reason }[after.state] ??
              (after.state === "ANSWERED"
                ? before.state === "CLOSING"
                  ? after.sent_back
                  : after.answered_by
                : null),
          }
        );
      },
    },
    commentPart(g, queries, q.id),
  ]);
function filesOf(g, id) {
  if (!may(g, "core.file.view")) return [];
  return files(g.deps)
    .listFiles(g.actor, queries, id)
    .toReversed()
    .map((f) => ({
      id: f.id,
      kind: f.kind,
      name: f.name,
      url: f.downloadUrl,
      picture: f.mime?.startsWith("image/") ? (f.previewUrl ?? f.downloadUrl) : null,
    }));
}
// The revisions that can carry the answer: those of the drawings of the query
// first, the newest one first.
function changes(g, refs) {
  const mine = json(refs.map((x) => x.drawingId));
  return g.s.all(
    `SELECT r.id,r.revision,d.drawing_no AS number,d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id
     WHERE r.company_id=? AND r.project_id=? AND r.state<>'WITHDRAWN' AND r.superseded_at IS NULL AND r.deleted_at IS NULL AND d.deleted_at IS NULL
     ORDER BY d.id IN (SELECT value FROM json_each(?)) DESC,d.drawing_no,r.sequence DESC LIMIT 300`,
    g.s.c,
    g.projectId,
    mine,
  );
}
function getQuery(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, queries, r.params.id, queryView, flag),
    { s, day } = g,
    q = s.one(`SELECT ${fields} FROM ${from} WHERE q.id=?`, row.id),
    refs = JSON.parse(q.drawing_refs_json),
    change = q.change_revision_id && s.find(revisions, q.change_revision_id),
    media = filesOf(g, q.id),
    mine = q.created_by === g.actor.userId && may(g, queryCreate),
    closing = ["ANSWERED", "CLOSING", "CLOSED"].includes(q.state),
    paper =
      (closing && instanceOf(g, queryCloseType, q.id) && queryCloseType) ||
      (instanceOf(g, queryIssueType, q.id) && queryIssueType) ||
      null;
  return {
    ...shape(q, day),
    stateWord: queryWords[q.state],
    designerId: q.designer_id,
    proposal: q.proposal,
    sentBack: q.sent_back,
    withdrawnReason: q.withdrawn_reason,
    refs: can(g.actor, "engg.drawing_ref.pick", { projectId: g.projectId })
      ? shownRefs({ deps, actor: g.actor, projectId: g.projectId, refs })
      : refs.map((x) => ({ ...x, fileUrl: null })),
    photos: media.filter((f) => f.kind === photoKind),
    answer: q.answer && {
      text: q.answer,
      on: q.answered_on,
      by: q.answered_by,
      files: media.filter((f) => f.kind === answerKind),
    },
    // What the answer changed. A revision that is not released yet is not named
    // to the people of the site.
    change: change
      ? maySee(g, change)
        ? {
            revisionId: change.id,
            number: s.find(drawings, change.drawing_id).drawing_no,
            revision: change.revision,
            word: revisionWord(g, change),
          }
        : { waits: true }
      : null,
    noDrawingChange: !!q.no_drawing_change,
    closedAt: q.closed_at,
    approval: paper,
    history: historyOf(g, q),
    can: {
      send: mine && q.state === "DRAFT",
      answer: may(g, queryAnswer) && q.state === "WITH_DESIGNER",
      close: may(g, queryClose) && q.state === "ANSWERED",
    },
    changes: may(g, queryClose) && q.state === "ANSWERED" ? changes(g, refs) : [],
    today: day,
  };
}
// ---------- what the raise form needs ----------
function choices(deps, r) {
  const { actor, query = {} } = r,
    g = enggScope(deps, actor, query.projectId, queryCreate, flag),
    { s, projectId, day } = g;
  return {
    projectId,
    projects: chosenProjects(deps, actor, null, queryCreate, flag),
    today: day,
    days: optionOf(s, projectId, "engg.tq_sla_days"),
    wbs: s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    ),
    // The work of the programme in force that is not finished.
    activities: s.all(
      `SELECT a.code,a.title,a.wbs_code AS wbsCode,a.starts FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
       WHERE a.company_id=? AND a.project_id=? AND d.kind='SCHEDULE' AND d.state='APPROVED' AND a.deleted_at IS NULL AND ifnull(a.milestone,'')='' AND ifnull(a.progress_bp,0)<10000 AND a.finish>=? ORDER BY a.starts,a.code LIMIT 500`,
      s.c,
      projectId,
      day,
    ),
    locations: s
      .all(
        "SELECT DISTINCT location FROM engg_elements WHERE company_id=? AND project_id=? AND location IS NOT NULL AND deleted_at IS NULL UNION SELECT DISTINCT location FROM engg_drawings WHERE company_id=? AND project_id=? AND location IS NOT NULL AND deleted_at IS NULL ORDER BY 1 LIMIT 200",
        s.c,
        projectId,
        s.c,
        projectId,
      )
      .map((x) => x.location),
    designers: s.all(
      "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND json_extract(details,'$.kind')='Consultant' AND deleted_at IS NULL ORDER BY name",
      s.c,
    ),
  };
}
// ---------- the look-ahead ----------
// The queries that hold work, until they are closed. Planning asks this for its
// look-ahead and its constraint log (plan/home.js and plan/field.js). A person
// without the right to read queries learns only that one holds the work.
export function holdingQueries(g) {
  if (!isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c)) return [];
  const full = can(g.actor, queryView, { projectId: g.projectId }),
    day = today(g.deps);
  return g.s
    .all(
      `SELECT ${fields} FROM ${from} WHERE q.company_id=? AND q.project_id=? AND q.holds_activity=1 AND q.state NOT IN ('CLOSED','WITHDRAWN') AND q.deleted_at IS NULL ORDER BY q.due_on,q.reference`,
      g.s.c,
      g.projectId,
    )
    .map((q) => {
      const x = shape(q, day);
      return {
        id: x.id,
        reference: x.reference,
        question: full ? x.question : null,
        wbsCode: x.wbsCode,
        location: x.location,
        activityCode: x.activityCode,
        activity: x.activity,
        dueOn: x.dueOn,
        word: x.word,
        with: q.state === "WITH_DESIGNER" ? x.designer : null,
        link: full ? recordLink(queryPath, x.id, x.projectId) : null,
      };
    });
}
const listConstraints = (deps, r) =>
  chosenProjects(deps, r.actor, r.query?.projectId, queryView, flag).flatMap(({ code }) =>
    holdingQueries({ deps, actor: r.actor, s: store(deps, r.actor), projectId: code }).map(
      (x) => ({ ...x, projectId: code }),
    ),
  );
registerCommentRecord(queries, (deps, actor, id) => {
  const { row } = recordScope(deps, actor, queries, id, queryView, flag);
  return {
    projectId: row.project_id,
    module: "engg",
    permission: queryView,
    title: row.reference,
    link: recordLink(queryPath, row.id, row.project_id),
    closed: ["CLOSED", "WITHDRAWN"].includes(row.state),
  };
});
// A write answers the record as it stands now.
const answered = (write) => (deps, r, key) =>
  atomic(deps.db, () => {
    const id = write(deps, r, key);
    return getQuery(deps, { actor: r.actor, params: { id: r.params.id ?? id } });
  });
const root = "/engg/rfis";
export const routes = [
  ["get", root, queryView, listQueries],
  ["get", root + "/constraints", queryView, listConstraints],
  ["get", root + "/choices", queryCreate, choices],
  ["get", root + "/:id", queryView, getQuery],
  ["post", root, queryCreate, answered(raiseQuery), 201],
  ["post", root + "/:id/send", queryCreate, answered(sendAgain)],
  ["post", root + "/:id/withdraw", queryCreate, answered(withdrawQuery)],
  ["post", root + "/:id/answer", queryAnswer, answered(recordAnswer)],
  ["post", root + "/:id/close", queryClose, answered(closeQuery)],
];
