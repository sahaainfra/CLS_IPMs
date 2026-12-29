// The material master of shuttering. An item is our own or rented, never both:
// the same piece from a hirer is an item of its own, with its vendor, its hire
// order and its rates.
import { can } from "../../platform/authz/index.js";
import {
  areaOf,
  itemKinds,
  masterEdit,
  ownerships,
  pieceStates,
  rateBases,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { dayOf, partnerName, partnerOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import {
  codeOf,
  inList,
  likeOf,
  may,
  pageOf,
  seesMoney,
  shutProjects,
  shutScope,
} from "./service.js";
import { daysBetween, layersOf, sumOf } from "./stock.js";
const whole = (v, words, least = 0) => {
  if (v === undefined || v === null || v === "") return null;
  check(Number.isSafeInteger(v) && v >= least, 422, words);
  return v;
};
const usedItem = (s, id) =>
  !!s.one(
    "SELECT 1 FROM shut_move_lines WHERE company_id=? AND item_id=? AND deleted_at IS NULL LIMIT 1",
    s.c,
    id,
  );
// The order of a hire. An agreement from before the ERP has its number only.
function hireOf(g, b) {
  const order = b.orderId ? g.s.find("proc_orders", String(b.orderId)) : null,
    vendor = partnerOf(
      g,
      order?.vendor_id ?? b.vendorId,
      "Choose the hirer",
    );
  check(vendor, 422, "Choose the hirer");
  check(
    !b.orderId ||
      (order?.type === "HIRE" &&
        order.project_id === g.projectId &&
        ["APPROVED", "ISSUED"].includes(order.state)),
    422,
    "Choose an approved hire order of this project",
  );
  check(
    !order || !b.vendorId || b.vendorId === order.vendor_id,
    422,
    "The hire order is of another vendor",
  );
  const agreement = textOf(b.agreementNo, "The text is too long", { most: 60 });
  check(
    order || agreement,
    422,
    "Choose the hire order, or give the number of the agreement",
  );
  check(Object.hasOwn(rateBases, b.rateBasis ?? ""), 422, "Choose per day or per month");
  const rate = whole(b.ratePaise, "Enter the hire rate", 1);
  check(rate, 422, "Enter the hire rate");
  return {
    hire_project: g.projectId,
    vendor_id: vendor.id,
    order_id: order?.id ?? null,
    agreement_no: agreement,
    rate_paise: rate,
    rate_basis: b.rateBasis,
    minimum_days: whole(b.minimumDays, "Check the minimum period"),
    damage_paise: whole(b.damagePaise, "Check the damage rate"),
    loss_paise: whole(b.lossPaise, "Check the loss rate"),
  };
}
const ownOf = (g, b) => ({
  cost_paise: whole(b.costPaise, "Check the cost"),
  bought_on: dayOf(b.boughtOn, "Check the date of purchase", { latest: g.day }),
  life_uses: whole(b.lifeUses, "Check the expected uses", 1),
  asset_no: textOf(b.assetNo, "The text is too long", { most: 40 }),
});
function fieldsOf(g, b, old = null) {
  const ownership = old?.ownership ?? b?.ownership;
  check(Object.hasOwn(ownerships, ownership ?? ""), 422, "Choose own or rented");
  check(Object.hasOwn(itemKinds, b.kind ?? ""), 422, "Choose the kind of piece");
  check(Object.hasOwn(units, b.unit ?? ""), 422, "Choose the unit");
  return {
    code: codeOf(b.code),
    name: textOf(b.name, "Enter the name", { needed: true, most: 120 }),
    kind: b.kind,
    unit: b.unit,
    area_milli:
      b.unit === "M2" ? 1000 : whole(b.areaMilli, "Check the area of a piece", 1),
    ownership,
    note: textOf(b.note, "The note is too long", { most: 300 }),
    ...(ownership === "OWN" ? ownOf(g, b) : hireOf(g, b)),
  };
}
const freeCode = (s, code, self = "") =>
  check(
    !s.one(
      "SELECT 1 FROM shut_items WHERE company_id=? AND code=? AND id<>?",
      s.c,
      code,
      self,
    ),
    409,
    "This code is on the list already",
  );
export function createItem(deps, { actor, body: b }) {
  const g = shutScope(deps, actor, b?.projectId, masterEdit),
    fields = fieldsOf(g, b);
  return atomic(deps.db, () => {
    freeCode(g.s, fields.code);
    const id = g.s.save("shut_items", { ...fields, state: "ACTIVE" });
    return oneItem(deps, { actor, params: { id }, query: {} });
  });
}
export function changeItem(deps, { actor, params, body: b }) {
  const g = shutScope(deps, actor, b?.projectId, masterEdit),
    { s } = g,
    old = visible(s, params.id, [g.projectId]);
  check(old, 404, "Record not found");
  check(b.version === old.version, 409, "Record changed");
  return atomic(deps.db, () => {
    if (b.state !== undefined) {
      check(["ACTIVE", "CLOSED"].includes(b.state), 422, "Choose Active or Closed");
      check(b.state !== old.state, 422, "The value is the same as before");
      check(
        b.state !== "CLOSED" ||
          !s.one(
            "SELECT 1 FROM shut_stock WHERE company_id=? AND item_id=? AND quantity_milli>0 AND deleted_at IS NULL LIMIT 1",
            s.c,
            old.id,
          ),
        409,
        "There are pieces of this item. Move them out before you close it",
      );
      s.save("shut_items", { state: b.state }, old);
      return oneItem(deps, { actor, params, query: {} });
    }
    const next = fieldsOf(g, b, old);
    if (usedItem(s, old.id))
      check(
        ["code", "unit", "area_milli", "kind", "hire_project", "vendor_id"].every(
          (k) => (next[k] ?? null) === (old[k] ?? null),
        ),
        409,
        "The item is in use. Its code, kind, unit, area and hirer stay as they are",
      );
    freeCode(s, next.code, old.id);
    s.save("shut_items", next, old);
    return oneItem(deps, { actor, params, query: {} });
  });
}
// An own item belongs to the company, a rented one to the project of its hire.
const seen = (codes) =>
  `(i.ownership='OWN' OR i.hire_project IN (${inList(codes)}))`;
export const visible = (s, id, codes) =>
  valid(id)
    ? s.one(
        `SELECT i.* FROM shut_items i WHERE i.company_id=? AND i.id=? AND i.deleted_at IS NULL AND ${seen(codes)}`,
        s.c,
        id,
        ...codes,
      )
    : null;
// One use of one piece is one: 200 plates taken down are 200 uses.
export const usesOf = (s, itemId) =>
  s.one(
    "SELECT coalesce(sum(uses_milli),0) AS n FROM shut_move_lines WHERE company_id=? AND item_id=? AND deleted_at IS NULL",
    s.c,
    itemId,
  ).n;
// What we ever had of an own item: the uses of a piece are spread over it.
const everOwned = (s, itemId) =>
  s.one(
    `SELECT coalesce(sum(l.quantity_milli),0) AS n FROM shut_move_lines l JOIN shut_moves m ON m.id=l.move_id
     WHERE l.company_id=? AND l.item_id=? AND m.kind='RECEIVE' AND m.state='POSTED' AND l.deleted_at IS NULL AND m.deleted_at IS NULL`,
    s.c,
    itemId,
  ).n;
const split = (layers) =>
  Object.fromEntries(
    Object.keys(pieceStates).map((k) => [
      k,
      sumOf(layers.filter((l) => l.state === k)),
    ]),
  );
export function itemRow(x, i, layers) {
  const { s, actor, day, codes } = x,
    money =
      i.ownership === "RENTED"
        ? seesMoney(actor, i.hire_project)
        : codes.some((code) => seesMoney(actor, code)),
    states = split(layers),
    pieces = sumOf(layers),
    idle = layers.filter((l) => i.ownership === "RENTED" && l.state === "READY"),
    uses = i.ownership === "OWN" ? usesOf(s, i.id) : null,
    owned = i.ownership === "OWN" ? everOwned(s, i.id) : 0;
  return {
    id: i.id,
    version: i.version,
    code: i.code,
    name: i.name,
    kind: i.kind,
    kindLabel: itemKinds[i.kind],
    unit: i.unit,
    unitLabel: units[i.unit],
    areaMilli: i.area_milli,
    ownership: i.ownership,
    state: i.state,
    pieces,
    squareMilli: areaOf(pieces, i.area_milli),
    states,
    idleMilli: sumOf(idle),
    idleDays: idle.length
      ? Math.max(...idle.map((l) => daysBetween(l.since_on, day)))
      : 0,
    ...(i.ownership === "OWN" && {
      usesMilli: uses,
      usesEach: owned ? Math.floor((uses * 10) / owned) / 10 : 0,
      lifeUses: i.life_uses,
    }),
    ...(i.ownership === "RENTED" && {
      hireProject: i.hire_project,
      vendor: partnerName(s, i.vendor_id),
      order: i.order_id
        ? s.find("proc_orders", i.order_id)?.reference
        : i.agreement_no,
      orderId: i.order_id,
      minimumDays: i.minimum_days,
      ...(money && {
        ratePaise: i.rate_paise,
        rateBasis: i.rate_basis,
        damagePaise: i.damage_paise,
        lossPaise: i.loss_paise,
      }),
    }),
    ...(money && i.ownership === "OWN" && { costPaise: i.cost_paise }),
  };
}
export function listItems(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    like = likeOf(query.q),
    paging = pageOf({ page: query.page, size: query.size });
  check(
    !query.ownership || Object.hasOwn(ownerships, query.ownership),
    422,
    "Choose own or rented",
  );
  check(!query.kind || Object.hasOwn(itemKinds, query.kind), 422, "Choose the kind of piece");
  const where = `FROM shut_items i LEFT JOIN mdm_catalog v ON v.id=i.vendor_id WHERE i.company_id=? AND i.deleted_at IS NULL AND ${seen(codes)}
      AND (?='' OR i.ownership=?) AND (?='' OR i.kind=?) AND (?='all' OR i.state='ACTIVE') AND (i.code LIKE ? ESCAPE '\\' OR i.name LIKE ? ESCAPE '\\' OR coalesce(v.name,'') LIKE ? ESCAPE '\\')`,
    args = [
      s.c,
      ...codes,
      query.ownership ?? "",
      query.ownership ?? "",
      query.kind ?? "",
      query.kind ?? "",
      query.state ?? "",
      like,
      like,
      like,
    ],
    { total } = s.one(`SELECT count(*) AS total ${where}`, ...args),
    rows = s.all(
      `SELECT i.* ${where} ORDER BY i.ownership,i.name,i.code LIMIT ? OFFSET ?`,
      ...args,
      paging.size,
      paging.skip,
    ),
    layers = Map.groupBy(layersOf(s, codes), (l) => l.item_id);
  return {
    projects: x.projects,
    editable: x.projects
      .filter((p) => can(actor, masterEdit, { projectId: p.code }))
      .map((p) => p.code),
    rows: rows.map((i) => itemRow(x, i, layers.get(i.id) ?? [])),
    page: { page: paging.page, size: paging.size, total },
  };
}
export function oneItem(deps, { actor, params, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    i = visible(s, params.id, codes);
  check(i, 404, "Record not found");
  const layers = layersOf(s, codes, { itemId: i.id }),
    row = itemRow(x, i, layers),
    editor = codes.find((code) => may(actor, masterEdit, code));
  return {
    ...row,
    note: i.note,
    boughtOn: i.bought_on,
    assetNo: i.asset_no,
    agreementNo: i.agreement_no,
    vendorId: i.vendor_id,
    places: Object.values(
      Object.groupBy(layers, (l) =>
        [l.project_id, l.place_id, l.component_id, l.state].join("|"),
      ),
    ).map((list) => ({
      project: list[0].project_id,
      place: list[0].place,
      component: list[0].component,
      state: list[0].state,
      stateLabel: pieceStates[list[0].state],
      milli: sumOf(list),
      since: list[0].since_on,
      days: daysBetween(list[0].since_on, x.day),
    })),
    used: usedItem(s, i.id),
    editProject:
      i.ownership === "RENTED"
        ? may(actor, masterEdit, i.hire_project)
          ? i.hire_project
          : null
        : (editor ?? null),
  };
}
// What the form of an item chooses from.
export function itemStart(deps, { actor, query = {} }) {
  const g = shutScope(deps, actor, query.projectId, masterEdit);
  return {
    vendors: g.s.all(
      "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND json_extract(details,'$.kind') IN ('Supplier','Subcontractor') AND deleted_at IS NULL ORDER BY name",
      g.s.c,
    ),
    orders: g.s.all(
      "SELECT id,reference,vendor_id AS vendorId FROM proc_orders WHERE company_id=? AND project_id=? AND type='HIRE' AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
    ),
  };
}
export const routes = [
  ["get", "/shut/items", shutView, listItems],
  ["get", "/shut/items/start", masterEdit, itemStart],
  ["get", "/shut/items/:id", shutView, oneItem],
  ["post", "/shut/items", masterEdit, createItem, 201],
  ["put", "/shut/items/:id", masterEdit, changeItem],
];
