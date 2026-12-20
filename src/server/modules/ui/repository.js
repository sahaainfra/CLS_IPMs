import { approvalHomeRows } from "../../platform/workflow/service.js";
import { photoHomeRows } from "../core/files/service.js";
export function assignment(db, item, day) {
  const row = db
    .prepare(
      "SELECT h.person,h.substitute,h.notes,h.id FROM hr_covers h JOIN hr_cover_items i ON h.id=i.cover_id AND h.company_id=i.company_id WHERE h.company_id=? AND i.item_id=? AND h.person=? AND h.state='Approved' AND ? BETWEEN h.start_on AND h.end_on",
    )
    .get(item.company_id, item.id, item.user_id, day);
  const state = JSON.parse(
    db
      .prepare(
        "SELECT details FROM ui_agentic_state WHERE company_id=? AND item_id=?",
      )
      .get(item.company_id, item.id)?.details ?? "{}",
  );
  const name = (id) =>
    db
      .prepare("SELECT name FROM iam_users WHERE id=? AND company_id=?")
      .get(id, item.company_id)?.name;
  const target =
    row?.substitute ?? (state.until >= day ? state.delegate : null);
  const history = db
    .prepare(
      "SELECT remark,created_by,created_at FROM ui_agentic_history WHERE company_id=? AND item_id=? AND action IN ('delegate','reassign') ORDER BY created_at DESC LIMIT 1",
    )
    .get(item.company_id, item.id);
  return {
    ownerId: target || item.user_id,
    assignedBy: name(history?.created_by || item.created_by),
    why: history?.remark ?? item.detail,
    newItem:
      Date.parse(day) - Date.parse(history?.created_at || item.created_at) <
      604800000,
    ...(row
      ? {
          covering: name(row.person),
          coveredBy: name(row.substitute),
          note: JSON.parse(row.notes)[item.id],
        }
      : {}),
  };
}
export function assignedItems(db, actor, code, day) {
  return db
    .prepare(
      `SELECT company_id,user_id,created_by,created_at,id,project_id AS project,module,kind,title,detail,due,link,permission,updated_at AS updatedAt,completed_at FROM ui_work_items
 WHERE company_id=? AND project_id=? AND deleted_at IS NULL`,
    )
    .all(actor.companyId, code)
    .flatMap((item) => {
      const info = assignment(db, item, day);
      if (info.ownerId !== actor.userId) return [];
      const { company_id, user_id, created_by, created_at, ...fields } = item;
      return [
        {
          ...fields,
          ...info,
          detail: info.covering
            ? "Covering for " +
              info.covering +
              " · " +
              (info.note || item.detail)
            : item.detail,
        },
      ];
    });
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
