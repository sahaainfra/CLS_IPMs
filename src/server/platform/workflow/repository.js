import { randomUUID } from "node:crypto";
export function repository(db) {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  // Table and column names come only from the service's fixed record layouts.
  function insert(table, actor, at, fields) {
    const row = {
      id: randomUUID(),
      company_id: actor.companyId,
      created_at: at,
      updated_at: at,
      created_by: actor.userId,
      updated_by: actor.userId,
      ...fields,
    };
    run(
      "INSERT INTO wf_" +
        table +
        " (" +
        Object.keys(row).join() +
        ") VALUES (" +
        Object.keys(row)
          .map(() => "?")
          .join() +
        ")",
      ...Object.values(row),
    );
    return row;
  }
  const instance = (id) =>
    one("SELECT * FROM wf_instances WHERE id=? AND deleted_at IS NULL", id);
  const current = (id) =>
    one(
      "SELECT * FROM wf_tasks WHERE instance_id=? AND action IS NULL AND deleted_at IS NULL",
      id,
    );
  const history = (id) =>
    all(
      'SELECT cycle,seq,action,comment AS remark,actor_name AS "by",role,created_at AS at,created_by AS "userId" FROM wf_history WHERE instance_id=? ORDER BY ordinal',
      id,
    );
  const steps = (id) =>
    JSON.parse(one("SELECT steps FROM wf_definitions WHERE id=?", id).steps);
  function candidates(doc, task, at, companyWide = false) {
    const {
      company_id: c,
      project_id: p,
      amount,
      id,
      cycle,
      submitted_by,
    } = doc;
    // A project-scoped holder can review company policy only with the role in every project.
    const coverage = companyWide
      ? ` OR (EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=a.company_id AND p.deleted_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=a.company_id AND p.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM iam_assignments b WHERE b.company_id=a.company_id AND b.user_id=a.user_id
      AND b.role_code=a.role_code AND b.project_id=p.code AND b.deleted_at IS NULL)))`
      : "";
    return all(
      `WITH holders AS (
 SELECT user_id FROM iam_assignments a WHERE company_id=? AND role_code=? AND (? IS NULL OR user_id=?) AND (project_id IS NULL OR project_id=?${coverage}) AND deleted_at IS NULL
 ), eligible AS (
 SELECT user_id FROM holders UNION SELECT delegate_id FROM wf_delegations WHERE company_id=? AND role=? AND (instance_id IS NULL OR instance_id=?) AND user_id IN (SELECT user_id FROM holders) AND starts_at<=? AND ends_at>? AND deleted_at IS NULL
 ), matrix AS (SELECT user_id FROM wf_matrix WHERE company_id=? AND role=? AND project_id=? AND deleted_at IS NULL)
 SELECT u.id,u.name FROM iam_users u JOIN eligible e ON e.user_id=u.id
 WHERE u.company_id=? AND u.deleted_at IS NULL AND u.id<>?
 AND (NOT EXISTS(SELECT 1 FROM matrix) OR u.id IN (SELECT user_id FROM matrix))
 AND EXISTS(SELECT 1 FROM iam_assignments a WHERE a.user_id=u.id AND a.company_id=u.company_id AND (a.project_id IS NULL OR a.project_id=?${coverage}) AND a.deleted_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM wf_history h WHERE h.instance_id=? AND h.cycle=? AND h.created_by=u.id AND h.action IN ('approve','acknowledge'))
 AND NOT EXISTS(SELECT 1 FROM wf_authority_limits l WHERE l.company_id=u.company_id AND l.role=? AND l.user_id=u.id AND l.deleted_at IS NULL AND l.max_paise<?)
 AND NOT EXISTS(SELECT 1 FROM hr_covers hc WHERE hc.company_id=u.company_id AND hc.person=u.id AND hc.project_id=? AND hc.state='Approved' AND date(?,'+330 minutes') BETWEEN hc.start_on AND hc.end_on)
 ORDER BY u.name`,
      c,
      task.role,
      task.assignee ?? null, task.assignee ?? null,
      p,
      c,
      task.role,
      id,
      at,
      at,
      c,
      task.role,
      p,
      c,
      submitted_by,
      p,
      id,
      cycle,
      task.role,
      amount,
      p,
      at,
    );
  }
  return {
    one,
    all,
    run,
    insert,
    instance,
    current,
    history,
    steps,
    candidates,
  };
}
