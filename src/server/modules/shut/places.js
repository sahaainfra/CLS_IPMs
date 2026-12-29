// Where shuttering lies: yards, the site, and the floors or pour areas with the
// components that are cast there. A component carries its WBS code, its drawing
// revision and, once a model is linked, the id of its element.
import { drawingView } from "../../../shared/engg.js";
import {
  areaOf,
  placeKinds,
  shutMove,
  shutView,
} from "../../../shared/shuttering.js";
import { can } from "../../platform/authz/index.js";
import { useCheck } from "../engg/drawingRefs.js";
import { drawings, revisions, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic } from "../updates/store.js";
import { codeOf, may, recordScope, shutProjects, shutScope } from "./service.js";
import { layersOf, sumOf } from "./stock.js";
const own = (g, table, id, words) => {
  if (!id) return null;
  const row = valid(id) && g.s.find(table, id);
  check(row?.project_id === g.projectId, 422, words);
  return row.id;
};
export function wbsOf(g, code, needed = false) {
  const text = textOf(code, "Choose a WBS code of this project", {
    needed,
    most: 60,
  });
  check(
    !text ||
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        text,
      ),
    422,
    "Choose a WBS code of this project",
  );
  return text;
}
const placeRow = (r) => ({
  id: r.id,
  version: r.version,
  project: r.project_id,
  code: r.code,
  name: r.name,
  kind: r.kind,
  kindLabel: placeKinds[r.kind],
  wbsCode: r.wbs_code,
  storeId: r.store_id,
  siteId: r.site_id,
  state: r.state,
});
export const placesOf = (s, codes, all = false) =>
  s
    .all(
      `SELECT * FROM shut_places WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ${all ? "" : "AND state='ACTIVE'"} ORDER BY project_id,CASE kind WHEN 'YARD' THEN 0 WHEN 'SITE' THEN 1 ELSE 2 END,name`,
      s.c,
      JSON.stringify(codes),
    )
    .map(placeRow);
export function listPlaces(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId);
  return {
    projects: x.projects,
    rows: placesOf(x.s, x.codes, true).map((p) => ({
      ...p,
      canChange: may(actor, shutMove, p.project),
    })),
  };
}
const usedPlace = (s, id) =>
  s.one(
    "SELECT 1 FROM shut_moves WHERE company_id=? AND (from_place_id=? OR to_place_id=?) AND deleted_at IS NULL LIMIT 1",
    s.c,
    id,
    id,
  );
const placeFields = (g, b) => {
  check(Object.hasOwn(placeKinds, b.kind ?? ""), 422, "Choose the kind of place");
  return {
    code: codeOf(b.code),
    name: textOf(b.name, "Enter the name", { needed: true, most: 80 }),
    kind: b.kind,
    site_id: own(g, "proj_sites", b.siteId, "Choose a site of this project"),
    store_id: own(g, "inv_stores", b.storeId, "Choose a store of this project"),
    wbs_code: wbsOf(g, b.wbsCode),
  };
};
const freePlace = (g, code, self = "") =>
  check(
    !g.s.one(
      "SELECT 1 FROM shut_places WHERE company_id=? AND project_id=? AND code=? AND id<>?",
      g.s.c,
      g.projectId,
      code,
      self,
    ),
    409,
    "This code is on the list already",
  );
