// What the pages of the transmittals read: the list, one letter with its
// drawings, answers, copies and history, and what a new letter can carry.
import {
  copyAcknowledge,
  responses,
  transmittalCreate,
  transmittalFlag as flag,
  transmittalRespond,
  transmittalType,
  transmittalView,
  unreleasedView,
} from "../../../shared/engg.js";
import {
  letterViews,
  purposes,
  recordLink,
  transmittalPath,
} from "../../../shared/enggMovement.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { atomic, store, today } from "../updates/store.js";
import { registerCommentRecord } from "../ui/comments.js";
import { copies, copyWord, holdersOf, sendCopies } from "./copies.js";
import { commentPart, recordHistory } from "./history.js";
import { optionOf } from "./options.js";
import { instanceOf } from "./papers.js";
import { revisionWord } from "./register.js";
import { fileUrl } from "./registerList.js";
import {
  chosenProjects,
  enggScope,
  isReleased,
  may,
  partnerName,
  recordScope,
  revName,
  revisions,
} from "./service.js";
import { clientName } from "./submittals.js";
import {
  changeTransmittal,
  createTransmittal,
  itemsOf,
  recordResponse,
  seesLetter,
  sendTransmittal,
  transmittals,
  withdrawTransmittal,
} from "./transmittals.js";
const json = JSON.stringify;
// ---------- the list ----------
// Where a letter stands, in SQL: a letter for approval waits while one of its
// drawings has no answer and is not replaced. With answers the worst one counts.
const stateSql = `CASE WHEN t.state IN ('DRAFT','SUBMITTED','WITHDRAWN') THEN t.state
  WHEN t.state='SENT' AND t.purpose='APPROVAL' AND EXISTS(SELECT 1 FROM engg_transmittal_items i JOIN engg_drawing_revisions r ON r.id=i.revision_id WHERE i.transmittal_id=t.id AND i.response_code IS NULL AND r.superseded_at IS NULL AND i.deleted_at IS NULL) THEN 'WAITING'
  ELSE COALESCE((SELECT max(i.response_code) FROM engg_transmittal_items i WHERE i.transmittal_id=t.id AND i.deleted_at IS NULL),CASE t.direction WHEN 'IN' THEN 'RECEIVED' ELSE 'SENT' END) END`,
  // The site knows only letters about drawings that are released.
  seenSql = `(t.project_id IN (SELECT value FROM json_each(?)) OR NOT EXISTS(SELECT 1 FROM engg_transmittal_items i JOIN engg_drawing_revisions r ON r.id=i.revision_id WHERE i.transmittal_id=t.id AND i.deleted_at IS NULL AND r.released_at IS NULL AND NOT (r.source='EARLIER' AND r.state='APPROVED')))`,
  viewSql = {
    WAITING: "x.stands='WAITING'",
    OVERDUE: "x.stands='WAITING' AND x.due_on<?",
    OUT: "x.direction='OUT' AND x.stands NOT IN ('DRAFT','SUBMITTED','WITHDRAWN')",
    IN: "x.direction='IN'",
    DRAFT: "x.stands IN ('DRAFT','SUBMITTED')",
  };
const codes = (projects) => projects.map((p) => p.code),
  knowsAll = (actor, projects) =>
    json(codes(projects).filter((projectId) => can(actor, unreleasedView, { projectId })));
