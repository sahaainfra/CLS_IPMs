// The drawings of a piece of work: what the picker offers, what a new record
// gets by itself, and how a reference stands today. Reads only.
import { banded } from "../../platform/files/band.js";
import { can } from "../../platform/authz/index.js";
import {
  drawingPick,
  drawingView,
  usesFlag as flag,
} from "../../../shared/engg.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { store } from "../updates/store.js";
import { noteOpening } from "./fileOpens.js";
import { bandOf, revisionWord } from "./register.js";
import {
  chosenProjects,
  enggScope,
  inUseSql,
  listOf,
  may,
  maySee,
  revisionScope,
  textOf,
} from "./service.js";
// The work of a record: a WBS code, an activity (its id or its code) and a
// place. An activity brings its own WBS code when none is named.
function workOf(s, projectId, { wbsCode, activityId, locationId }) {
  const activity = activityId
      ? s.one(
          "SELECT code,wbs_code FROM plan_activities WHERE company_id=? AND project_id=? AND (id=? OR code=?) AND deleted_at IS NULL LIMIT 1",
          s.c,
          projectId,
          activityId,
          activityId,
        )
      : null,
    wbs = wbsCode || activity?.wbs_code || null,
    place = textOf(locationId, "Check the place");
  check(!activityId || activity, 422, "Check the activity");
  check(
    !wbsCode ||
      s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
        wbsCode,
      ),
    422,
    "Check the WBS code",
  );
  return {
    wbs,
    activity: activity?.code ?? null,
    // "Lakeview · Tower B · Columns, level 12": the whole place and each part.
    places: place
      ? [place, ...place.split("·")].map((x) => x.trim().toLowerCase())
      : [],
  };
}
// A code covers the codes under it.
const under = (code) =>
  `(${code}=ask.wbs OR substr(ask.wbs,1,length(${code})+1)=${code}||'.')`;
const linked = (kind, test) =>
  `EXISTS(SELECT 1 FROM engg_drawing_links l WHERE l.drawing_id=d.id AND l.kind='${kind}' AND l.deleted_at IS NULL AND ${test})`;
const released = (test) =>
  `EXISTS(SELECT 1 FROM engg_releases x WHERE x.revision_id=r.id AND x.deleted_at IS NULL AND ${test})`;
// Every revision in use that is released for this work, best match first: the
// WBS code, then the activity, then the place. `narrow`: the drawing is made
// for named activities or places.
function lookup(s, projectId, work, { q = null, limit = -1, offset = 0 } = {}) {
  return s.all(
    `WITH ask AS (SELECT ? AS wbs,? AS activity,? AS places,? AS q)
     SELECT r.id AS revisionId,d.id AS drawingId,d.drawing_no AS drawingNo,r.revision,d.title,d.discipline,r.issued_at AS issuedAt,r.file_id AS fileId,
      ask.wbs IS NOT NULL AND ${linked("WBS", under("l.code"))} AS onWbs,
      ask.activity IS NOT NULL AND ${linked("ACTIVITY", "l.code=ask.activity")} AS onActivity,
      ${linked("LOCATION", "(lower(l.code) IN (SELECT value FROM json_each(ask.places)) OR lower(l.name) IN (SELECT value FROM json_each(ask.places)))")} AS onPlace,
      (ask.activity IS NOT NULL AND ${linked("ACTIVITY", "1")}) OR (ask.places<>'[]' AND ${linked("LOCATION", "1")}) AS narrow,
      count(*) OVER() AS total
     FROM ask JOIN engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id
     WHERE r.company_id=? AND r.project_id=? AND ${inUseSql} AND d.deleted_at IS NULL
      AND (ask.wbs IS NULL OR NOT ${released("1")} OR ${released("x.scope='PROJECT'")}
       OR ${released(`EXISTS(SELECT 1 FROM json_each(x.wbs_codes) c WHERE ${under("c.value")})`)})
      AND (ask.q IS NULL OR instr(lower(d.drawing_no||' '||d.title),ask.q)>0)
     ORDER BY onWbs DESC,onActivity DESC,onPlace DESC,d.drawing_no LIMIT ? OFFSET ?`,
    work.wbs,
    work.activity,
    JSON.stringify(work.places),
    q?.toLowerCase() || null,
    s.c,
    projectId,
    limit,
    offset,
  );
}
export const fileUrl = (revisionId) =>
  "/api/v1/engg/drawing-refs/" + revisionId + "/file";
