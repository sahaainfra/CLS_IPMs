import { date } from "./validators.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";

export const stamp = ({ userId }) => {
  const now = new Date().toISOString();
  return [now, userId, now, userId];
};
export function recordChange(db, actor, table, id, before = null) {
  const after = db
    .prepare("SELECT * FROM " + table + " WHERE company_id=? AND id=?")
    .get(actor.companyId, id);
  writeAudit(db, actor.companyId, table, id, before, after, actor.userId);
}
export function insertProfile(
  db,
  actor,
  id,
  docs = {},
  key = null,
  input = null,
) {
  const result = db
    .prepare(
      `INSERT INTO hr_employee_profiles
 (id,company_id,joined_on,address_proof,photo,bank_account,request_key,creation_input,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
    )
    .run(
      id,
      actor.companyId,
      input?.joined || null,
      docs["Address proof"] ?? "Missing",
      docs.Photo ?? "Missing",
      docs["Bank account"] ?? "Missing",
      key,
      input ? JSON.stringify(input) : null,
      ...stamp(actor),
    );
  if (result.changes) recordChange(db, actor, "hr_employee_profiles", id);
}
export function insertRequisition(db, actor, id, input, key = null) {
  check(
    Number.isSafeInteger(input.positions * 1000) &&
      input.positions > 0 &&
      Number.isInteger(input.positions),
  );
  const result = db
    .prepare(
      `INSERT INTO hr_requisitions
 (id,company_id,positions_milli,urgent,justification,request_key,creation_input,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
    )
    .run(
      id,
      actor.companyId,
      input.positions * 1000,
      Number(input.urgent),
      input.justification,
      key,
      key ? JSON.stringify(input) : null,
      ...stamp(actor),
    );
  if (result.changes) recordChange(db, actor, "hr_requisitions", id);
}
export function employeeFiles({ db, config }) {
  return (actor, id) => {
    const row = db
      .prepare(
        "SELECT project_id AS projectId,kind FROM hr_people WHERE id=? AND company_id=? AND deleted_at IS NULL",
      )
      .get(id, actor.companyId);
    if (!row || !isEnabled(db, "ff.hr.p0701", config.mode, actor.companyId))
      return null;
    const { projectId } = row;
    const hr=can(actor,"hr.employee.create",{projectId});
    const payroll=can(actor,"pay.payroll.create",{projectId}) && isEnabled(db,"ff.pay.p0801",config.mode,actor.companyId);
    return {
      projectId,
      canView: can(
        actor,
        row.kind === "Staff" ? "hr.employee.view" : "hr.worker.view",
        { projectId },
      ),
      canAttach:
        (row.kind === "Staff" || can(actor, "hr.worker.view", { projectId })) &&
        (hr||payroll),
      attachmentKinds:hr?null:["BANK_PROOF"],
      canRemove: false,
      purpose: "ID_PROOF",
      onAttach(kind, link, input) {
        const end = input.validTo || null;
        const suffix=input.bankLast4||null;
        check(!suffix||(kind==="BANK_PROOF" && typeof suffix==="string" && /^\d{4}$/.test(suffix)),422,"Check last four digits");
        check(end === null || date(end), 422, "Invalid expiry date");
        proofStatus(db, actor, id, kind, "Missing", "Pending");
        db.prepare(
          "INSERT INTO hr_employee_documents(id,company_id,employee_id,kind,file_id,valid_to,bank_last4,check_state,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,'PRESENT',?,?,?,?)",
        ).run(
          link.id,
          actor.companyId,
          id,
          kind,
          link.file_id,
          end,suffix,
          ...stamp(actor),
        );
        recordChange(db, actor, "hr_employee_documents", link.id);
      },
    };
  };
}
export function proofStatus(db, actor, id, kind, expected, next) {
  const fields = new Map([
    ["ID proof", "id_proof"],
    ["Address proof", "address_proof"],
    ["Photo", "photo"],
    ["Bank account", "bank_account"],
    ["BANK_PROOF","bank_account"],
  ]);
  const column = fields.get(kind);
  check(column, 422, "Unknown proof");
  const table = column === "id_proof" ? "hr_people" : "hr_employee_profiles";
  const before = db
    .prepare(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND id=? AND deleted_at IS NULL",
    )
    .get(actor.companyId, id);
  check(before?.[column] === expected, 409, "Proof already supplied");
  db.prepare(
    "UPDATE " +
      table +
      " SET " +
      column +
      "=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
  ).run(next, new Date().toISOString(), actor.userId, id, actor.companyId);
  recordChange(db, actor, table, id, before);
}
export function people(db, company, project, includeWorkers, code) {
  const rows = db
    .prepare(
      `SELECT p.code AS id,p.id AS recordId,p.name,p.kind,p.project_id AS project,p.designation_code AS designationId,p.trade,p.gang,p.version,
 d.name AS designation,d.grade,d.level,h.joined_on AS joined,p.id_proof,h.address_proof,h.photo,h.bank_account,
 a.present,EXISTS(SELECT 1 FROM hr_staff_pay j WHERE j.company_id=p.company_id AND j.person_id=p.id AND j.kind='JOINING' AND j.deleted_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM hr_staff_pay j WHERE j.company_id=p.company_id AND j.person_id=p.id AND j.kind='JOINING' AND j.state='APPROVED' AND j.deleted_at IS NULL) AS waiting
 FROM hr_people p
 LEFT JOIN iam_designations d ON d.company_id=p.company_id AND d.code=p.designation_code AND d.deleted_at IS NULL
 LEFT JOIN hr_employee_profiles h ON h.id=p.id AND h.company_id=p.company_id AND h.deleted_at IS NULL
 LEFT JOIN hr_attendance a ON a.company_id=p.company_id AND a.project_id=p.project_id AND a.person_code=p.code AND a.deleted_at IS NULL
 AND a.work_day=(SELECT max(work_day) FROM hr_attendance WHERE company_id=? AND project_id=? AND deleted_at IS NULL)
 WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL AND (p.kind='Staff' OR ?=1)
 AND (?='' OR p.code=?) ORDER BY p.code`,
    )
    .all(
      company,
      project,
      company,
      project,
      Number(includeWorkers),
      code,
      code,
    );
  return rows.map(({ id_proof, address_proof, photo, bank_account, waiting, ...r }) => ({
    ...r,
    ...(waiting ? { waiting: true } : {}),
    docs: {
      "ID proof": id_proof,
      "Address proof": address_proof,
      Photo: photo,
      "Bank account": bank_account,
    },
  }));
}
export const licenceId = (id) => Buffer.from(id).toString("base64url");