const words = (value, message) => {
  check(value === undefined || (typeof value === "string" && value.length <= 100), 422, message);
  return value?.trim() || null;
};
function base(deps, r) {
  const { actor, query: q = {} } = r,
    projects = chosenProjects(deps, actor, q.projectId, transmittalView, flag),
    s = store(deps, actor),
    search = words(q.q, "Check the search"),
    where = ["t.company_id=?", "t.project_id IN (SELECT value FROM json_each(?))", "t.deleted_at IS NULL", seenSql],
    args = [s.c, json(codes(projects)), knowsAll(actor, projects)];
  check(!q.purpose || Object.hasOwn(purposes, q.purpose), 422, "Choose the purpose");
  // Drafts are the work of the people who write or approve letters.
  const desk = codes(projects).filter(
    (projectId) =>
      can(actor, transmittalCreate, { projectId }) ||
      can(actor, transmittalRespond, { projectId }),
  );
  where.push("(t.state NOT IN ('DRAFT','SUBMITTED','WITHDRAWN') OR t.project_id IN (SELECT value FROM json_each(?)))");
  args.push(json(desk));
  if (q.purpose) (where.push("t.purpose=?"), args.push(q.purpose));
  if (search) {
    where.push(
      `(instr(lower(t.reference),lower(?))>0 OR instr(lower(t.subject),lower(?))>0 OR instr(lower(t.party_name),lower(?))>0 OR EXISTS(SELECT 1 FROM engg_transmittal_items i JOIN engg_drawing_revisions r ON r.id=i.revision_id JOIN engg_drawings d ON d.id=r.drawing_id WHERE i.transmittal_id=t.id AND i.deleted_at IS NULL AND instr(lower(d.drawing_no),lower(?))>0))`,
    );
    args.push(search, search, search, search);
  }
  return {
    projects,
    s,
    desk,
    day: today(deps),
    from: `(SELECT t.*,${stateSql} AS stands FROM engg_transmittals t WHERE ${where.join(" AND ")}) x`,
    args,
  };
}
const itemRows = (s, ids) =>
  Map.groupBy(
    s.all(
      `SELECT i.*,r.revision,r.state,r.status_code,r.file_id,r.superseded_at,r.superseded_by_id,r.released_at,r.source,d.id AS drawing_id,d.drawing_no,d.title,d.project_id AS project
       FROM engg_transmittal_items i JOIN engg_drawing_revisions r ON r.id=i.revision_id JOIN engg_drawings d ON d.id=r.drawing_id
       WHERE i.company_id=? AND i.transmittal_id IN (SELECT value FROM json_each(?)) AND i.deleted_at IS NULL ORDER BY i.position`,
      s.c,
      json(ids),
    ),
    (x) => x.transmittal_id,
  );
