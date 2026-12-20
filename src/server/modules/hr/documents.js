import { check, valid } from "../eng/validators.js";
import { transaction } from "../../platform/db/index.js";
import { can } from "../../platform/authz/index.js";
import { guard, scope, view } from "./staff.js";
import { recordChange, proofStatus, licenceId } from "./repository.js";
import { parseQuery, date } from "./validators.js";
import { validProject } from "../../../shared/numbering.js";
export const verifyRight = "hr.document.verify";
export function verifyDocument(deps, actor, code, id, b) {
  guard(deps, actor, verifyRight);
  const { db } = deps;
  check(
    validProject(b?.projectId) &&
      valid(code) &&
      valid(id) &&
      ["VERIFIED", "REJECTED"].includes(b.state),
    422,
    "Check document and decision",
  );
  scope(db, actor, b.projectId, verifyRight);
  return transaction(db, () => {
    const row = db
      .prepare(
        `SELECT d.* FROM hr_employee_documents d JOIN hr_people p ON p.id=d.employee_id AND p.company_id=d.company_id WHERE d.company_id=? AND p.project_id=? AND p.code=? AND (d.id=? OR d.file_id=?) AND p.deleted_at IS NULL AND d.deleted_at IS NULL`,
      )
      .get(actor.companyId, b.projectId, code, id, id);
    check(row, 404, "Document not found");
    check(row.created_by !== actor.userId, 403, "A second person must verify");
    check(row.check_state === "PRESENT", 409, "Already reviewed");
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE hr_employee_documents SET check_state=?,verified_at=?,verified_by=?,updated_at=?,updated_by=?,version=version+1 WHERE id=?",
    ).run(b.state, now, actor.userId, now, actor.userId, row.id);
    proofStatus(
      db,
      actor,
      row.employee_id,
      row.kind,
      "Pending",
      b.state === "VERIFIED" ? "Verified" : "Missing",
    );
    recordChange(db, actor, "hr_employee_documents", row.id, row);
    return { id: row.id, state: b.state };
  });
}
export function expiryRows(db, company, project, day, days, workers) {
  const until = new Date(Date.parse(day) + days * 86400000)
    .toISOString()
    .slice(0, 10);
  return db
    .prepare(
      `SELECT e.id AS expiryId,e.category,e.document_name AS document,e.expires_on AS expires,coalesce(p.name,e.contractor) AS name,e.person_code AS person,e.project_id AS project
 FROM hr_expiries e LEFT JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code AND p.deleted_at IS NULL
 WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL AND e.expires_on<=? AND (p.id IS NOT NULL OR e.category='contractor')
 UNION ALL SELECT d.id,CASE WHEN p.kind='Staff' THEN 'staff' ELSE 'worker' END,d.kind,d.valid_to,p.name,p.code,p.project_id FROM hr_employee_documents d JOIN hr_people p ON p.id=d.employee_id AND p.company_id=d.company_id WHERE p.company_id=? AND p.project_id=? AND d.valid_to<=? AND d.check_state<>'REJECTED' AND d.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY expires,expiryId`,
    )
    .all(company, project, until, company, project, until)
    .filter((a) => workers || !["contractor", "worker"].includes(a.category))
    .map((a) => ({
      ...a,
      expiryId: licenceId(a.expiryId),
      state:
        a.expires < day
          ? "Expired"
          : a.category === "contractor"
            ? "Expiring"
            : "Due",
    }));
}
export function readExpiry(deps, actor, action, q) {
  guard(deps, actor, view);
  const { projectId } = parseQuery({
    ...q,
    projectId: q.projectId === "" ? "all" : q.projectId,
  });
  const days = q.days ?? "30";
  check(
    typeof days === "string" && /^\d{1,3}$/.test(days) && +days <= 365,
    422,
    "Check days",
  );
  const asOf = new Date((deps.clock ?? Date.now)()).toLocaleDateString(
    "en-CA",
    { timeZone: "Asia/Kolkata" },
  );
  check(date(asOf));
  const rows = scope(deps.db, actor, projectId, view).flatMap(({ code }) =>
    expiryRows(
      deps.db,
      actor.companyId,
      code,
      asOf,
      +days,
      can(actor, "hr.worker.view", { projectId: code }),
    ),
  );
  return { data: { rows, asOf, days: +days } };
}
