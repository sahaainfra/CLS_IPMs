import { ctrOption } from "./values.js";
import { hindrancesOf } from "./hindranceDays.js";

const dayMs = 86400000;
const percent = (part, total) =>
  total > 0 ? Math.min(100, Math.round((part * 10000) / total) / 100) : null;

// Compare earned value with the time-proportional work due at month end.
// Only hindrance days attributed to other parties belong in this count.
export function earnedProgress(orders, through, excludedDays) {
  let earned = 0,
    expected = 0;
  for (const o of orders) {
    const start = Date.parse(o.starts_on || o.ordered_on);
    const duration = (Date.parse(o.ends_on) - start) / dayMs;
    if (!(duration > 0) || o.revision || o.last_bill_on > through) return null;
    const elapsed = Math.max(
      0,
      (Date.parse(through) - start) / dayMs - excludedDays,
    );
    expected += o.value * Math.min(1, elapsed / duration);
    earned += o.certified;
  }
  return percent(earned, expected);
}

export function evidence(s, projectId, id, period) {
  const through = new Date(
    Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0),
  )
    .toISOString()
    .slice(0, 10);
  const args = [s.c, projectId, id];
  const orders = s.all(
    `SELECT o.*,
 (SELECT sum(i.amount_paise) FROM ctr_work_order_items i WHERE i.work_order_id=o.id AND i.deleted_at IS NULL) AS value,
 coalesce((SELECT sum(i.certified_paise) FROM ctr_work_order_items i WHERE i.work_order_id=o.id AND i.deleted_at IS NULL),0)
 + coalesce((SELECT sum(b.gross_paise) FROM ctr_bills b WHERE b.work_order_id=o.id AND b.deleted_at IS NULL AND b.state='APPROVED' AND b.approved_on<=?),0) AS certified
 FROM ctr_work_orders o WHERE o.company_id=? AND o.project_id=? AND o.subcontractor_id=? AND o.deleted_at IS NULL
 AND o.state IN ('APPROVED','ISSUED','CLOSED') AND (CASE WHEN o.source='OPENING' THEN o.ordered_on ELSE o.approved_on END)<=?
 AND (o.closed_on IS NULL OR o.closed_on>?)`,
    through,
    ...args,
    through,
    through,
  );
  const counts = ctrOption(s, projectId, "ctr.opt.hindrance_days"),
    register = counts ? hindrancesOf(s, projectId, id, through) : null;
  const excludedDays = register?.rows.some((h) => !h.caused)
    ? register.otherMilli / 1000
    : counts
      ? (s.one(
          "SELECT hindrance_days n FROM ctr_site_records WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day<=? AND hindrance_days IS NOT NULL AND deleted_at IS NULL ORDER BY day DESC LIMIT 1",
          ...args,
          through,
        )?.n ?? 0)
      : 0;
  const plan = s.one(
    `SELECT count(*) total,sum(c.done) done FROM plan_commitments c
 JOIN plan_documents w ON w.id=c.weekly_id AND w.state='APPROVED' AND w.deleted_at IS NULL
 WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL AND substr(c.planned_on,1,7)=?
 AND c.recorded_on<=? AND c.activity_id IN (SELECT activity_id FROM ctr_work_order_items WHERE work_order_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL)`,
    s.c,
    projectId,
    period,
    through,
    JSON.stringify(orders.map((o) => o.id)),
  );
  const certified = earnedProgress(orders, through, excludedDays);
  const planned = percent(plan.done, plan.total);
  // Neither evidence source can compensate for falling behind the other.
  const available = [certified, planned].filter((n) => n != null);
  return {
    through,
    excludedDays,
    causedDays: register ? register.causedMilli / 1000 : 0,
    certified,
    planned,
    progress: available.length ? Math.min(...available) : null,
  };
}
export function nextMilestone(s, projectId, orderId, day) {
  return (
    s.one(
      `SELECT a.milestone,a.title,a.finish FROM plan_activities a
 JOIN plan_documents p ON p.id=a.schedule_id AND p.company_id=a.company_id AND p.project_id=a.project_id AND p.deleted_at IS NULL AND p.state='APPROVED'
 JOIN ctr_work_order_items i ON i.activity_id=a.id AND i.company_id=a.company_id AND i.project_id=a.project_id AND i.deleted_at IS NULL
 WHERE a.company_id=? AND a.project_id=? AND i.work_order_id=? AND a.deleted_at IS NULL AND a.finish>=? AND a.milestone IS NOT NULL AND a.milestone<>'' ORDER BY a.finish,a.id LIMIT 1`,
      s.c,
      projectId,
      orderId,
      day,
    ) ?? null
  );
}
