// What a hirer may ask for a month: the pieces and the days that we had, from the
// movements, at the rate of the hire. Nothing is typed here.
import { heldDays, sumOf } from "./stock.js";
const dayMs = 86400000;
export const lastOf = (period) =>
  new Date(Date.UTC(+period.slice(0, 4), +period.slice(5), 0))
    .toISOString()
    .slice(0, 10);
export const itemsOfHirer = (s, projectId, vendorId) =>
  s.all(
    "SELECT * FROM shut_items WHERE company_id=? AND ownership='RENTED' AND hire_project=? AND vendor_id=? AND deleted_at IS NULL ORDER BY name,code",
    s.c,
    projectId,
    vendorId,
  );
const pieceDays = (ranges) => ranges.reduce((n, r) => n + r.milli * r.days, 0);
// The days that are missing to the minimum period of the pieces that left between
// two days. The pieces that came first leave first.
export function shortDays(s, { projectId, itemId, from, to, minimum }) {
  if (!minimum) return 0;
  const came = [];
  let short = 0;
  for (const m of s.all(
    `SELECT day,sum(in_milli-out_milli) AS n FROM shut_entries WHERE company_id=? AND project_id=? AND item_id=? AND day<=? AND deleted_at IS NULL
     GROUP BY day,move_id HAVING sum(in_milli-out_milli)<>0 ORDER BY day,n DESC`,
    s.c,
    projectId,
    itemId,
    to,
  )) {
    if (m.n > 0) {
      came.push({ day: m.day, milli: m.n });
      continue;
    }
    for (let left = -m.n; left > 0 && came.length; ) {
      const [first] = came,
        n = Math.min(left, first.milli),
        days = Math.round((Date.parse(m.day) - Date.parse(first.day)) / dayMs);
      if (m.day >= from) short += n * Math.max(0, minimum - days);
      first.milli -= n;
      left -= n;
      if (!first.milli) came.shift();
    }
  }
  return short;
}
/**
 * One rented item in one month: the pieces day range by day range, the piece days,
 * those that stood ready and idle, those that the minimum period adds, and the rent.
 * A rate for a month is one whole calendar month; a part of it counts by its days.
 */
export function rentOf(s, item, period) {
  const scope = {
      projectId: item.hire_project,
      itemId: item.id,
      from: period + "-01",
      to: lastOf(period),
    },
    ranges = heldDays(s, scope),
    heldMilli = pieceDays(ranges),
    shortMilli = shortDays(s, { ...scope, minimum: item.minimum_days }),
    divisor = item.rate_basis === "MONTH" ? +lastOf(period).slice(8) : 1;
  return {
    ranges,
    heldMilli,
    shortMilli,
    idleMilli: pieceDays(heldDays(s, { ...scope, state: "READY" })),
    expectedPaise: Math.round(
      ((heldMilli + shortMilli) * item.rate_paise) / (1000 * divisor),
    ),
  };
}
// The work on which the pieces of a hirer stood most, up to a day: the first choice
// for the cost of the rent. Null when none of them stood on a component yet.
export const mainWork = (s, projectId, vendorId, until) =>
  s.one(
    `SELECT c.wbs_code AS code FROM shut_entries e JOIN shut_items i ON i.id=e.item_id AND i.vendor_id=? JOIN shut_components c ON c.id=e.component_id
     WHERE e.company_id=? AND e.project_id=? AND e.state='IN_USE' AND e.in_milli>0 AND e.day<=? AND e.deleted_at IS NULL GROUP BY 1 ORDER BY sum(e.in_milli) DESC,1 LIMIT 1`,
    vendorId,
    s.c,
    projectId,
    until,
  )?.code ?? null;
// The hirers of a project with their months: what a person can check a bill for.
export const hirersOf = (s, codes) =>
  s.all(
    `SELECT i.hire_project AS project,i.vendor_id AS vendorId,p.name,min(m.day) AS first FROM shut_items i JOIN mdm_catalog p ON p.id=i.vendor_id
     JOIN shut_move_lines l ON l.item_id=i.id AND l.deleted_at IS NULL JOIN shut_moves m ON m.id=l.move_id AND m.kind='RECEIVE' AND m.deleted_at IS NULL
     WHERE i.company_id=? AND i.ownership='RENTED' AND i.hire_project IN (SELECT value FROM json_each(?)) AND i.deleted_at IS NULL GROUP BY 1,2,3 ORDER BY p.name`,
    s.c,
    JSON.stringify(codes),
  );
export const heldNow = (s, projectId, vendorId) =>
  sumOf(
    s.all(
      "SELECT k.quantity_milli AS milli FROM shut_stock k JOIN shut_items i ON i.id=k.item_id AND i.vendor_id=? WHERE k.company_id=? AND k.project_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL",
      vendorId,
      s.c,
      projectId,
    ),
  );
