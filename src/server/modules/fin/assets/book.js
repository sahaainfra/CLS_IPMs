import { yearDays, yearOf } from "../../../../shared/finAssets.js";
import { shareOut } from "../../../../shared/shareOut.js";
import { check } from "../../eng/validators.js";
import { offset } from "../../updates/store.js";
import { classOn } from "./masters.js";
// The book of the Companies Act: the wear of an asset day by day, by the class in
// force on the last day of each part. Nothing here writes.
export const daysBetween = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
export const monthEnd = (day) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0))
    .toISOString()
    .slice(0, 10);
/** The day so many months later. The 31st ends with a shorter month. */
export function monthsLater(day, n) {
  const first = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 + n, 1))
      .toISOString()
      .slice(0, 10),
    last = monthEnd(first);
  return first.slice(0, 8) + (day.slice(8) < last.slice(8) ? day : last).slice(8);
}
/** A share in hundredths of a percent, to the nearest paisa. */
export const shareOf = (paise, bp) =>
  Number((BigInt(paise) * BigInt(bp) * 2n + 10000n) / 20000n);
export const wearRows = (s, assetId, to = "9999") =>
  s.all(
    "SELECT * FROM fin_asset_wear WHERE company_id=? AND asset_id=? AND through_on<=? AND deleted_at IS NULL ORDER BY from_on",
    s.c,
    assetId,
    to,
  );
/** What an asset has lost by a day, and what it is worth in the books. */
export function bookOn(s, asset, day = "9999") {
  const wearPaise =
    asset.opening_wear_paise +
    wearRows(s, asset.id, day).reduce((n, r) => n + r.amount_paise, 0);
  return { wearPaise, bookPaise: asset.cost_paise - wearPaise };
}
/** The yearly rate of the written down value, in hundredths of a percent: what
 * brings the cost to its value at the end of the life. */
export const wdvBp = (cls) =>
  Math.round(
    10000 * (1 - (cls.residual_bp / 10000) ** (1 / (cls.life_months / 12))),
  );
const placesOf = (s, id) =>
  s.all(
    "SELECT * FROM fin_asset_places WHERE company_id=? AND asset_id=? AND deleted_at IS NULL ORDER BY from_on",
    s.c,
    id,
  );
// The days on which a machine worked a day and a night shift, by its approved log.
const secondShifts = (s, machineId, from, to) =>
  machineId
    ? s.one(
        `SELECT count(*) n FROM (SELECT e.day FROM plant_entries e JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_type IN ('PLANT_LOG','PLANT_ENTRY') AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL
         WHERE e.company_id=? AND e.machine_id=? AND e.kind='logs' AND e.day BETWEEN ? AND ? AND e.closing_milli>e.opening_milli AND e.deleted_at IS NULL GROUP BY e.day HAVING count(DISTINCT e.shift)=2)`,
        s.c,
        machineId,
        from,
        to,
      ).n
    : 0;
/** The day from which the next wear counts. */
export function nextDay(s, asset) {
  const last = wearRows(s, asset.id).at(-1)?.through_on;
  return last ? offset(last, 1) : (asset.opening_on ?? asset.used_on);
}
/** The wear of an asset from the last entry up to a day: one part for each month
 * and each place. An asset that came late is caught up here, month by month.
 * @param {any} s @param {any} asset @param {string} through */
export function wearDue(s, asset, through) {
  const parts = [];
  if (!asset.used_on || asset.state !== "ACTIVE") return parts;
  let from = nextDay(s, asset),
    { wearPaise } = bookOn(s, asset);
  const places = placesOf(s, asset.id),
    lifeEnd = (cls) => monthsLater(asset.used_on, cls.life_months);
  // What the book was worth when its year began: the base of the written down value.
  const startWear = new Map();
  while (from <= through) {
    const year = yearOf(from),
      moved = places.find((p) => p.from_on > from)?.from_on,
      to = [monthEnd(from), through, ...(moved ? [offset(moved, -1)] : [])].sort()[0],
      cls = classOn(s, asset.class_code, to);
    check(cls, 409, "No life is set for the class " + asset.class_code);
    const days = daysBetween(from, to),
      place = places.findLast((p) => p.from_on <= from) ?? places[0] ?? asset,
      floor = shareOf(asset.cost_paise, cls.residual_bp),
      room = Math.max(0, asset.cost_paise - wearPaise - floor);
    if (!startWear.has(year)) {
      const before = yearDays(year)[0];
      startWear.set(
        year,
        (asset.opening_on ?? asset.used_on) >= before
          ? asset.opening_wear_paise
          : bookOn(s, asset, offset(before, -1)).wearPaise +
              parts
                .filter((p) => p.through < before)
                .reduce((n, p) => n + p.paise, 0),
      );
    }
    let normal;
    if (cls.method === "SLM") {
      // The rest of the value over the rest of the life. So a life that changes
      // counts from its day on, and the last day leaves exactly the end value.
      const left = daysBetween(from, offset(lifeEnd(cls), -1));
      normal = left <= days ? room : shareOut(room, [days, left - days])[0];
    } else {
      const [first, last] = yearDays(year),
        yearly = shareOf(asset.cost_paise - startWear.get(year), wdvBp(cls));
      normal = shareOut(yearly, [days, daysBetween(first, last) - days])[0];
    }
    normal = Math.min(room, normal);
    const shifts = cls.second_shift_bp
        ? secondShifts(s, place.machine_id, from, to)
        : 0,
      extra = Math.min(
        room - normal,
        shareOut(shareOf(normal, cls.second_shift_bp), [shifts, days - shifts])[0],
      ),
      paise = normal + extra;
    parts.push({
      from,
      through: to,
      days,
      project: place.project_id,
      machine: place.machine_id ?? null,
      shifts,
      extraPaise: extra,
      paise,
      account: cls.cost_account,
      wearAccount: cls.wear_account,
      confirmed: !!cls.confirmed,
    });
    wearPaise += paise;
    from = offset(to, 1);
  }
  return parts;
}
