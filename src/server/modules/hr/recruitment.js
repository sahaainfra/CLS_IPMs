import { randomUUID } from "node:crypto";
import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { transaction } from "../../platform/db/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { guard, scope, paginate, view } from "./staff.js";
import { date, parseQuery } from "./validators.js";
import { recordChange, stamp } from "./repository.js";

export const recruit = "hr.recruitment.manage";
const stages = ["Screening", "Interview", "Selected", "Declined"];
export function readRecruitment(deps, actor, action, query, id) {
  guard(deps, actor, view);
  const { db } = deps,
    company = actor.companyId;
  const params = parseQuery(query);
  const projects = scope(db, actor, params.projectId, view);
  const editable = projects
    .filter((p) => can(actor, recruit, { projectId: p.code }))
    .map((p) => p.code);
  const offer = action.startsWith("offer");
  const choices = [],
    rows = [];
  for (const { code, name } of projects) {
    const args = [company, code];
    if (editable.includes(code)) {
      const sql = offer
        ? `SELECT c.id,c.name,c.designation FROM hr_candidates c WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL AND c.stage!='Declined' AND NOT EXISTS (SELECT 1 FROM hr_offers o WHERE o.candidate_id=c.id) ORDER BY c.name`
        : "SELECT code AS id,title AS name FROM hr_work WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND kind='hiring' ORDER BY title";
      choices.push(
        ...db
          .prepare(sql)
          .all(...args)
          .map((r) => ({ ...r, project: code })),
      );
    }
    const sql = offer
      ? `SELECT o.id,o.version,c.id AS candidateId,c.name,c.designation,o.annual_pay_paise AS payPaise,o.joining_on AS joining,
 w.id AS instanceId,coalesce(w.status,'DRAFT') AS stage FROM hr_offers o
 JOIN hr_candidates c ON c.id=o.candidate_id AND c.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=o.company_id AND w.doc_type='HR_OFFER' AND w.doc_id=o.id AND w.deleted_at IS NULL
 WHERE o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL ORDER BY o.created_at,o.id`
      : `SELECT c.id,c.version,c.name,c.designation,c.stage,c.experience_milli AS experienceMilli,r.code AS requisition,o.id AS offerId,w.id AS instanceId
 FROM hr_candidates c LEFT JOIN hr_work r ON r.id=c.requisition_id
 LEFT JOIN hr_offers o ON o.candidate_id=c.id AND o.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_type='HR_OFFER' AND w.doc_id=o.id AND w.deleted_at IS NULL
 WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL ORDER BY c.created_at,c.id`;
    for (const r of db.prepare(sql).all(...args)) {
      if (offer && !can(actor,"pay.salary.view",{projectId:code})) delete r.payPaise;
      rows.push({
        ...r,
        project: code,
        projectName: name,
        canEdit: editable.includes(code) && !r.instanceId,
      });
    }
  }
  const common = { projects, editable, choices, stages };
  if (id) {
    check(valid(id));
    const item = id === "first" ? rows[0] : rows.find((r) => r.id === id);
    check(item || id === "first", 404, "Record not found");
    return { data: { ...common, item: item ?? null } };
  }
  if (params.sort) rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(
    rows.filter((r) =>
      [r.name, r.designation, r.projectName, r.stage, r.requisition]
        .join(" ")
        .toLowerCase()
        .includes(params.q),
    ),
    params,
    common,
  );
}

