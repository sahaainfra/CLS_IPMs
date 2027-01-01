// The count of shuttering by place and state. `take` and `put` are the only
// writers of shut_stock and shut_entries. A row of the stock is one layer: the
// pieces of an item that lie at a place in a state since one day, so the days
// of idle rent are counted and never guessed.
import { check } from "../eng/validators.js";
import { count, units } from "../../../shared/shuttering.js";
const same = "project_id=? AND item_id=? AND place_id=? AND coalesce(component_id,'')=? AND state=?";
const keys = (b) => [
  b.projectId,
  b.itemId,
  b.placeId,
  b.componentId ?? "",
  b.state,
];
const entry = (g, ref, b, since, more) =>
  g.s.save(
    "shut_entries",
    {
      project_id: b.projectId,
      move_id: ref.moveId,
      line_id: ref.lineId,
      day: ref.day,
      item_id: b.itemId,
      place_id: b.placeId,
      component_id: b.componentId ?? null,
      state: b.state,
      since_on: since,
      ...more,
    },
    null,
    undefined,
    false,
  );
// What was there on a day, and on every later day until now: a movement that is
// entered late never takes what a later one has taken already.
export function freeOn(s, b, day) {
  let have = 0,
    least = null;
  for (const r of s.all(
    `SELECT day,sum(in_milli-out_milli) AS n FROM shut_entries WHERE company_id=? AND ${same} AND deleted_at IS NULL GROUP BY day ORDER BY day`,
    s.c,
    ...keys(b),
  )) {
    if (r.day > day) least = Math.min(least ?? have, have + r.n);
    have += r.n;
  }
  return Math.max(0, least ?? have);
}
// Takes pieces out of a place, the oldest first, or exactly the layers that are
// named. Answers the layers it took.
export function take(g, b, milli, ref, exact = null) {
  const { s } = g,
    free = Math.min(
      freeOn(s, b, ref.day),
      s.one(
        `SELECT coalesce(sum(quantity_milli),0) AS n FROM shut_stock WHERE company_id=? AND ${same} AND since_on<=? AND deleted_at IS NULL`,
        s.c,
        ...keys(b),
        ref.day,
      ).n,
    );
  if (milli > free) {
    const item = s.find("shut_items", b.itemId),
      place = s.find("shut_places", b.placeId);
    check(
      false,
      422,
      `${item.name}: only ${count(free)} ${units[item.unit]} there, ${place.name}`,
    );
  }
  const layers = [];
  let left = milli;
  for (const row of s.all(
    `SELECT * FROM shut_stock WHERE company_id=? AND ${same} AND since_on<=? AND quantity_milli>0 AND deleted_at IS NULL ORDER BY since_on`,
    s.c,
    ...keys(b),
    ref.day,
  )) {
    if (!left) break;
    const n = Math.min(
      left,
      row.quantity_milli,
      exact ? (exact.find((l) => l.since === row.since_on)?.milli ?? 0) : left,
    );
    if (!n) continue;
    s.save(
      "shut_stock",
      { quantity_milli: row.quantity_milli - n },
      row,
      undefined,
      false,
    );
    entry(g, ref, b, row.since_on, { out_milli: n });
    layers.push({ since: row.since_on, milli: n });
    left -= n;
  }
  check(!left, 409, "The count of these pieces changed. Open the page again");
  return layers;
}
export function put(g, b, layers, ref) {
  for (const { since, milli } of layers) {
    const old = g.s.one(
      `SELECT * FROM shut_stock WHERE company_id=? AND ${same} AND since_on=? AND deleted_at IS NULL`,
      g.s.c,
      ...keys(b),
      since,
    );
    g.s.save(
      "shut_stock",
      old
        ? { quantity_milli: old.quantity_milli + milli }
        : {
            project_id: b.projectId,
            item_id: b.itemId,
            place_id: b.placeId,
            component_id: b.componentId ?? null,
            state: b.state,
            since_on: since,
            quantity_milli: milli,
          },
      old,
      undefined,
      false,
    );
    entry(g, ref, b, since, { in_milli: milli });
  }
}
// The layers of some projects as they are now, or as they were at the end of a
// day. Every list and every total reads this one query.
export function layersOf(s, codes, { asOf = null, itemId = null } = {}) {
  const list = JSON.stringify(codes),
    one = itemId ? " AND x.item_id=?" : "",
    more = itemId ? [itemId] : [];
  const facts =
      "i.code,i.name,i.kind,i.unit,i.ownership,i.area_milli,i.vendor_id,i.rate_paise,i.rate_basis,i.minimum_days,p.name AS place,p.kind AS place_kind,p.code AS place_code,c.code AS component,c.name AS component_name",
    joins =
      "JOIN shut_items i ON i.id=x.item_id JOIN shut_places p ON p.id=x.place_id LEFT JOIN shut_components c ON c.id=x.component_id",
    base = "x.project_id,x.item_id,x.place_id,x.component_id,x.state,x.since_on",
    order =
      "ORDER BY i.ownership,i.name,x.project_id,p.kind,p.name,c.code,x.state,x.since_on";
  return asOf
    ? s.all(
        `SELECT ${base},sum(x.in_milli-x.out_milli) AS milli,${facts} FROM shut_entries x ${joins}
         WHERE x.company_id=? AND x.project_id IN (SELECT value FROM json_each(?)) AND x.day<=?${one} AND x.deleted_at IS NULL
         GROUP BY ${base} HAVING sum(x.in_milli-x.out_milli)>0 ${order}`,
        s.c,
        list,
        asOf,
        ...more,
      )
    : s.all(
        `SELECT ${base},x.quantity_milli AS milli,${facts} FROM shut_stock x ${joins}
         WHERE x.company_id=? AND x.project_id IN (SELECT value FROM json_each(?)) AND x.quantity_milli>0${one} AND x.deleted_at IS NULL ${order}`,
        s.c,
        list,
        ...more,
      );
}
export const sumOf = (rows, key = "milli") =>
  rows.reduce((n, r) => n + (r[key] ?? 0), 0);
export const daysBetween = (from, to) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
// ---------- for the hire bill ----------
// The pieces of a rented item that a project had, day range by day range. A
// piece counts from the day it came to the last day before it went back. With a
// `state` only the pieces in that state count.
export function heldDays(s, { projectId, itemId, from, to, state = "" }) {
  const moves = s.all(
      `SELECT e.day,sum(e.in_milli-e.out_milli) AS n FROM shut_entries e WHERE e.company_id=? AND e.project_id=? AND e.item_id=? AND e.day<=? AND (?='' OR e.state=?) AND e.deleted_at IS NULL
       GROUP BY e.day HAVING sum(e.in_milli-e.out_milli)<>0 ORDER BY e.day`,
      s.c,
      projectId,
      itemId,
      to,
      state,
      state,
    ),
    out = [];
  let have = 0,
    at = from;
  for (const m of moves) {
    if (m.day > at) {
      if (have) out.push({ from: at, until: m.day, milli: have });
      at = m.day;
    }
    have += m.n;
  }
  if (have && at <= to)
    out.push({
      from: at,
      until: new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10),
      milli: have,
    });
  // `until` is the first day that no longer counts.
  return out.map((r) => ({ ...r, days: daysBetween(r.from, r.until) }));
}
