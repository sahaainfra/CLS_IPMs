// The history of a record, read from the audit log: who did what, in which role,
// when, and on the web or on a phone. Nothing is written for it.
//
// parts: [{ entity, ids, tell }]. tell(after, before) gives { what, values, note }
// for a change that people want to read, or null. `what` is a sentence of the
// word list.
export function recordHistory(g, parts) {
  const roles = new Map(),
    roleOf = (id) => {
      if (!roles.has(id)) roles.set(id, g.s.person(id)?.designation ?? null);
      return roles.get(id);
    };
  return parts
    .flatMap(({ entity, ids, tell }) =>
      g.s
        .all(
          `SELECT a.rowid AS place,a.id,a.before_json,a.after_json,a.channel,a.created_by,u.name FROM core_audit a LEFT JOIN iam_users u ON u.id=a.created_by AND u.company_id=a.company_id
           WHERE a.company_id=? AND a.entity=? AND a.record_id IN (SELECT value FROM json_each(?)) ORDER BY a.created_at,a.rowid`,
          g.s.c,
          entity,
          JSON.stringify(ids),
        )
        .map((a) => {
          const after = JSON.parse(a.after_json),
            // A file that was hung on the record has its own line in the log.
            said = after?.updated_at && tell(after, JSON.parse(a.before_json));
          return (
            said && {
              place: a.place,
              id: a.id,
              at: after.updated_at,
              by: a.name,
              role: a.name ? roleOf(a.created_by) : null,
              channel: a.channel,
              values: {},
              note: null,
              ...said,
            }
          );
        })
        .filter(Boolean),
    )
    // What one save did has one time: the log keeps the order.
    .sort((a, b) => a.at.localeCompare(b.at) || a.place - b.place)
    .map(({ place: _, ...x }) => x);
}
// The words of the record thread stand in the history too.
export const commentPart = (g, entityType, id) => ({
  entity: "ui_record_comments",
  ids: g.s
    .all(
      "SELECT id FROM ui_record_comments WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL",
      g.s.c,
      entityType,
      id,
    )
    .map((x) => x.id),
  tell: (after, before) => (before ? null : { what: "Comment", note: after.body }),
});
