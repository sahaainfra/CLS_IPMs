import { randomUUID } from "node:crypto";
import { check, valid } from "../eng/validators.js";
import { recordChange, stamp } from "./repository.js";

export function designationCounts(db, company, projects) {
  const counts = new Map();
  for (const { code } of projects)
    for (const { job, n } of db
      .prepare(
        "SELECT coalesce(designation_code,'none') AS job,count(*) AS n FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL GROUP BY designation_code",
      )
      .all(company, code))
      counts.set(job, (counts.get(job) || 0) + n);
  return counts;
}
export function history(db, company, id) {
  return db
    .prepare(
      `SELECT d.code AS designationId,d.name AS designation,h.grade,h.level,h.from_date AS fromDate,h.to_date AS toDate,h.reason,h.approved_by AS approvedBy FROM hr_designation_history h JOIN iam_designations d ON d.company_id=h.company_id AND d.id=h.designation_id WHERE h.company_id=? AND h.employee_id=? AND h.deleted_at IS NULL ORDER BY h.from_date DESC,h.created_at DESC`,
    )
    .all(company, id);
}
export function assign(db, actor, employee, code, from, reason) {
  const company = actor.companyId;
  const old = db
    .prepare(
      "SELECT * FROM hr_designation_history WHERE company_id=? AND employee_id=? AND to_date IS NULL AND deleted_at IS NULL",
    )
    .get(company, employee);
  const job = code
    ? db
        .prepare(
          "SELECT id,grade,level FROM iam_designations WHERE company_id=? AND code=? AND deleted_at IS NULL",
        )
        .get(company, code)
    : null;
  check(!code || job, 422, "Invalid designation");
  if (old?.designation_id === job?.id) return;
  check(valid(reason), 422, "Enter a reason");
  if (old) {
    check(from >= old.from_date, 422, "Check effective date");
    db.prepare(
      "UPDATE hr_designation_history SET to_date=?,version=version+1,updated_at=?,updated_by=? WHERE id=?",
    ).run(from, new Date().toISOString(), actor.userId, old.id);
    recordChange(db, actor, "hr_designation_history", old.id, old);
  }
  if (!job) return;
  const id = randomUUID();
  db.prepare(
    "INSERT INTO hr_designation_history(id,company_id,employee_id,designation_id,grade,level,from_date,reason,approved_by,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run(
    id,
    company,
    employee,
    job.id,
    job.grade,
    job.level,
    from,
    reason,
    actor.userId,
    ...stamp(actor),
  );
  recordChange(db, actor, "hr_designation_history", id);
}
export function signoffTitle(db, company, user, project, fallback) {
  const row =
    db
      .prepare(
        `SELECT d.name FROM hr_punch_profiles h JOIN hr_people p ON p.company_id=h.company_id AND p.project_id=h.project_id AND p.code=h.person_code AND p.deleted_at IS NULL LEFT JOIN iam_designations d ON d.company_id=p.company_id AND d.code=p.designation_code AND d.deleted_at IS NULL WHERE h.company_id=? AND h.user_id=? AND h.project_id=? AND h.deleted_at IS NULL`,
      )
      .get(company, user, project ?? null) ??
    db
      .prepare(
        "SELECT d.name FROM iam_profiles p JOIN iam_designations d ON d.id=p.designation_id AND d.company_id=p.company_id AND d.deleted_at IS NULL WHERE p.company_id=? AND p.user_id=? AND p.deleted_at IS NULL",
      )
      .get(company, user);
  return row?.name || fallback;
}
