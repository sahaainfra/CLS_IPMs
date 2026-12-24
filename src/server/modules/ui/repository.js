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
// Counts of the rows that the source services already authorised.
export function summarize(work) {
  const counts = { all: 0, late: 0, waiting: 0, done: 0, photos: 0 };
  const byProject = Object.create(null),
    byModule = Object.create(null);
  for (const r of work) {
    counts.all++;
    counts.done += Number(r.done);
    counts.late += Number(r.late);
    counts.photos += Number(r.kind === "photo");
    for (const target of [
      (byProject[r.project] ??= { open: 0, late: 0 }),
      (byModule[r.module] ??= { open: 0, late: 0 }),
    ]) {
      target.open += Number(!r.done);
      target.late += Number(r.late);
    }
  }
  counts.waiting = counts.all - counts.done - counts.late;
  return { counts, byProject, byModule };
}
