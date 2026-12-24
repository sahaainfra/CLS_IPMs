import { check } from "../eng/validators.js";
export function periodState(db, args, month) {
  return (
    db
      .prepare(
        "SELECT locked,version FROM hr_period_events WHERE company_id=? AND project_id=? AND period=? AND deleted_at IS NULL ORDER BY version DESC LIMIT 1",
      )
      .get(...args, month) ?? { locked: 0, version: 0 }
  );
}
export function requireOpen(db, args, start, end = start) {
  const closed = db
    .prepare(
      `SELECT 1 FROM hr_period_events e WHERE e.company_id=? AND e.project_id=? AND e.period BETWEEN ? AND ? AND e.deleted_at IS NULL AND e.locked=1 AND e.version=(SELECT max(v.version) FROM hr_period_events v WHERE v.company_id=e.company_id AND v.project_id=e.project_id AND v.period=e.period AND v.deleted_at IS NULL)`,
    )
    .get(...args, start.slice(0, 7), end.slice(0, 7));
  check(!closed, 409, "Period locked");
}
// Include leave work issued before the application editor without copying its rows.
export const requestSource = `(
 SELECT id,id AS doc_id,company_id,project_id,kind,number,person_code,start_on,end_on,reason,corrected_in,corrected_out,hours_milli,leave_type,counted_on,version,updated_at,deleted_at FROM hr_requests
 UNION ALL
 SELECT code,id,company_id,project_id,kind,number,subject_code,start_on,end_on,reference,NULL,NULL,NULL,title,NULL,version,updated_at,deleted_at
 FROM hr_work h WHERE h.kind='leave' AND NOT EXISTS(SELECT 1 FROM hr_requests x WHERE x.id=h.id)
)`;
export function approvedEntries(db, args, from, to) {
  return db
    .prepare(
      `SELECT r.person_code AS person,r.start_on AS day,r.end_on AS until,r.kind,r.corrected_in AS arrival,r.corrected_out AS departure,r.hours_milli AS hoursMilli
 FROM ${requestSource} r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=CASE WHEN r.kind='leave' THEN 'HR_WORK' ELSE 'HR_REQUEST' END AND w.doc_id=r.doc_id AND w.status='APPROVED' AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.start_on<=? AND r.end_on>=? AND r.deleted_at IS NULL`,
    )
    .all(...args, to, from);
}

// A submitted close freezes its inputs through the review cycle.
export function requireLeaveOpen(db, args, from, to) {
  const closed = db
    .prepare(
      `SELECT 1 FROM hr_leave_closures c JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_id=c.id AND w.doc_type='HR_LEAVE_CLOSE' AND w.deleted_at IS NULL
 WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL AND c.leave_year BETWEEN ? AND ? AND w.status IN ('SUBMITTED','RETURNED','APPROVED')`,
    )
    .get(...args, from, to);
  check(!closed, 409, "Leave year frozen");
}