const offered = (work) => (r) => ({
  drawingId: r.drawingId,
  revisionId: r.revisionId,
  drawingNo: r.drawingNo,
  revision: r.revision,
  title: r.title,
  discipline: r.discipline,
  issuedAt: r.issuedAt,
  fileUrl: r.fileId ? fileUrl(r.revisionId) : null,
  statusWord: "In use",
  // What the work and the drawing have in common, or null.
  from: r.onWbs
    ? { kind: "WBS", code: work.wbs }
    : r.onActivity
      ? { kind: "ACTIVITY", code: work.activity }
      : r.onPlace
        ? { kind: "LOCATION" }
        : null,
});
// The drawings that a record of this work gets without asking: those linked to
// its activity or place, and those of its WBS code that are not made for other
// activities or places. Where that leaves none, every drawing of the WBS code.
export function defaultDrawingRefs({
  deps,
  actor,
  projectId,
  wbsCode,
  activityId,
  locationId,
}) {
  const s = store(deps, actor),
    work = workOf(s, projectId, { wbsCode, activityId, locationId });
  if (!work.wbs && !work.activity && !work.places.length) return [];
  const all = lookup(s, projectId, work).filter(
      (r) => r.onWbs || r.onActivity || r.onPlace,
    ),
    own = all.filter((r) => r.onActivity || r.onPlace || !r.narrow);
  return (own.length ? own : all).map(offered(work));
}
// ---------- how references stand today ----------
// Answers a Map by revision. The words of an old record never change: this only
// says what became of the revisions it names.
export function refStates(s, projectId, refs) {
  const rows = s.all(
      `SELECT r.*,d.drawing_no,d.title,d.discipline,n.revision AS next,
        c.revision AS current,c.id AS current_id
       FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id LEFT JOIN engg_drawing_revisions n ON n.id=r.superseded_by_id
        LEFT JOIN engg_drawing_revisions c ON c.id=d.current_revision_id AND c.superseded_at IS NULL AND c.state='APPROVED'
       WHERE r.company_id=? AND r.id IN (SELECT value FROM json_each(?)) AND r.deleted_at IS NULL`,
      s.c,
      JSON.stringify(refs.map((x) => x.revisionId)),
    ),
    g = { s, projectId };
  return new Map(
    rows.map((r) => [
      r.id,
      {
        drawingId: r.drawing_id,
        revisionId: r.id,
        projectId: r.project_id,
        drawingNo: r.drawing_no,
        revision: r.revision,
        title: r.title,
        discipline: r.discipline,
        issuedAt: r.issued_at,
        statusWord: revisionWord(g, r),
        supersededAt: r.superseded_at,
        supersededBy: r.next,
        inForce: r.superseded_at ? (r.current ?? r.next) : null,
        inForceId: r.superseded_at ? r.current_id : null,
        withdrawnAt: r.withdrawn_at,
        fileUrl: r.file_id ? fileUrl(r.id) : null,
        row: r,
      },
    ]),
  );
}
// The references of a record with their state, for its page. Who may not see
// the drawing gets no link to its file.
export function shownRefs({ deps, actor, projectId, refs }) {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId },
    states = refs.length ? refStates(s, projectId, refs) : new Map();
  return refs.map((ref) => {
    const x = states.get(ref.revisionId);
    return {
      ...ref,
      statusWord: x?.statusWord ?? "Not usable",
      issuedAt: x?.issuedAt ?? null,
      supersededAt: x?.supersededAt ?? null,
      supersededBy: x?.supersededBy ?? null,
      inForce: x?.inForce ?? null,
      withdrawnAt: x?.withdrawnAt ?? null,
      fileUrl: x && maySee(g, x.row) ? x.fileUrl : null,
    };
  });
}
// ---------- the calls of the picker ----------
function pickScope(deps, r) {
  const g = enggScope(deps, r.actor, r.query?.projectId, drawingPick, flag),
    { wbs, activityId, locationId } = r.query;
  check(may(g, drawingView), 403, "Drawings access denied");
  return { g, work: { wbsCode: wbs, activityId, locationId } };
}
export function pickList(deps, r) {
  const { g, work: asked } = pickScope(deps, r),
    work = workOf(g.s, g.projectId, asked),
    { page, size, skip } = pageOf({ size: 20, ...r.query }),
    rows = lookup(g.s, g.projectId, work, {
      q: textOf(r.query.q, "Check the search", { most: 100 }),
      limit: size,
      offset: skip,
    });
  return {
    rows: rows.map(offered(work)),
    page: { page, size, total: rows[0]?.total ?? 0 },
  };
}
export function defaultList(deps, r) {
  const { g, work } = pickScope(deps, r);
  return defaultDrawingRefs({
    deps,
    actor: g.actor,
    projectId: g.projectId,
    ...work,
  });
}
// What became of the named revisions. A phone that comes back on line asks
// this before the person uses a drawing it kept. A revision that the person may
// not see is left out.
export function stateList(deps, r) {
  const { actor } = r;
  chosenProjects(deps, actor, "all", drawingPick, flag);
  const s = store(deps, actor),
    ids = listOf(
      String(r.query?.revisions ?? "")
        .split(",")
        .filter(valid),
      "Choose the drawings",
      50,
    );
  return [...refStates(s, null, ids.map((revisionId) => ({ revisionId }))).values()]
    .filter(({ row, projectId }) => {
      const g = { deps, actor, s, projectId };
      return (
        can(actor, drawingPick, { projectId }) &&
        may(g, drawingView) &&
        maySee(g, row)
      );
    })
    .map(({ row, ...x }) => x);
}
// The file of a revision as it stands, for as long as the person is signed in.
// The rights are checked at every opening.
export async function openFile(deps, r) {
  const { actor, s, revision, drawing } = revisionScope(
    deps,
    r.actor,
    r.params.id,
    drawingView,
    flag,
  );
  check(revision.file_id, 404, "This revision has no file");
  const service = files(deps),
    { downloadUrl } = service.get(actor, revision.file_id),
    file = service.download(
      actor,
      revision.file_id,
      Object.fromEntries(new URL(downloadUrl, "http://erp").searchParams),
    ),
    // An old sheet carries its red band here too (ERP-083). The revision says so:
    // the same file can hang on another record that knows no band.
    band = bandOf({ s }, revision),
    { bytes, mime } = band ? await banded(file, band) : file;
  noteOpening({ deps, actor, s }, revision);
  return {
    inline: true,
    bytes,
    type: mime,
    fileName: drawing.drawing_no + " Rev " + revision.revision,
  };
}
