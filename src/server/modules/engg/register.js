// The drawing register: a drawing, its revisions as they come, their files and
// what each drawing is linked to. How a revision is approved, released and
// replaced is in issue.js.
import { can } from "../../platform/authz/index.js";
import {
  disciplines,
  drawingCreate,
  drawingView,
  registerFlag as flag,
  statusCodes,
} from "../../../shared/engg.js";
import { supersededWords, withdrawnWords } from "../../../shared/enggRegister.js";
import { fullDate } from "../../../shared/longDate.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
import {
  dayOf,
  drawings,
  enggScope,
  inUse,
  listOf,
  maySee,
  partnerOf,
  recordScope,
  revisions,
  revisionScope,
  revisionsOf,
  revName,
  textOf,
  toProofSql,
} from "./service.js";
export const links = "engg_drawing_links",
  fileKind = "DRAWING";
// ---------- links ----------
const wbs = (g, code) =>
  g.s.one(
    "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  );
// An activity keeps its code in every edition of the programme.
const activity = (g, code) =>
  g.s.one(
    "SELECT code,title AS name FROM plan_activities WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL LIMIT 1",
    g.s.c,
    g.projectId,
    code,
  );
const constraint = (g, id) =>
  g.s.one(
    "SELECT id AS code,title AS name FROM plan_constraints WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    id,
  );
const boqLine = (g, id) =>
  g.s.one(
    "SELECT id AS code,coalesce(item_title,wbs_code) AS name FROM proj_boq_lines WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    id,
  );
const finds = { WBS: wbs, ACTIVITY: activity, CONSTRAINT: constraint, BOQ: boqLine };
// What the drawing belongs to. A link to a constraint of the look-ahead, or one
// marked needed, says that the work waits for this drawing.
export function addLink(g, drawing, b) {
  const { kind } = b ?? {},
    place = kind === "LOCATION";
  check(place || Object.hasOwn(finds, kind), 422, "Choose what to link");
  check(valid(b.code), 422, "Choose what to link");
  const target = place
    ? { code: b.code.trim(), name: textOf(b.name ?? b.code, "Check the place") }
    : finds[kind](g, b.code);
  check(target, 422, kind === "WBS" ? "Check the WBS code" : "Record not found");
  const old = g.s.one(
      "SELECT * FROM engg_drawing_links WHERE drawing_id=? AND kind=? AND code=? AND deleted_at IS NULL",
      drawing.id,
      kind,
      target.code,
    ),
    fields = {
      project_id: g.projectId,
      drawing_id: drawing.id,
      kind,
      ...target,
      needed: Number(kind === "CONSTRAINT" || b.needed === true),
      needed_revision: textOf(b.neededRevision, "Check the revision", {
        most: 10,
      }),
    };
  return old
    ? g.s.save(links, { needed: fields.needed, needed_revision: fields.needed_revision }, old)
    : g.s.save(links, fields);
}
export const linksOf = (g, drawingId) =>
  g.s.all(
    "SELECT * FROM engg_drawing_links WHERE company_id=? AND drawing_id=? AND deleted_at IS NULL ORDER BY kind,code",
    g.s.c,
    drawingId,
  );
// ---------- drawings ----------
export function createDrawing(deps, actor, b) {
  const g = enggScope(deps, actor, b?.projectId, drawingCreate, flag),
    number = textOf(b.number, "Check the drawing number", {
      needed: true,
      most: 60,
    }),
    title = textOf(b.title, "Check the title", { needed: true });
  check(/^[A-Z0-9][A-Z0-9./_-]*$/i.test(number), 422, "Check the drawing number");
  check(Object.hasOwn(disciplines, b.discipline), 422, "Choose a discipline");
  const originator = partnerOf(g, b.originatorId, "Choose the designer");
  return atomic(deps.db, () => {
    check(
      !g.s.one(
        "SELECT 1 FROM engg_drawings WHERE company_id=? AND drawing_no=? COLLATE NOCASE",
        g.s.c,
        number,
      ),
      409,
      "This drawing number is already in the register",
    );
    const id = g.s.save(drawings, {
      project_id: g.projectId,
      drawing_no: number,
      title,
      discipline: b.discipline,
      package: textOf(b.package, "Check the package"),
      location: textOf(b.location, "Check the place"),
      scale: textOf(b.scale, "Check the scale", { most: 40 }),
      sheet_size: textOf(b.size, "Check the sheet size", { most: 20 }),
      originator_id: originator?.id ?? null,
    });
    for (const link of listOf(b.links, "Choose what to link")) addLink(g, { id }, link);
    return id;
  });
}
// ---------- revisions ----------
const label = (value) => {
  const text = textOf(value, "Check the revision", { needed: true, most: 10 });
  check(/^[A-Z0-9]+$/i.test(text), 422, "Check the revision");
  return text.toUpperCase();
};
function insertRevision(g, drawing, b, more) {
  const revision = label(b.revision),
    all = revisionsOf(g, drawing.id);
  check(Object.hasOwn(statusCodes, b.statusCode), 422, "Choose the status");
  check(
    !all.some((r) => r.revision === revision),
    409,
    "This revision is already in the register",
  );
  return g.s.save(revisions, {
    project_id: g.projectId,
    drawing_id: drawing.id,
    revision,
    sequence: all.length ? all[0].sequence + 1 : 0,
    status_code: b.statusCode,
    received_on: dayOf(b.receivedOn, "Check the date", { latest: g.day }),
    note: textOf(b.note, "The note is too long", { most: 500 }),
    ...more,
  });
}
// A new revision, as it came from the designer. It is a draft with us until it
// is approved for construction.
export function addRevision(deps, actor, b) {
  const { row: drawing, ...g } = recordScope(
    deps,
    actor,
    drawings,
    b?.drawingId,
    drawingCreate,
    flag,
  );
  return atomic(deps.db, () => insertRevision(g, drawing, b, {}));
}
// The file of a revision. The file of an issued revision never changes.
export function setFile(deps, actor, id, fileId, key) {
  const g = revisionScope(deps, actor, id, drawingCreate, flag),
    { revision, drawing } = g;
  check(
    revision.state === "DRAFT" ||
      (revision.source === "EARLIER" && !revision.file_id),
    409,
    "An issued revision does not change. Add a new revision",
  );
  check(valid(fileId), 422, "Choose the file of the drawing");
  return atomic(deps.db, () => {
    files(deps).attach(
      actor,
      {
        entityType: revisions,
        entityId: revision.id,
        fileId,
        kind: fileKind,
        caption: drawing.drawing_no + " " + revName(revision.revision),
      },
      key,
    );
    return g.s.save(revisions, { file_id: fileId }, revision);
  });
}
// ---------- the words of a drawing ----------
// With whom an outgoing transmittal for approval still waits for an answer.
export const waitsAtClient = (g, revisionId) =>
  g.s.one(
    `SELECT t.reference,t.party_name,t.party_kind,t.sent_on,t.due_on FROM engg_transmittal_items i JOIN engg_transmittals t ON t.id=i.transmittal_id
     WHERE t.company_id=? AND i.revision_id=? AND t.direction='OUT' AND t.purpose='APPROVAL' AND t.state='SENT' AND i.response_code IS NULL AND t.deleted_at IS NULL AND i.deleted_at IS NULL AND NOT ${toProofSql}
     ORDER BY t.sent_on DESC LIMIT 1`,
    g.s.c,
    revisionId,
  ) ?? null;
// `letter` is the open transmittal when the caller has read it already.
export function revisionWord(g, r, letter = undefined) {
  if (r.state === "WITHDRAWN") return "Withdrawn";
  if (r.superseded_at) return "Superseded";
  if (inUse(r)) return "In use";
  if (r.state === "APPROVED")
    return r.status_code === "AB" ? "As-built" : "Approved, waiting for release";
  if (r.state === "SUBMITTED") return "Waiting for approval";
  return (letter === undefined ? waitsAtClient(g, r.id) : letter)
    ? "With client"
    : "Not usable";
}
// The word of the whole drawing: the revision in force, else the newest one.
export function drawingWord(g, all) {
  const current = all.find(inUse) ?? all[0];
  return current ? revisionWord(g, current) : "Not usable";
}
// The words on every page of a file that is not for work any more, or null.
export function bandOf(g, r) {
  if (r.state === "WITHDRAWN")
    return withdrawnWords + " · " + fullDate(r.withdrawn_at);
  if (!r.superseded_at) return null;
  const next = g.s.find(revisions, r.superseded_by_id);
  return `${supersededWords} · replaced by ${next ? revName(next.revision) : "a newer revision"} on ${fullDate(r.superseded_at)}`;
}
// The files of a revision follow the revision: who may not see it, may not open
// its file either.
export const revisionFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    r = s.find(revisions, id);
  check(r, 404, "Record not found");
  const g = { deps, actor, s, projectId: r.project_id },
    band = bandOf(g, r);
  return {
    projectId: r.project_id,
    ...(band && { band }),
    canView: can(actor, drawingView, { projectId: r.project_id }) && maySee(g, r),
    canAttach:
      can(actor, drawingCreate, { projectId: r.project_id }) &&
      (r.state === "DRAFT" || (r.source === "EARLIER" && !r.file_id)),
    canRemove: false,
    attachmentKinds: [fileKind],
  };
};
// Its routes stand in registerRoutes.js, with those of issue.js.