export function createPlace(deps, { actor, body: b }) {
  const g = shutScope(deps, actor, b?.projectId, shutMove),
    fields = placeFields(g, b);
  return atomic(deps.db, () => {
    freePlace(g, fields.code);
    const id = g.s.save("shut_places", {
      project_id: g.projectId,
      ...fields,
      state: "ACTIVE",
    });
    return placeRow(g.s.find("shut_places", id));
  });
}
export function changePlace(deps, { actor, params, body: b }) {
  const { row: old, ...g } = recordScope(
      deps,
      actor,
      "shut_places",
      params.id,
      shutMove,
    ),
    { s } = g;
  check(b?.version === old.version, 409, "Record changed");
  return atomic(deps.db, () => {
    let next;
    if (b.state !== undefined) {
      check(["ACTIVE", "CLOSED"].includes(b.state), 422, "Choose Active or Closed");
      check(
        b.state !== "CLOSED" ||
          !s.one(
            "SELECT 1 FROM shut_stock WHERE company_id=? AND place_id=? AND quantity_milli>0 AND deleted_at IS NULL LIMIT 1",
            s.c,
            old.id,
          ),
        409,
        "There are pieces at this place. Move them before you close it",
      );
      next = { state: b.state };
    } else {
      next = placeFields(g, b);
      check(
        (next.kind === old.kind && next.code === old.code) ||
          !usedPlace(s, old.id),
        409,
        "The place is in use. Its code and kind stay as they are",
      );
      freePlace(g, next.code, old.id);
    }
    s.save("shut_places", next, old);
    return placeRow(s.find("shut_places", old.id));
  });
}
// ---------- components ----------
// The drawing of a component in words, and whether its revision may be used.
function drawingOf(s, actor, row) {
  if (!row.revision_id)
    return { drawing: null, drawingWord: "No drawing linked", drawingOk: null };
  const revision = s.find(revisions, row.revision_id),
    drawing = revision && s.find(drawings, revision.drawing_id),
    stop = drawing && useCheck(s, row.project_id, drawing, revision);
  if (!drawing)
    return { drawing: null, drawingWord: "No drawing linked", drawingOk: null };
  // Who may not open drawings still learns whether the revision holds.
  const open = can(actor, drawingView, { projectId: drawing.project_id });
  return {
    drawing: open ? drawing.drawing_no : null,
    revision: open ? revision.revision : null,
    revisionId: open ? revision.id : null,
    drawingWord: !stop
      ? "Current revision"
      : open
        ? stop.words
        : "The drawing has another revision now",
    drawingOk: !stop,
  };
}
export const componentRow = (s, actor, r) => ({
  id: r.id,
  version: r.version,
  project: r.project_id,
  placeId: r.place_id,
  wbsCode: r.wbs_code,
  code: r.code,
  name: r.name,
  elementKey: r.element_key,
  ...drawingOf(s, actor, r),
});
export const componentsOf = (s, codes, placeId = "") =>
  s.all(
    `SELECT c.*,p.name AS place,p.code AS place_code FROM shut_components c JOIN shut_places p ON p.id=c.place_id WHERE c.company_id=? AND c.project_id IN (SELECT value FROM json_each(?)) AND (?='' OR c.place_id=?) AND c.deleted_at IS NULL ORDER BY c.project_id,p.name,c.wbs_code,c.code`,
    s.c,
    JSON.stringify(codes),
    placeId,
    placeId,
  );
