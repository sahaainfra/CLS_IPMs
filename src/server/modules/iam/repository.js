export function repository(db) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  return {
    get,
    run,
    byLogin: (login) =>
      get(
        "SELECT id FROM iam_users WHERE (login=? OR mobile=?) AND deleted_at IS NULL",
        login,
        login,
      )?.id,
    user: (id) =>
      get("SELECT * FROM iam_users WHERE id=? AND deleted_at IS NULL", id),
    challenge: (id, time) =>
      get(
        "SELECT * FROM iam_challenges WHERE id=? AND deleted_at IS NULL AND expires_at>?",
        id,
        time,
      ),
    device: (id, time) =>
      get(
        "SELECT * FROM iam_devices WHERE id=? AND deleted_at IS NULL AND expires_at>?",
        id,
        time,
      ),
    policy: (company) =>
      get(
        "SELECT * FROM iam_policy WHERE company_id=? AND deleted_at IS NULL",
        company,
      ),
  };
}
