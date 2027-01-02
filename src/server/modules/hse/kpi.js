// The safety figures, worked out in this one place: man-hours, the rates of the last 365
// days, near misses against injuries, and the man-hours since the last lost-time injury.
// Man-hours are those of the daily labour (Site), which counts the staff of the attendance
// too. Days that were not entered in the ERP come from the muster (hse_man_hours).
import { injuryKinds, lostTimeKinds, rateHours, recordableKinds } from "../../../shared/hseIncidents.js";
import { midnight } from "../qa/service.js";
import { offset } from "../updates/store.js";
import { indiaDay } from "./service.js";
const list = (x) => JSON.stringify(x);
export const musterOf = (g) =>
  g.s.all(
    "SELECT * FROM hse_man_hours WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY from_on",
    g.s.c,
    g.projectId,
  );
// Man-hours in thousandths from day to day. A day of the muster counts there and not again
// from the daily labour. A muster that is only partly inside is left out, and said so.
export function manHours(g, from, to, muster = musterOf(g)) {
  const inside = muster.filter((m) => m.from_on >= from && m.to_on <= to),
    milli = g.s.one(
      `SELECT coalesce(sum(l.man_days_milli*8+l.ot_hours_milli),0) n FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id
       WHERE l.company_id=? AND l.project_id=? AND h.day BETWEEN ? AND ? AND h.state IN ('SUBMITTED','APPROVED') AND h.reversed_at IS NULL AND h.deleted_at IS NULL AND l.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM json_each(?) m WHERE h.day BETWEEN json_extract(m.value,'$[0]') AND json_extract(m.value,'$[1]'))`,
      g.s.c,
      g.projectId,
      from,
      to,
      list(muster.map((m) => [m.from_on, m.to_on])),
    ).n;
  return {
    milli: milli + inside.reduce((n, m) => n + m.hours_milli, 0),
    partly: muster.some((m) => m.from_on <= to && m.to_on >= from && !inside.includes(m)),
  };
}
const counted = (g, from, to) => {
  const row = g.s.one(
    `SELECT coalesce(sum(kind IN (SELECT value FROM json_each(?))),0) lost,coalesce(sum(kind IN (SELECT value FROM json_each(?))),0) recordable,
       coalesce(sum(kind IN (SELECT value FROM json_each(?))),0) injuries,coalesce(sum(kind='FIRST_AID'),0) firstAid,coalesce(sum(kind='NEAR_MISS'),0) near,
       count(*) total,coalesce(sum(CASE WHEN kind IN (SELECT value FROM json_each(?)) THEN lost_days END),0) lostDays
     FROM hse_incidents WHERE company_id=? AND project_id=? AND happened_at>=? AND happened_at<? AND deleted_at IS NULL`,
    list(lostTimeKinds),
    list(recordableKinds),
    list(injuryKinds),
    list(lostTimeKinds),
    g.s.c,
    g.projectId,
    midnight(from),
    midnight(offset(to, 1)),
  );
  return { ...row };
};
// The man-hours after the day of the last lost-time injury. Without one they count from the
// first day that is known.
export function safeHours(g, to = g.day, muster = musterOf(g)) {
  const last = g.s.one(
      "SELECT max(happened_at) at FROM hse_incidents WHERE company_id=? AND project_id=? AND kind IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      list(lostTimeKinds),
    ).at,
    day = [last && indiaDay(last), ...muster.map((m) => m.lti_on)].filter(Boolean).sort().at(-1) ?? null;
  return { milli: manHours(g, day ? offset(day, 1) : "0000-01-01", to, muster).milli, since: day };
}
// Two decimals, as a whole number of hundredths. No man-hours, no rate.
const rate = (count, per, milli) => (milli > 0 ? Math.round((count * per * 100000) / milli) : null);
const sum = (rows, key) => rows.reduce((n, x) => n + x[key], 0);
export function ratesOf(rows) {
  const hours = sum(rows, "hours");
  return {
    hours,
    ltifr: rate(sum(rows, "lost"), rateHours.ltifr, hours),
    trir: rate(sum(rows, "recordable"), rateHours.trir, hours),
    severity: rate(sum(rows, "lostDays"), rateHours.severity, hours),
    near: sum(rows, "near"),
    injuries: sum(rows, "injuries"),
  };
}
// One site: the month of the day, the last twelve months, and the safe man-hours.
export function siteKpi(g) {
  const muster = musterOf(g),
    from = offset(g.day, -364),
    part = (start) => {
      const { milli, partly } = manHours(g, start, g.day, muster);
      return { ...counted(g, start, g.day), hours: milli, partly };
    },
    safe = safeHours(g, g.day, muster);
  return { month: part(g.day.slice(0, 8) + "01"), year: part(from), safeHours: safe.milli, since: safe.since };
}
