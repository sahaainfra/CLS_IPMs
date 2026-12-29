// A formwork set: the pieces that are used together, such as the shuttering of
// one slab. It names a count of each item and owns no piece itself, so two sets
// may name the same item; the page then says so.
import {
  areaOf,
  masterEdit,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { atomic, instant } from "../updates/store.js";
import { visible } from "./items.js";
import {
  codeOf,
  likeOf,
  may,
  pageOf,
  recordScope,
  shutProjects,
  shutScope,
} from "./service.js";
import { layersOf, sumOf } from "./stock.js";
const linesOf = (s, id) =>
  s.all(
    "SELECT l.*,i.name,i.code,i.unit,i.ownership,i.area_milli FROM shut_set_lines l JOIN shut_items i ON i.id=l.item_id WHERE l.company_id=? AND l.set_id=? AND l.deleted_at IS NULL ORDER BY i.ownership,i.name",
    s.c,
    id,
  );
const usable = ["READY", "IN_USE", "REPAIR"];
// `layers` are those of the project of the set. `whole` is how many full sets
// the pieces make; ERP-421 reads it as the maximum units of the resource.
function setRow(s, set, layers, others) {
  const lines = linesOf(s, set.id).map((l) => {
      const mine = layers.filter((x) => x.item_id === l.item_id),
        of = (...states) =>
          sumOf(mine.filter((x) => states.includes(x.state)));
      return {
        itemId: l.item_id,
        item: l.name,
        code: l.code,
        ownership: l.ownership,
        unit: l.unit,
        unitLabel: units[l.unit],
        milli: l.quantity_milli,
        squareMilli: areaOf(l.quantity_milli, l.area_milli),
        readyMilli: of("READY"),
        inUseMilli: of("IN_USE"),
        heldMilli: of(...usable),
        shortMilli: Math.max(0, l.quantity_milli - of(...usable)),
        sharedWith: others
          .filter((o) => o.item_id === l.item_id && o.set_id !== set.id)
          .map((o) => o.code),
      };
    }),
    full = (key) =>
      lines.length
        ? Math.min(...lines.map((l) => Math.floor(l[key] / l.milli)))
        : 0,
    nos = (ownership) =>
      sumOf(
        lines.filter((l) => l.unit === "NOS" && l.ownership === ownership),
      );
  return {
    id: set.id,
    version: set.version,
    project: set.project_id,
    code: set.code,
    name: set.name,
    purpose: set.purpose,
    state: set.state,
    ownMilli: nos("OWN"),
    rentedMilli: nos("RENTED"),
    totalMilli: nos("OWN") + nos("RENTED"),
    squareMilli: sumOf(lines, "squareMilli"),
    whole: full("heldMilli"),
    ready: full("readyMilli"),
    short: lines.filter((l) => l.shortMilli).length,
    lines,
  };
}
const namedItems = (s, codes) =>
  s.all(
    "SELECT l.item_id,l.set_id,x.code,x.project_id FROM shut_set_lines l JOIN shut_sets x ON x.id=l.set_id WHERE l.company_id=? AND x.project_id IN (SELECT value FROM json_each(?)) AND x.state='ACTIVE' AND l.deleted_at IS NULL AND x.deleted_at IS NULL ORDER BY x.code",
    s.c,
    JSON.stringify(codes),
  );
export function listSets(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    like = likeOf(query.q),
    paging = pageOf({ page: query.page, size: query.size }),
    where =
      "FROM shut_sets WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND (?='all' OR state='ACTIVE') AND (code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\') AND deleted_at IS NULL",
    args = [s.c, JSON.stringify(codes), query.state ?? "", like, like],
    { total } = s.one(`SELECT count(*) AS total ${where}`, ...args),
    layers = Map.groupBy(layersOf(s, codes), (l) => l.project_id),
    named = namedItems(s, codes);
  return {
    projects: x.projects,
    editable: x.chosen
      .filter((p) => may(actor, masterEdit, p.code))
      .map((p) => p.code),
    rows: s
      .all(
        `SELECT * ${where} ORDER BY project_id,code LIMIT ? OFFSET ?`,
        ...args,
        paging.size,
        paging.skip,
      )
      .map((r) =>
        setRow(
          s,
          r,
          layers.get(r.project_id) ?? [],
          named.filter((n) => n.project_id === r.project_id),
        ),
      ),
    page: { page: paging.page, size: paging.size, total },
  };
}
// The sets of a project for the resource pool of Planning (ERP-421).
export const setsOf = (s, projectId) => {
  const layers = layersOf(s, [projectId]),
    named = namedItems(s, [projectId]);
  return s
    .all(
      "SELECT * FROM shut_sets WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    )
    .map((r) => setRow(s, r, layers, named));
};
export function oneSet(deps, { actor, params }) {
  const { row, s, projectId } = recordScope(deps, actor, "shut_sets", params.id);
  return {
    ...setRow(s, row, layersOf(s, [projectId]), namedItems(s, [projectId])),
    canEdit: may(actor, masterEdit, projectId),
    papers: s.all(
      "SELECT id,reference,kind,state,day FROM shut_moves WHERE company_id=? AND set_id=? AND deleted_at IS NULL ORDER BY day DESC,reference DESC LIMIT 20",
      s.c,
      row.id,
    ),
  };
}
function readSet(g, b) {
  const lines = b?.lines;
  check(
    Array.isArray(lines) && lines.length && lines.length <= 50,
    422,
    "Add a line",
  );
  check(
    new Set(lines.map((l) => l?.itemId)).size === lines.length,
    422,
    "The same item is there twice",
  );
  return {
    head: {
      code: codeOf(b.code),
      name: textOf(b.name, "Enter the name", { needed: true, most: 120 }),
      purpose: textOf(b.purpose, "The text is too long", { most: 200 }),
    },
    lines: lines.map((l) => {
      const item = visible(g.s, l.itemId, [g.projectId]);
      check(item?.state === "ACTIVE", 422, "Choose an item");
      check(
        Number.isSafeInteger(l.quantityMilli) &&
          l.quantityMilli > 0 &&
          (item.unit === "M2" || l.quantityMilli % 1000 === 0),
        422,
        item.unit === "M2" ? "Enter a quantity" : "Enter whole pieces",
      );
      return { item_id: item.id, quantity_milli: l.quantityMilli };
    }),
  };
}
function writeLines(g, setId, lines) {
  const old = g.s.all(
    "SELECT * FROM shut_set_lines WHERE company_id=? AND set_id=? AND deleted_at IS NULL",
    g.s.c,
    setId,
  );
  for (const o of old)
    if (!lines.some((l) => l.item_id === o.item_id))
      g.s.save("shut_set_lines", { deleted_at: instant(g.deps) }, o);
  for (const l of lines) {
    const o = old.find((x) => x.item_id === l.item_id);
    if (o?.quantity_milli !== l.quantity_milli)
      g.s.save(
        "shut_set_lines",
        o
          ? { quantity_milli: l.quantity_milli }
          : { project_id: g.projectId, set_id: setId, ...l },
        o,
      );
  }
}
const freeCode = (g, code, self = "") =>
  check(
    !g.s.one(
      "SELECT 1 FROM shut_sets WHERE company_id=? AND project_id=? AND code=? AND id<>?",
      g.s.c,
      g.projectId,
      code,
      self,
    ),
    409,
    "This code is on the list already",
  );
export function createSet(deps, { actor, body: b }) {
  const g = shutScope(deps, actor, b?.projectId, masterEdit),
    { head, lines } = readSet(g, b);
  return atomic(deps.db, () => {
    freeCode(g, head.code);
    const id = g.s.save("shut_sets", {
      project_id: g.projectId,
      ...head,
      state: "ACTIVE",
    });
    writeLines(g, id, lines);
    return oneSet(deps, { actor, params: { id } });
  });
}
export function changeSet(deps, { actor, params, body: b }) {
  const { row: old, ...g } = recordScope(
    deps,
    actor,
    "shut_sets",
    params.id,
    masterEdit,
  );
  check(b?.version === old.version, 409, "Record changed");
  return atomic(deps.db, () => {
    if (b.state !== undefined) {
      check(
        ["ACTIVE", "CLOSED"].includes(b.state) && b.state !== old.state,
        422,
        "Choose Active or Closed",
      );
      g.s.save("shut_sets", { state: b.state }, old);
    } else {
      const { head, lines } = readSet(g, b);
      freeCode(g, head.code, old.id);
      g.s.save("shut_sets", head, old);
      writeLines(g, old.id, lines);
    }
    return oneSet(deps, { actor, params });
  });
}
export const routes = [
  ["get", "/shut/sets", shutView, listSets],
  ["get", "/shut/sets/:id", shutView, oneSet],
  ["post", "/shut/sets", masterEdit, createSet, 201],
  ["put", "/shut/sets/:id", masterEdit, changeSet],
];