// Each component once, with the pieces that stand on it now and how often
// pieces were set on it. A piece that goes from one component to the next is
// in the stock once and in the uses of both.
export function listComponents(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    { placeId = "", asOf = "" } = query;
  check(!asOf || (date(asOf) && asOf <= x.day), 422, "Check the date");
  check(
    !placeId || codes.includes(s.find("shut_places", placeId)?.project_id),
    422,
    "Choose the place",
  );
  const layers = layersOf(s, codes, { asOf: asOf && asOf < x.day ? asOf : null }).filter(
      (l) => l.state === "IN_USE" && (!placeId || l.place_id === placeId),
    ),
    uses = new Map(
      s
        .all(
          `SELECT l.component_id AS id,sum(l.quantity_milli) AS milli,count(DISTINCT m.id) AS times FROM shut_move_lines l JOIN shut_moves m ON m.id=l.move_id
           WHERE l.company_id=? AND m.kind='ISSUE' AND m.state='POSTED' AND m.day<=? AND l.component_id IS NOT NULL AND m.project_id IN (SELECT value FROM json_each(?)) AND l.deleted_at IS NULL AND m.deleted_at IS NULL GROUP BY l.component_id`,
          s.c,
          asOf || x.day,
          JSON.stringify(codes),
        )
        .map((r) => [r.id, r]),
    ),
    group = (list) =>
      Object.values(Object.groupBy(list, (l) => l.item_id)).map((rows) => ({
        itemId: rows[0].item_id,
        item: rows[0].name,
        unit: rows[0].unit,
        ownership: rows[0].ownership,
        milli: sumOf(rows),
        squareMilli: areaOf(sumOf(rows), rows[0].area_milli),
      })),
    rows = componentsOf(s, codes, placeId).map((c) => {
      const on = layers.filter((l) => l.component_id === c.id);
      return {
        ...componentRow(s, actor, c),
        place: c.place,
        items: group(on),
        // Only pieces are added up: a square metre is no piece.
        pieces: sumOf(on.filter((l) => l.unit === "NOS")),
        squareMilli: sumOf(
          on.map((l) => ({ milli: areaOf(l.milli, l.area_milli) ?? 0 })),
        ),
        setMilli: uses.get(c.id)?.milli ?? 0,
        times: uses.get(c.id)?.times ?? 0,
      };
    });
  return {
    projects: x.projects,
    places: placesOf(s, codes, true),
    asOf: asOf || x.day,
    rows,
    // Pieces in use without a component, such as the scaffolding of a face.
    loose: group(layers.filter((l) => !l.component_id)),
    totals: {
      components: rows.length,
      inUse: rows.filter((r) => r.items.length).length,
      items: group(layers),
      pieces: sumOf(layers.filter((l) => l.unit === "NOS")),
      squareMilli: sumOf(
        layers.map((l) => ({ milli: areaOf(l.milli, l.area_milli) ?? 0 })),
      ),
      noDrawing: rows.filter((r) => r.drawingOk === null).length,
      oldDrawing: rows.filter((r) => r.drawingOk === false).length,
    },
    canCreate: x.chosen
      .filter((p) => may(actor, shutMove, p.code))
      .map((p) => p.code),
  };
}
function componentFields(g, b, old = null) {
  const place = g.s.find("shut_places", String(b.placeId ?? ""));
  check(
    place?.project_id === g.projectId && place.kind === "AREA",
    422,
    "Choose the floor or pour area",
  );
  // Who may not open drawings leaves the link as it is, and a link that is not
  // changed is not asked again.
  const reads = can(g.actor, drawingView, { projectId: g.projectId });
  let revisionId = reads ? null : (old?.revision_id ?? null);
  if (b.revisionId && b.revisionId === old?.revision_id)
    revisionId = old.revision_id;
  else if (b.revisionId) {
    const revision = valid(b.revisionId) && g.s.find(revisions, b.revisionId),
      drawing = revision && g.s.find(drawings, revision.drawing_id);
    check(
      drawing?.project_id === g.projectId && reads,
      422,
      "Choose a drawing from the register",
    );
    const stop = useCheck(g.s, g.projectId, drawing, revision);
    check(!stop, 422, stop?.words);
    revisionId = revision.id;
  }
  return {
    place_id: place.id,
    wbs_code: wbsOf(g, b.wbsCode, true),
    code: codeOf(b.code),
    name: textOf(b.name, "Enter the name", { needed: true, most: 120 }),
    revision_id: revisionId,
    element_key: textOf(b.elementKey, "The text is too long", { most: 120 }),
  };
}
function freeComponent(g, f, self = "") {
  check(
    !g.s.one(
      "SELECT 1 FROM shut_components WHERE company_id=? AND project_id=? AND wbs_code=? AND code=? AND id<>?",
      g.s.c,
      g.projectId,
      f.wbs_code,
      f.code,
      self,
    ),
    409,
    "This component is on the list already",
  );
  check(
    !f.element_key ||
      !g.s.one(
        "SELECT 1 FROM shut_components WHERE company_id=? AND project_id=? AND element_key=? AND id<>?",
        g.s.c,
        g.projectId,
        f.element_key,
        self,
      ),
    409,
    "Another component has this model element",
  );
}
export function createComponent(deps, { actor, body: b }) {
  const g = shutScope(deps, actor, b?.projectId, shutMove),
    fields = componentFields(g, b);
  return atomic(deps.db, () => {
    freeComponent(g, fields);
    const id = g.s.save("shut_components", {
      project_id: g.projectId,
      ...fields,
    });
    return componentRow(g.s, actor, g.s.find("shut_components", id));
  });
}
export function changeComponent(deps, { actor, params, body: b }) {
  const { row: old, ...g } = recordScope(
    deps,
    actor,
    "shut_components",
    params.id,
    shutMove,
  );
  check(b?.version === old.version, 409, "Record changed");
  const next = componentFields(g, b, old);
  return atomic(deps.db, () => {
    const used = g.s.one(
      "SELECT 1 FROM shut_move_lines WHERE company_id=? AND component_id=? AND deleted_at IS NULL LIMIT 1",
      g.s.c,
      old.id,
    );
    check(
      !used ||
        ["place_id", "wbs_code", "code"].every((k) => next[k] === old[k]),
      409,
      "Pieces were set on this component. Its place, WBS code and code stay as they are",
    );
    freeComponent(g, next, old.id);
    g.s.save("shut_components", next, old);
    return componentRow(g.s, actor, g.s.find("shut_components", old.id));
  });
}
// What the forms of a place and of a component choose from. Only a revision
// that may be used on the site is offered.
export function placeStart(deps, { actor, query = {} }) {
  const g = shutScope(deps, actor, query.projectId, shutMove),
    { s } = g,
    read = can(actor, drawingView, { projectId: g.projectId });
  return {
    areas: placesOf(s, [g.projectId]).filter((p) => p.kind === "AREA"),
    wbs: s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      g.projectId,
    ),
    stores: s.all(
      "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      s.c,
      g.projectId,
    ),
    drawings: read
      ? s
          .all(
            `SELECT r.id FROM ${revisions} r JOIN ${drawings} d ON d.id=r.drawing_id WHERE r.company_id=? AND d.project_id=? AND r.state='APPROVED' AND r.superseded_at IS NULL AND r.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.drawing_no`,
            s.c,
            g.projectId,
          )
          .map(({ id }) => {
            const revision = s.find(revisions, id),
              drawing = s.find(drawings, revision.drawing_id);
            return useCheck(s, g.projectId, drawing, revision)
              ? null
              : {
                  revisionId: id,
                  words: `${drawing.drawing_no} Rev ${revision.revision} · ${drawing.title}`,
                };
          })
          .filter(Boolean)
      : [],
  };
}
export const routes = [
  ["get", "/shut/places", shutView, listPlaces],
  ["get", "/shut/places/start", shutMove, placeStart],
  ["post", "/shut/places", shutMove, createPlace, 201],
  ["put", "/shut/places/:id", shutMove, changePlace],
  ["get", "/shut/components", shutView, listComponents],
  ["post", "/shut/components", shutMove, createComponent, 201],
  ["put", "/shut/components/:id", shutMove, changeComponent],
];
