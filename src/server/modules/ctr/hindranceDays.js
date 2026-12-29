// What the hindrance register of the site says about a subcontractor: the days that
// it caused count against it, and the days that others caused on its work are left
// out of its progress.
import { hindrancePath, indiaDay, onceDays, stopDays, sumDays, fullDayOption } from "../../../shared/siteHindrance.js";
import { optionOf } from "../site/options.js";
import { today } from "../updates/store.js";
// The work of an order item: its own activity, or its WBS line and what is under it.
const itsWork = `EXISTS (SELECT 1 FROM site_hindrance_works w LEFT JOIN plan_activities a ON a.id=w.activity_id
  JOIN ctr_work_order_items i ON i.company_id=w.company_id AND i.project_id=w.project_id AND i.deleted_at IS NULL
  JOIN ctr_work_orders o ON o.id=i.work_order_id AND o.subcontractor_id=?3 AND (?4 IS NULL OR o.id=?4) AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL
  LEFT JOIN plan_activities b ON b.id=i.activity_id
  WHERE w.hindrance_id=h.id AND w.deleted_at IS NULL AND coalesce(o.starts_on,o.ordered_on)<=?5
   AND CASE WHEN a.id IS NOT NULL AND b.id IS NOT NULL THEN a.code=b.code ELSE i.wbs_code=w.wbs_code OR substr(i.wbs_code,1,length(w.wbs_code)+1)=w.wbs_code||'.' END)`;
/**
 * The days up to `until`, and never later than today. Null when the project keeps
 * no register. `orderId` narrows it to one order.
 */
export function hindrancesOf(s, projectId, subcontractorId, until, orderId = null) {
  if (!optionOf(s, projectId, "site.opt.hindrance")) return null;
  const now = today(s.deps),
    through = until < now ? until : now,
    hours = optionOf(s, projectId, fullDayOption),
    rows = s
      .all(
        `SELECT h.id,h.reference,h.title,h.cause,h.state,h.from_at,h.to_at,h.full_day_hours,coalesce(h.subcontractor_id,'')=?3 AS caused FROM site_hindrances h
         WHERE h.company_id=?1 AND h.project_id=?2 AND h.state IN ('OPEN','CLOSED') AND h.deleted_at IS NULL
          AND ((h.subcontractor_id=?3 AND (?4 IS NULL OR h.work_order_id=?4)) OR (coalesce(h.subcontractor_id,'')<>?3 AND ${itsWork}))
         ORDER BY h.from_at DESC,h.reference DESC`,
        s.c,
        projectId,
        subcontractorId,
        orderId,
        through,
      )
      .filter((h) => indiaDay(h.from_at) <= through)
      .map((h) => ({
        ...h,
        days: stopDays({ from: h.from_at, to: h.to_at, today: through }, h.full_day_hours ?? hours).filter(
          ([day]) => day <= through,
        ),
      })),
    sum = (caused) =>
      sumDays(onceDays(rows.filter((h) => !!h.caused === caused).map((h) => h.days)));
  return {
    causedMilli: sum(true),
    otherMilli: sum(false),
    rows: rows.map((h) => ({
      id: h.id,
      reference: h.reference,
      title: h.title,
      cause: h.cause,
      caused: !!h.caused,
      state: h.state,
      from: h.from_at,
      to: h.to_at,
      daysMilli: sumDays(h.days),
      link: hindrancePath + "?id=" + h.id + "&project=" + projectId,
    })),
  };
}
