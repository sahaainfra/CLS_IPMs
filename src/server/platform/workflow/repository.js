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
  // One rule decides who may act on a task. It reads the document and its
  // waiting task from a row named d, and the person from a row named u. The
  // place of a step is the project it belongs to, mostly the document's own.
  const covers = `(a.project_id IS NULL OR a.project_id=d.place
   OR (d.wide AND EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=a.company_id AND p.deleted_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=a.company_id AND p.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM iam_assignments b WHERE b.company_id=a.company_id AND b.user_id=a.user_id
      AND b.role_code=a.role_code AND b.project_id=p.code AND b.deleted_at IS NULL))))`;
  const holds = (user) =>
    `EXISTS(SELECT 1 FROM iam_assignments a WHERE a.user_id=${user} AND a.company_id=d.company_id AND a.role_code=d.role
     AND (d.assignee IS NULL OR a.user_id=d.assignee) AND ${covers} AND a.deleted_at IS NULL)`;
  // A project-scoped holder can review company policy only with the role in every project.
  const eligible = `u.company_id=d.company_id AND u.deleted_at IS NULL AND u.id<>d.submitted_by
 AND (${holds("u.id")} OR EXISTS(SELECT 1 FROM wf_delegations g WHERE g.company_id=d.company_id AND g.role=d.role AND g.delegate_id=u.id
   AND (g.doc_type IS NULL OR g.doc_type=d.doc_type) AND (g.instance_id IS NULL OR g.instance_id=d.id) AND (g.place IS NULL OR g.place=d.place) AND g.starts_at<=d.at AND g.ends_at>d.at AND g.deleted_at IS NULL AND ${holds("g.user_id")}))
 AND (NOT EXISTS(SELECT 1 FROM wf_matrix m WHERE m.company_id=d.company_id AND m.role=d.role AND m.project_id=d.place AND m.deleted_at IS NULL)
   OR EXISTS(SELECT 1 FROM wf_matrix m WHERE m.company_id=d.company_id AND m.role=d.role AND m.project_id=d.place AND m.user_id=u.id AND m.deleted_at IS NULL))
 AND EXISTS(SELECT 1 FROM iam_assignments a WHERE a.user_id=u.id AND a.company_id=u.company_id AND ${covers} AND a.deleted_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM wf_history h WHERE h.instance_id=d.id AND h.cycle=d.cycle AND h.created_by=u.id AND h.action IN ('approve','acknowledge'))
 AND NOT EXISTS(SELECT 1 FROM wf_authority_limits l WHERE l.company_id=u.company_id AND l.role=d.role AND l.user_id=u.id AND l.deleted_at IS NULL AND l.max_paise<d.amount)
 AND NOT EXISTS(SELECT 1 FROM hr_covers hc WHERE hc.company_id=u.company_id AND hc.person=u.id AND hc.project_id=d.place AND hc.state='Approved' AND date(d.at,'+330 minutes') BETWEEN hc.start_on AND hc.end_on)`;
  // A step may name several roles, "DIR,PD,CFO". Any one of them decides it,
  // and every role keeps its own matrix, limits and cover.
  // Match candidates with the same delegation, matrix and authority rules
  // as a single approval, including tasks shared by several roles.
  function pageTasks(companyId, ids, at) {
    const rows = all(
      `WITH d AS (
        SELECT w.*, t.seq, t.role AS roles, r.value AS role, t.assignee,
          coalesce(t.place,w.project_id) AS place, ? AS at, 0 AS wide,
          f.steps AS definitions
        FROM wf_instances w
        LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL
        LEFT JOIN wf_definitions f ON f.id=w.definition_id
        LEFT JOIN json_each('["'||replace(t.role,',','","')||'"]') r
        WHERE w.company_id=? AND w.deleted_at IS NULL AND w.id IN (SELECT value FROM json_each(?))
      )
      SELECT d.id,d.doc_type,d.doc_id,d.project_id,d.context,d.seq,d.roles,
        d.maker_name,d.definitions,u.id AS userId,u.name AS userName
      FROM d LEFT JOIN iam_users u ON d.seq>0 AND ${eligible}
      ORDER BY d.id,u.name`,
      at, companyId, JSON.stringify(ids),
    );
    return Map.groupBy(rows, (row) => row.id);
  }
  function candidates(doc, task, at, companyWide = false) {
    if (task.role.includes(",")) {
      const found = new Map();
      for (const role of task.role.split(","))
        for (const user of candidates(doc, { ...task, role }, at, companyWide))
          found.set(user.id, user);
      return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
    }
    return all(
      `WITH d(company_id,doc_type,place,id,cycle,submitted_by,amount,role,assignee,at,wide) AS (SELECT ?,?,?,?,?,?,?,?,?,?,?)
 SELECT u.id,u.name FROM d JOIN iam_users u ON ${eligible} ORDER BY u.name`,
      doc.company_id,
      // A page that asks before the paper is sent gives no kind.
      doc.doc_type ?? null,
      task.place ?? doc.project_id,
      doc.id,
      doc.cycle,
      doc.submitted_by,
      doc.amount,
      task.role,
      task.assignee ?? null,
      at,
      Number(companyWide),
    );
  }
  // The one role that lets this person decide the task.
  const actingRole = (doc, task, at, userId, companyWide) =>
    !task.role.includes(",")
      ? task.role
      : (task.role
          .split(",")
          .find((role) =>
            candidates(doc, { ...task, role }, at, companyWide).some(
              (u) => u.id === userId,
            ),
          ) ?? task.role);
  // The documents of one person's list, already filtered and sorted.
  // `wide` names the document types reviewed for the whole company.
  function inbox(actor, { status, projectId, search, sort }, at, wide) {
    const waiting = status === "waiting",
      where = ["w.company_id=?", "w.deleted_at IS NULL"],
      args = [actor.companyId];
    const add = (sql, ...values) => {
      where.push(sql);
      args.push(...values);
    };
    if (projectId)
      add("w.project_id=? OR t.place=?", projectId, projectId);
    if (search)
      add(
        "instr(lower(w.doc_no||' '||w.project_id||' '||w.doc_type),?)>0",
        search,
      );
    if (waiting)
      add(
        `w.status='SUBMITTED' AND t.seq>0
 AND NOT EXISTS(SELECT 1 FROM wf_queries q WHERE q.task_id=t.id AND q.answer IS NULL)
 AND NOT ((w.doc_type GLOB 'BUD_*' OR w.doc_type GLOB 'PLAN_*')
   AND EXISTS(SELECT 1 FROM json_each(w.context,'$.budgetCarry') c WHERE json_extract(c.value,'$.userId')=?))`,
        actor.userId,
      );
    else if (status === "sent-back")
      add("w.status='RETURNED' AND w.submitted_by=?", actor.userId);
    else
      add(
        `w.status IN ('APPROVED','WITHDRAWN','REJECTED')
 AND EXISTS(SELECT 1 FROM wf_history h WHERE h.instance_id=w.id AND h.created_by=?)`,
        actor.userId,
      );
    const order =
      sort === "asc" ? "updated_at,id DESC" : "updated_at DESC,id";
    const rows = all(
      `SELECT d.* FROM (SELECT w.*,t.id taskId,t.seq,${waiting ? "r.value role" : "t.role"},t.assignee,t.due_by,t.created_at taskAt,coalesce(t.place,w.project_id) place,? at,
 w.doc_type IN (SELECT value FROM json_each(?)) wide
 FROM wf_instances w LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL
 ${waiting ? `JOIN json_each('["'||replace(t.role,',','","')||'"]') r` : ""}
 WHERE ${where.map((x) => "(" + x + ")").join(" AND ")}) d
 ${waiting ? "JOIN iam_users u ON u.id=? AND " + eligible : ""}
 ORDER BY d.${order.replace(",", ",d.")}`,
      at,
      JSON.stringify(wide),
      ...args,
      ...(waiting ? [actor.userId] : []),
    );
    const seen = new Set();
    return rows.filter((d) => !seen.has(d.id) && seen.add(d.id));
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
    pageTasks,
    actingRole,
    inbox,
  };
}