// One letter as a row. The note is that of the answer that decides its word.
function shape(t, list, day) {
  const deciding = list.find((x) => x.response_code === t.stands);
  return {
    id: t.id,
    projectId: t.project_id,
    reference: t.reference,
    direction: t.direction,
    purpose: t.purpose,
    partyKind: t.party_kind,
    party: t.party_name,
    contact: t.contact,
    subject: t.subject,
    priority: t.priority,
    sentOn: t.sent_on,
    dueOn: t.due_on,
    state: t.state,
    stands: t.stands,
    overdue: t.stands === "WAITING" && !!t.due_on && t.due_on < day,
    onRelease: !!t.on_release,
    sentBack: t.sent_back,
    note: deciding?.response_note ?? null,
    drawings: list.map((x) => ({ number: x.drawing_no, revision: x.revision })),
  };
}
function listTransmittals(deps, r) {
  const { projects, s, desk, day, from, args } = base(deps, r),
    { view } = r.query ?? {},
    { page, size, skip } = pageOf({ size: 25, ...pick(r.query, "page", "size") });
  check(!view || letterViews.includes(view), 422, "Check the filter");
  const counts = s.one(
      `SELECT count(*) AS "ALL",${letterViews.map((k) => `count(*) FILTER (WHERE ${viewSql[k]}) AS "${k}"`).join()} FROM ${from}`,
      // The day stands before the scope of the rows in this statement.
      day,
      ...args,
    ),
    more = view ? " WHERE " + viewSql[view] : "",
    rows = s.all(
      // What waits longest first, then the newest letter.
      `SELECT * FROM ${from}${more} ORDER BY x.stands='WAITING' DESC,CASE WHEN x.stands='WAITING' THEN ifnull(x.due_on,'9999') END,x.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      ...(view === "OVERDUE" ? [day] : []),
      size,
      skip,
    ),
    items = itemRows(s, rows.map((t) => t.id));
  return {
    projects,
    canCreate: codes(projects).filter((projectId) =>
      can(r.actor, transmittalCreate, { projectId }),
    ),
    drafts: desk.length > 0,
    counts,
    rows: rows.map((t) => shape(t, items.get(t.id) ?? [], day)),
    page: { page, size, total: counts[view || "ALL"] },
  };
}
const pick = (q = {}, ...keys) =>
  Object.fromEntries(keys.filter((k) => q[k] !== undefined).map((k) => [k, q[k]]));
// ---------- one letter ----------
export function letterScope(deps, actor, id) {
  const g = recordScope(deps, actor, transmittals, id, transmittalView, flag),
    { row } = g;
  check(seesLetter(g, row), 404, "Record not found");
  check(
    !["DRAFT", "SUBMITTED", "WITHDRAWN"].includes(row.state) ||
      may(g, transmittalCreate) ||
      may(g, transmittalRespond),
    404,
    "Record not found",
  );
  return g;
}
// The files of the answers, for the people who may open files.
function filesOf(g, ids) {
  if (!ids.length || !may(g, "core.file.view")) return new Map();
  const media = files(g.deps);
  return new Map(
    ids.map((id) => {
      const f = media.get(g.actor, id);
      return [id, { id, name: f.name, url: f.downloadUrl }];
    }),
  );
}
export function copyLine(g, c) {
  return {
    id: c.id,
    name: c.holder_name,
    role: c.holder_id ? (g.s.person(c.holder_id)?.designation ?? null) : null,
    place: c.place,
    sentAt: c.sent_at,
    at: c.acknowledged_at,
    device: c.device,
    word: copyWord(g, c),
  };
}
const told = {
  DRAFT_SUBMITTED: "Sent to the Design Coordinator",
  DRAFT_SENT: "Sent out",
  SUBMITTED_SENT: "Approved and sent out",
  SUBMITTED_DRAFT: "Sent back",
  DRAFT_WITHDRAWN: "Withdrawn",
};
function historyOf(g, t, items, sent) {
  const names = new Map(items.map((x) => [x.id, x.drawing_no + " " + revName(x.revision)]));
  return recordHistory(g, [
    {
      entity: transmittals,
      ids: [t.id],
      tell(after, before) {
        if (!before)
          return { what: after.direction === "IN" ? "Received and recorded" : "Draft written" };
        if (before.state !== after.state) {
          const what = told[before.state + "_" + after.state];
          return (
            what && {
              what,
              note: after.state === "DRAFT" ? after.sent_back : after.withdrawn_reason,
            }
          );
        }
        if (after.state !== "DRAFT") return null;
        return {
          what:
            after.on_release && !before.on_release
              ? "Waits for the release of the drawing"
              : "Draft changed",
        };
      },
    },
    {
      entity: "engg_transmittal_responses",
      ids: g.s
        .all(
          "SELECT id FROM engg_transmittal_responses WHERE company_id=? AND item_id IN (SELECT value FROM json_each(?))",
          g.s.c,
          json(items.map((x) => x.id)),
        )
        .map((x) => x.id),
      tell: (after, before) =>
        before
          ? null
          : {
              what: "Answer {code} on {drawing}",
              values: { code: after.code, drawing: names.get(after.item_id) },
              note: [after.responded_by, after.note].filter(Boolean).join(": ") || null,
            },
    },
    {
      entity: copies,
      ids: sent.map((c) => c.id),
      tell: copyTold,
    },
    commentPart(g, transmittals, t.id),
  ]);
}
export function copyTold(after, before) {
  if (!before) return { what: "Copy sent to {name}", values: { name: after.holder_name } };
  if (before.state === "SENT" && after.state === "ACKNOWLEDGED")
    return { what: "Copy acknowledged: {name}", values: { name: after.holder_name } };
  return before.state !== after.state
    ? { what: "Copy replaced: {name}", values: { name: after.holder_name } }
    : null;
}
export function getTransmittal(deps, r) {
  const { row: t, ...g } = letterScope(deps, r.actor, r.params.id),
    { s, day } = g,
    stands = s.one(`SELECT ${stateSql} AS stands FROM engg_transmittals t WHERE t.id=?`, t.id).stands,
    items = itemRows(s, [t.id]).get(t.id) ?? [],
    answers = s.all(
      "SELECT * FROM engg_transmittal_responses WHERE company_id=? AND item_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY created_at",
      s.c,
      json(items.map((x) => x.id)),
    ),
    sent = s.all(
      "SELECT * FROM engg_copies WHERE company_id=? AND transmittal_id=? AND deleted_at IS NULL ORDER BY sent_at,holder_name",
      s.c,
      t.id,
    ),
    media = filesOf(g, answers.map((x) => x.file_id).filter(Boolean)),
    maker = may(g, transmittalCreate),
    draft = t.direction === "OUT" && t.state === "DRAFT",
    waiting =
      t.purpose === "APPROVAL" && ["SENT", "RECEIVED"].includes(t.state)
        ? items.filter(
            (x) =>
              !x.response_code &&
              !x.superseded_at &&
              // A letter that came in carries an answer only for a drawing that
              // still needs one.
              (t.direction === "OUT" || x.state === "DRAFT"),
          )
        : [],
    out = t.purpose !== "CONSTRUCTION" || items.every((x) => isReleased(x) && !x.superseded_at);
  return {
    ...shape({ ...t, stands }, items, day),
    partnerId: t.partner_id,
    partner: partnerName(s, t.partner_id),
    withdrawnReason: t.withdrawn_reason,
    items: items.map((x) => ({
      id: x.id,
      revisionId: x.revision_id,
      drawingId: x.drawing_id,
      number: x.drawing_no,
      revision: x.revision,
      title: x.title,
      word: revisionWord(g, { ...x, id: x.revision_id }),
      fileUrl: fileUrl({ id: x.revision_id, file_id: x.file_id }),
      code: x.response_code,
      answers: answers
        .filter((a) => a.item_id === x.id)
        .map((a) => ({
          id: a.id,
          code: a.code,
          word: responses[a.code],
          on: a.responded_on,
          by: a.responded_by,
          note: a.note,
          file: media.get(a.file_id) ?? null,
        })),
    })),
    named: JSON.parse(t.copies_json),
    copies: sent.map((c) => {
      const x = items.find((i) => i.revision_id === c.revision_id);
      return { ...copyLine(g, c), drawing: x && x.drawing_no + " " + revName(x.revision) };
    }),
    approval: !!instanceOf(g, transmittalType, t.id),
    history: historyOf(g, t, items, sent),
    can: {
      change: maker && draft,
      send: maker && draft && !(t.on_release && !out),
      // The drawings are not released yet: the letter can wait for them.
      waits: maker && draft && !out,
      respond: may(g, transmittalRespond) && waiting.length > 0,
      copies: maker && t.direction === "OUT" && t.state === "SENT" && t.purpose !== "APPROVAL" && out,
    },
    today: day,
  };
}
// ---------- what a letter can carry ----------
function choices(deps, r) {
  const g = enggScope(deps, r.actor, r.query?.projectId, transmittalCreate, flag),
    { s, projectId } = g;
  return {
    projectId,
    today: g.day,
    client: clientName(g),
    site: s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", s.c, projectId).name,
    days: optionOf(s, projectId, "engg.tq_sla_days"),
    drawings: s
      .all(
        `SELECT r.*,d.drawing_no,d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id
         WHERE r.company_id=? AND r.project_id=? AND r.state<>'WITHDRAWN' AND r.superseded_at IS NULL AND r.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.drawing_no,r.sequence DESC`,
        s.c,
        projectId,
      )
      .map((x) => ({
        id: x.id,
        number: x.drawing_no,
        revision: x.revision,
        title: x.title,
        released: isReleased(x),
        word: revisionWord(g, x),
      })),
    partners: s.all(
      "SELECT id,name,json_extract(details,'$.kind') AS kind FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND json_extract(details,'$.kind') IN ('Consultant','Subcontractor') AND deleted_at IS NULL ORDER BY name",
      s.c,
    ),
    people: siteHolders(g),
  };
}
// The people of the project who can acknowledge a copy.
const siteHolders = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name",
      g.projectId,
      g.s.c,
    )
    .map(({ id }) => g.s.person(id))
    .filter((p) => p && can(p, copyAcknowledge, { projectId: g.projectId }))
    .map((p) => ({ id: p.userId, name: p.name, designation: p.designation }));
// ---------- the writes ----------
const answered = (write) => (deps, r, key) =>
  atomic(deps.db, () => {
    const id = write(deps, r, key);
    return getTransmittal(deps, { actor: r.actor, params: { id: r.params.id ?? id } });
  });
const asked = (b) => b?.send === true || b?.onRelease === true;
// A new letter, and in the same step its sending when the person asked for it.
function add(deps, r, key) {
  const id = createTransmittal(deps, r.actor, r.body ?? {}, key);
  if (r.body?.direction === "OUT" && asked(r.body))
    sendTransmittal(deps, { actor: r.actor, params: { id }, body: { onRelease: r.body.onRelease } }, key + "-send");
  return id;
}
function change(deps, r, key) {
  const id = changeTransmittal(deps, r);
  if (asked(r.body))
    sendTransmittal(deps, { actor: r.actor, params: { id }, body: { onRelease: r.body.onRelease } }, key + "-send");
  return id;
}
// More people of the site get a copy of a letter that went out.
function addCopies(deps, r) {
  const { row: t, ...g } = recordScope(deps, r.actor, transmittals, r.params.id, transmittalCreate, flag),
    to = holdersOf(g, r.body?.copies);
  check(
    t.direction === "OUT" && t.state === "SENT" && t.purpose !== "APPROVAL",
    409,
    "Send the letter before you add copies",
  );
  check(to.length > 0, 422, "Choose who gets the copy");
  const made = itemsOf(g, t.id).flatMap((x) =>
    sendCopies(g, g.s.find(revisions, x.revision_id), to, t.id),
  );
  check(made.length > 0, 409, "These people have a copy already");
  return t.id;
}
registerCommentRecord(transmittals, (deps, actor, id) => {
  const { row } = letterScope(deps, actor, id);
  return {
    projectId: row.project_id,
    module: "engg",
    permission: transmittalView,
    title: row.reference,
    link: recordLink(transmittalPath, row.id, row.project_id),
    closed: row.state === "WITHDRAWN",
  };
});
const root = "/engg/transmittals";
export const routes = [
  ["get", root, transmittalView, listTransmittals],
  ["get", root + "/choices", transmittalCreate, choices],
  ["get", root + "/:id", transmittalView, getTransmittal],
  ["post", root, transmittalCreate, answered(add), 201],
  ["put", root + "/:id", transmittalCreate, answered(change)],
  ["post", root + "/:id/send", transmittalCreate, answered((d, r, key) => (sendTransmittal(d, r, key), r.params.id))],
  ["post", root + "/:id/withdraw", transmittalCreate, answered(withdrawTransmittal)],
  ["post", root + "/:id/responses", transmittalRespond, answered((d, r) => (recordResponse(d, r), r.params.id))],
  ["post", root + "/:id/copies", transmittalCreate, answered(addCopies)],
];