function validate(action, b, key) {
  check(
    b && validProject(b.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  if (!action.startsWith("create"))
    check(
      Number.isSafeInteger(b.version) && b.version > 0,
      422,
      "Version required",
    );
  const { projectId } = b;
  if (action === "submitOffer") return { projectId };
  if (action.endsWith("Offer")) {
    const { candidateId, payPaise, joining } = b;
    check(
      valid(candidateId) &&
        Number.isSafeInteger(payPaise) &&
        payPaise > 0 &&
        date(joining),
      422,
      "Invalid offer",
    );
    return { projectId, candidateId, payPaise, joining };
  }
  const { name, designation, stage, experienceMilli, requisition = "" } = b;
  check(
    valid(name) &&
      name.length <= 80 &&
      valid(designation) &&
      designation.length <= 80 &&
      stages.includes(stage) &&
      Number.isInteger(experienceMilli) &&
      experienceMilli >= 0 &&
      experienceMilli <= 80000 &&
      typeof requisition === "string" &&
      requisition.length <= 100,
    422,
    "Invalid candidate",
  );
  return {
    projectId,
    name: name.trim(),
    designation: designation.trim(),
    stage,
    experienceMilli,
    requisition,
  };
}

export function writeRecruitment(deps, actor, action, body, key, id) {
  guard(deps, actor, recruit);
  const { db } = deps,
    company = actor.companyId;
  const input = validate(action, body, key);
  const { projectId } = input;
  scope(db, actor, projectId, recruit);
  const offer = action.endsWith("Offer");
  const table = offer ? "hr_offers" : "hr_candidates";
  const create = action.startsWith("create");
  function persist() {
    const raw = JSON.stringify(input);
    if (create) {
      const old = db
        .prepare(
          "SELECT id,creation_input FROM " +
            table +
            " WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(company, actor.userId, key);
      if (old) {
        check(old.creation_input === raw, 409, "Key already used");
        return { id: old.id, project: projectId, version: 1 };
      }
      id = randomUUID();
    }
    const before = create
      ? null
      : db
          .prepare(
            "SELECT * FROM " +
              table +
              " WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
          )
          .get(company, projectId, id);
    if (!create) {
      check(before, 404, "Record not found");
      check(before.version === body.version, 409, "Record changed");
      if (action === "submitOffer")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_OFFER",
            docId: id,
            docNo: "Offer " + id.slice(0, 8),
            projectId,
            amount: before.annual_pay_paise,
          },
          key,
        );
    }
    const linked = offer
      ? before
      : db
          .prepare(
            "SELECT id FROM hr_offers WHERE candidate_id=? AND deleted_at IS NULL",
          )
          .get(id);
    if (linked)
      check(
        !db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_OFFER' AND doc_id=?",
          )
          .get(company, linked.id),
        409,
        "Submitted offer locked",
      );
    const audit = [key, raw, ...stamp(actor)];
    const updated = [new Date().toISOString(), actor.userId, id, company];
    if (offer) {
      const { candidateId, payPaise, joining } = input;
      check(
        db
          .prepare(
            "SELECT 1 FROM hr_candidates WHERE company_id=? AND project_id=? AND id=? AND stage!='Declined' AND deleted_at IS NULL",
          )
          .get(company, projectId, candidateId),
        422,
        "Invalid candidate",
      );
      if (create) {
        check(
          !db
            .prepare("SELECT 1 FROM hr_offers WHERE candidate_id=?")
            .get(candidateId),
          409,
          "Offer already exists",
        );
        db.prepare(
          `INSERT INTO hr_offers(id,company_id,project_id,candidate_id,annual_pay_paise,joining_on,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(id, company, projectId, candidateId, payPaise, joining, ...audit);
      } else {
        check(
          candidateId === before.candidate_id,
          422,
          "Candidate cannot change",
        );
        db.prepare(
          "UPDATE hr_offers SET annual_pay_paise=?,joining_on=?,version=version+1,updated_at=?,updated_by=? WHERE id=? AND company_id=?",
        ).run(payPaise, joining, ...updated);
      }
    } else {
      const { name, designation, experienceMilli, stage, requisition } = input;
      check(!linked || stage !== "Declined", 409, "Candidate has an offer");
      const req = requisition
        ? db
            .prepare(
              "SELECT id FROM hr_work WHERE company_id=? AND project_id=? AND code=? AND kind='hiring' AND deleted_at IS NULL",
            )
            .get(company, projectId, requisition)
        : null;
      check(!requisition || req, 422, "Invalid requisition");
      const values = [
        name,
        designation,
        experienceMilli,
        stage,
        req?.id ?? null,
      ];
      if (create)
        db.prepare(
          `INSERT INTO hr_candidates(id,company_id,project_id,name,designation,experience_milli,stage,requisition_id,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(id, company, projectId, ...values, ...audit);
      else
        db.prepare(
          "UPDATE hr_candidates SET name=?,designation=?,experience_milli=?,stage=?,requisition_id=?,version=version+1,updated_at=?,updated_by=? WHERE id=? AND company_id=?",
        ).run(...values, ...updated);
    }
    recordChange(db, actor, table, id, before);
    return { id, project: projectId, version: create ? 1 : before.version + 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
