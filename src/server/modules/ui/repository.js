import { approvalHomeRows } from "../../platform/workflow/service.js";
import { photoHomeRows } from "../core/files/service.js";
export function assignedItems(db, actor, code) {
  return db
    .prepare(
      `SELECT id,project_id AS project,module,kind,title,detail,due,link,permission,updated_at AS updatedAt,completed_at FROM ui_work_items
 WHERE company_id=? AND user_id=? AND project_id=? AND deleted_at IS NULL`,
    )
    .all(actor.companyId, actor.userId, code);
}
// Only primary keys already authorised by the source services reach the
// aggregate. Combine all tiles in one indexed query per batch.
export function summarize(db, company, work, today, asOf) {
  const counts = { all: 0, late: 0, waiting: 0, done: 0, photos: 0 };
  const byProject = Object.create(null),
    byModule = Object.create(null);
  for (let start = 0; start < work.length; start += 500) {
    const batch = work.slice(start, start + 500);
    const groups = db
      .prepare(
        `WITH visible(id,module,kind) AS (
 VALUES ${batch.map(() => "(?,?,?)").join(",")}), scoped AS (
 SELECT i.project_id AS project,i.module,i.kind,
 CASE WHEN i.completed_at IS NOT NULL THEN 1 ELSE 0 END AS done,
 CASE WHEN i.completed_at IS NULL AND i.due<? THEN 1 ELSE 0 END AS late
 FROM visible v JOIN ui_work_items i ON i.id=v.id
 WHERE v.kind IN ('expiry','cost','task') AND i.company_id=? AND i.deleted_at IS NULL
 UNION ALL ${approvalHomeRows}
 UNION ALL ${photoHomeRows}
 )
 SELECT project,module,COUNT(*) AS total,SUM(late) AS late,SUM(done) AS done,
 SUM(CASE WHEN kind='photo' THEN 1 ELSE 0 END) AS photos
 FROM scoped GROUP BY project,module`,
      )
      .all(
        ...batch.flatMap((r) => [r.id, r.module, r.kind]),
        today,
        company,
        asOf,
        company,
        company,
      );
    for (const g of groups) {
      counts.all += g.total;
      counts.done += g.done;
      counts.late += g.late;
      counts.photos += g.photos;
      for (const target of [
        (byProject[g.project] ??= { open: 0, late: 0 }),
        (byModule[g.module] ??= { open: 0, late: 0 }),
      ]) {
        target.open += g.total - g.done;
        target.late += g.late;
      }
    }
  }
  counts.waiting = counts.all - counts.done - counts.late;
  return { counts, byProject, byModule };
}
