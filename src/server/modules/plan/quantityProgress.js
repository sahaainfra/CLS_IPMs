// The progress of an activity from quantities that were done and approved. A
// quantity counts once: it stands in plan_quantity_progress under the record that
// it came from, and a second try finds it there. What the activity had before its
// first quantity is kept as its opening.
import { on } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import "../site/events.js";
import { store } from "../updates/store.js";
const table = "plan_quantity_progress";
// The activity of the schedule in force: a revised schedule has its own rows with
// the same codes.
function activityInForce(s, projectId, id) {
  const named = s.find("plan_activities", id);
  if (!named || named.project_id !== projectId) return null;
  return (
    s.one(
      `SELECT a.* FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id AND d.state='APPROVED' AND d.deleted_at IS NULL
       WHERE a.company_id=? AND a.project_id=? AND a.code=? AND a.deleted_at IS NULL ORDER BY a.id=? DESC,d.created_at DESC LIMIT 1`,
      s.c,
      projectId,
      named.code,
      id,
    ) ?? named
  );
}
export function takeQuantity(
  s,
  { projectId, activityId, day, source, sourceId, documentNo, quantityMilli, unit },
) {
  const activity = activityInForce(s, projectId, activityId);
  if (
    !activity ||
    s.one(
      `SELECT 1 FROM ${table} WHERE company_id=? AND source=? AND source_id=?`,
      s.c,
      source,
      sourceId,
    )
  )
    return false;
  const measured = activity.quantity_milli && activity.unit === unit,
    row = { project_id: projectId, activity_id: activity.id, day };
  if (
    measured &&
    activity.progress_bp > 0 &&
    !s.one(
      `SELECT 1 FROM ${table} WHERE company_id=? AND activity_id=? AND unit=?`,
      s.c,
      activity.id,
      unit,
    )
  )
    s.save(table, {
      ...row,
      source: "OPENING",
      source_id: activity.id,
      quantity_milli: Math.round(
        (activity.quantity_milli * activity.progress_bp) / 10000,
      ),
      unit,
    });
  s.save(table, {
    ...row,
    source,
    source_id: sourceId,
    document_no: documentNo ?? null,
    quantity_milli: quantityMilli,
    unit,
  });
  // An activity without a quantity, or in another unit, keeps the progress that
  // Planning gave it: a part of it cannot be worked out.
  if (!measured) return true;
  const done = s.one(
      `SELECT sum(quantity_milli) n FROM ${table} WHERE company_id=? AND activity_id=? AND unit=? AND deleted_at IS NULL`,
      s.c,
      activity.id,
      unit,
    ).n,
    progress_bp = Math.min(
      10000,
      Math.round((done * 10000) / activity.quantity_milli),
    );
  if (progress_bp !== activity.progress_bp)
    s.save("plan_activities", { progress_bp }, activity);
  return true;
}
function takeItems(p, actor, deps) {
  if (!isEnabled(deps.db, "ff.plan.p1304", deps.config.mode, actor.companyId))
    return;
  const s = store(deps, actor);
  for (const x of p.items ?? [])
    takeQuantity(s, {
      projectId: p.projectId,
      activityId: x.activityId,
      day: p.day,
      source: "DAILY",
      sourceId: x.rowId,
      documentNo: p.docNo,
      quantityMilli: x.quantityMilli,
      unit: x.unit,
    });
}
// A row whose hold point is open comes later, with the second event.
on("site.dailymeasure.approved", takeItems);
on("site.dailymeasure.counted", takeItems);
