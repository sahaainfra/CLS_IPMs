// The structural elements that a revision shows, such as footing F1 or pier P7.
// Each element keeps the revision it was read from. When a new revision goes to
// the site the elements of the old one are closed. They may be used again only
// after the Document Controller confirms them on the new revision.
import { drawingCreate, drawingView, registerFlag as flag } from "../../../shared/engg.js";
import { elementsMax } from "../../../shared/enggRegister.js";
import { check, valid } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import {
  enggScope,
  inUse,
  listOf,
  maySee,
  recordScope,
  revisions,
  revisionScope,
  textOf,
} from "./service.js";
const elements = "engg_elements";
const wrong = "Check the element code";
const ofRevision = (g, revisionId) =>
  g.s.all(
    "SELECT * FROM engg_elements WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY length(code),code",
    g.s.c,
    revisionId,
  );
function facts(g, x) {
  const code = textOf(x?.code, wrong, { needed: true, most: 60 }).toUpperCase(),
    wbs = textOf(x.wbsCode, "Check the WBS code", { most: 60 });
  check(/^[A-Z0-9][A-Z0-9./_-]*$/.test(code), 422, wrong);
  check(
    !wbs ||
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        wbs,
      ),
    422,
    "Check the WBS code",
  );
  return {
    code,
    name: textOf(x.name ?? x.code, "Check the name of the element", { needed: true }),
    wbs_code: wbs,
    location: textOf(x.location, "Check the place"),
  };
}
// The elements of a revision, from a list or the same as on the revision it
// replaces. An element that is there already gets no second row.
export function addElements(deps, r) {
  const g = revisionScope(deps, r.actor, r.params.id, drawingCreate, flag),
    { revision } = g,
    { from } = r.body ?? {};
  check(
    !revision.superseded_at && revision.state !== "WITHDRAWN",
    409,
    "A newer revision is in use",
  );
  let list;
  if (from) {
    const old = valid(from) && g.s.find(revisions, from);
    check(
      old?.drawing_id === revision.drawing_id && old.id !== revision.id,
      422,
      "Choose a revision of this drawing",
    );
    list = ofRevision(g, old.id).map((e) => ({ ...e, wbsCode: e.wbs_code }));
    check(list.length, 422, "This revision has no elements");
  } else {
    list = listOf(r.body?.elements, wrong, elementsMax);
    check(list.length, 422, "Add an element");
  }
  const rows = list.map((x) => facts(g, x));
  check(new Set(rows.map((x) => x.code)).size === rows.length, 422, "An element is there twice");
  return atomic(deps.db, () => {
    const has = new Map(ofRevision(g, revision.id).map((e) => [e.code, e]));
    return {
      ids: rows.map((x) => {
        const old = has.get(x.code);
        if (old && Object.keys(x).every((k) => old[k] === x[k])) return old.id;
        return g.s.save(
          elements,
          old
            ? x
            : {
                project_id: g.projectId,
                drawing_id: revision.drawing_id,
                revision_id: revision.id,
                ...x,
              },
          old,
        );
      }),
    };
  });
}
// An element that was entered by mistake. A closed one is history and stays.
export function removeElement(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, elements, r.params.id, drawingCreate, flag);
  check(!row.superseded_at, 409, "A newer revision is in use");
  g.s.save(elements, { deleted_at: new Date((deps.clock ?? Date.now)()).toISOString() }, row);
  return { id: row.id };
}
export function closeElements(g, revisionId, byRevisionId, at) {
  for (const e of ofRevision(g, revisionId))
    if (!e.superseded_at)
      g.s.save(elements, { superseded_at: at, superseded_by_id: byRevisionId }, e);
}
// One line for each element on each drawing: the revision it was read from, and
// whether that is the one in use. Rows of a revision that this person may not
// see are left out.
export function elementRows(g, { drawingId = null, wbs = null, code = null } = {}) {
  const rows = g.s.all(
      `SELECT e.*,d.drawing_no,d.title FROM engg_elements e JOIN engg_drawings d ON d.id=e.drawing_id
       WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL AND d.deleted_at IS NULL
        AND (? IS NULL OR e.drawing_id=?) AND (? IS NULL OR e.code=?)
        AND (? IS NULL OR e.wbs_code=? OR substr(e.wbs_code,1,length(?)+1)=?||'.')
       ORDER BY length(e.code),e.code,d.drawing_no`,
      g.s.c,
      g.projectId,
      ...[drawingId, drawingId, code, code, wbs, wbs, wbs, wbs],
    ),
    sources = new Map(
      g.s
        .all(
          `SELECT * FROM engg_drawing_revisions WHERE company_id=? AND deleted_at IS NULL AND drawing_id IN (SELECT value FROM json_each(?))`,
          g.s.c,
          JSON.stringify([...new Set(rows.map((e) => e.drawing_id))]),
        )
        .map((r) => [r.id, r]),
    ),
    inForce = new Map(
      [...sources.values()].filter(inUse).map((r) => [r.drawing_id, r]),
    ),
    best = new Map();
  for (const e of rows) {
    const source = sources.get(e.revision_id);
    if (!source || !maySee(g, source)) continue;
    const key = e.drawing_id + " " + e.code,
      old = best.get(key);
    // The one in use comes first, then the newest.
    if (
      !old ||
      (!inUse(old.source) && (inUse(source) || source.sequence > old.source.sequence))
    )
      best.set(key, { e, source });
  }
  return [...best.values()].map(({ e, source }) => {
    const current = inForce.get(e.drawing_id) ?? null,
      usable = inUse(source);
    return {
      id: e.id,
      code: e.code,
      name: e.name,
      wbsCode: e.wbs_code,
      location: e.location,
      drawingId: e.drawing_id,
      drawingNo: e.drawing_no,
      title: e.title,
      source: { revisionId: source.id, revision: source.revision },
      current: current && {
        revisionId: current.id,
        revision: current.revision,
        issuedAt: current.issued_at,
      },
      usable,
      supersededAt: source.superseded_at,
      word: usable ? "In use" : source.superseded_at ? "Superseded" : "Not usable",
    };
  });
}
// The elements of a project with the drawing to work from.
export function listElements(deps, r) {
  const { projectId, drawingId, wbs, code } = r.query ?? {},
    g = enggScope(deps, r.actor, projectId, drawingView, flag);
  for (const x of [drawingId, wbs, code]) check(!x || valid(x), 422, "Check the filter");
  const rows = elementRows(g, {
    drawingId: drawingId || null,
    wbs: wbs || null,
    code: code?.toUpperCase() || null,
  });
  check(!code || rows.length, 404, "Record not found");
  return { rows, total: rows.length };
}
