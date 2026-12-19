export function register(deps, actor, projectId) {
  const { db } = deps,
    scope = [actor.companyId, projectId];
  const asOf = db
    .prepare(
      "SELECT max(work_day) AS day FROM hr_attendance WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    )
    .get(...scope).day;
  const totals = db
    .prepare(
      `SELECT count(*) AS staffAndWorkers, count(CASE WHEN a.present=1 THEN 1 END) AS presentToday,
 count(CASE WHEN p.id_proof='Missing' THEN 1 END) AS missingProofs,
 count(CASE WHEN p.kind='Staff' AND p.designation_code IS NULL THEN 1 END) AS withoutDesignation
 FROM hr_people p LEFT JOIN hr_attendance a ON a.company_id=p.company_id AND a.project_id=p.project_id AND a.person_code=p.code AND a.work_day=? AND a.deleted_at IS NULL
 WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL`,
    )
    .get(asOf, ...scope);
  const rows = db
    .prepare(
      `SELECT r.id AS docId,r.version,h.urgent,h.positions_milli AS positionsMilli,h.justification,r.code,r.number,r.kind,r.title,r.reference,r.due_on AS due,r.owner_code AS ownerCode,p.name AS owner,d.name AS designation,
 r.subject_code AS subject,r.start_on AS start,r.end_on AS end,r.quantity_milli AS quantityMilli,CASE WHEN r.kind='hiring' THEN (SELECT count(*) FROM hr_candidates c WHERE c.requisition_id=r.id AND c.deleted_at IS NULL) ELSE r.candidate_count END AS candidates,
 w.id AS instanceId,w.status AS approval,
 CASE WHEN w.status='APPROVED' THEN 'Done' WHEN w.status='RETURNED' THEN 'Returned'
 WHEN w.status='WITHDRAWN' THEN 'Withdrawn' WHEN w.status='REJECTED' THEN 'Rejected'
 WHEN t.role='PM' THEN 'Manager' WHEN t.role='HRMGR' THEN 'HR' ELSE 'Request' END AS step
 FROM hr_work r JOIN hr_people p ON p.company_id=r.company_id AND p.project_id=r.project_id AND p.code=r.owner_code
 LEFT JOIN iam_designations d ON d.company_id=p.company_id AND d.code=p.designation_code
 LEFT JOIN hr_requisitions h ON h.company_id=r.company_id AND h.id=r.id AND h.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WORK' AND w.doc_id=r.id AND w.deleted_at IS NULL
 LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL ORDER BY r.code`,
    )
    .all(...scope);
  for (const r of rows) {
    r.state = r.step;
    if (r.step === "Manager")
      r.state = r.kind === "designation" ? "Fix needed" : "Needs approval";
    if (r.step === "HR") r.state = "HR check";
    if (r.step === "Request" && r.kind === "proof") r.state = "Photo needed";
    if (r.step === "Request" && r.kind === "hiring" && !r.candidates)
      r.state = "No candidates yet";
  }
  return { projectId, asOf, totals, rows };
}
