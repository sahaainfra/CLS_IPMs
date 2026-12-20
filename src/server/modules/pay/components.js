import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { revisions } from "../../platform/revisions/index.js";
import { issueNumber } from "../core/numbering/service.js";
import { recordChange, stamp } from "../hr/repository.js";
import { check, valid } from "../eng/validators.js";
import { enabled } from "./provision.js";

const entityType = "PAY_COMPONENT";
export function componentOwner(deps) {
  const row = (actor, id) =>
    deps.db
      .prepare(
        "SELECT project_id AS projectId,code,name,amount,effective_on AS effectiveFrom FROM pay_components WHERE company_id=? AND id=? AND deleted_at IS NULL",
      )
      .get(actor.companyId, id);
  function permitted(actor, id, key) {
    const r = row(actor, id);
    return (
      !!r &&
      enabled(deps, actor) &&
      can(actor, "pay.component." + key, { projectId: r.projectId })
    );
  }
  return {
    chain: "HR_PAY",
    reasons: ["RATE_CHANGE", "CORRECTION"],
    canViewType: (actor) =>
      enabled(deps, actor) && can(actor, "pay.component.view"),
    canView: (a, id) => permitted(a, id, "view"),
    canRevise: (a, id) => permitted(a, id, "create"),
    snapshot(actor, id) {
      const { projectId, code, name, amount, effectiveFrom } = row(actor, id);
      return {
        projectId,
        amount,
        effectiveFrom,
        lines: [{ lineKey: code, name, amount }],
      };
    },
  };
}

function authorizeRead(deps, actor, projectId, permission) {
  check(actor, 401);
  check(enabled(deps, actor), 404);
  const project = projectId === "all" ? undefined : projectId;
  check(
    project === undefined || (valid(project) && /^[\w-]+$/.test(project)),
    422,
    "Invalid project",
  );
  check(
    can(actor, permission, { projectId: project }) &&
      (!project ||
        deps.db
          .prepare(
            "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
          )
          .get(actor.companyId, project)),
    403,
  );
}

export function components(deps, actor, projectId) {
  authorizeRead(deps, actor, projectId, "pay.component.view");
  // Revision zero is captured only at final approval. Show the workflow while the baseline is pending.
  return deps.db
    .prepare(
      `SELECT c.id,r.id AS revisionId,c.project_id AS projectId,c.code,c.name,c.amount,c.effective_on AS effectiveOn,COALESCE(r.status,w.status) AS status,COALESCE(r.rev_no,0) AS revision,r.reason,w.id AS instanceId
 FROM pay_components c JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_id=c.id AND w.doc_type='PAY_COMPONENT' AND w.deleted_at IS NULL
 LEFT JOIN core_revisions r ON r.company_id=c.company_id AND r.record_id=c.id AND r.entity_type='PAY_COMPONENT' AND r.deleted_at IS NULL
 WHERE c.company_id=? AND c.deleted_at IS NULL ORDER BY c.code,r.rev_no DESC`,
    )
    .all(actor.companyId)
    .filter(
      (r) =>
        (!projectId || projectId === "all" || projectId === r.projectId) &&
        can(actor, "pay.component.view", { projectId: r.projectId }),
    );
}
export function saveComponent(deps, actor, input, key) {
  check(actor, 401);
  const { db } = deps,
    { companyId, userId } = actor;
  const {
    projectId,
    name,
    amount,
    effectiveOn,
    code = null,
    reason = null,
  } = input ?? {};
  check(enabled(deps, actor) && can(actor, "pay.component.create"), 403);
  check(
    valid(projectId) &&
      valid(key) &&
      valid(name) &&
      Number.isSafeInteger(amount) &&
      amount >= 0 &&
      valid(effectiveOn) &&
      /^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) &&
      Number.isFinite(Date.parse(effectiveOn)) &&
      new Date(effectiveOn).toISOString().startsWith(effectiveOn) &&
      (code === null || valid(code)),
  );
  check(
    enabled(deps, actor) &&
      can(actor, "pay.component.create", { projectId }) &&
      db
        .prepare(
          "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        )
        .get(companyId, projectId),
    403,
  );
  const payload = JSON.stringify([
    projectId,
    name,
    amount,
    effectiveOn,
    code,
    reason,
  ]);
  function save() {
    const old = db
      .prepare(
        "SELECT id,code,input_json FROM pay_components WHERE company_id=? AND created_by=? AND request_key=?",
      )
      .get(companyId, userId, key);
    if (old) check(old.input_json === payload, 409, "Key already used");
    if (code)
      check(
        db
          .prepare(
            "SELECT 1 FROM pay_components WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          )
          .get(companyId, projectId, code),
        422,
        "Unknown component",
      );
    const number =
      old?.code ??
      code ??
      issueNumber(db, {
        actor,
        companyId,
        projectId,
        series: "PAY",
        requestKey: "component:" + userId + ":" + key,
      });
    const id = old?.id ?? randomUUID();
    if (!old) {
      db.prepare(
        "INSERT INTO pay_components(id,company_id,project_id,code,name,amount,effective_on,request_key,input_json,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        companyId,
        projectId,
        number,
        name,
        amount,
        effectiveOn,
        key,
        payload,
        ...stamp(actor),
      );
      recordChange(db, actor, "pay_components", id);
    }
    const service = revisions(deps),
      args = {
        entityType,
        entityKey: projectId + ":" + number,
        projectId,
        recordId: id,
      },
      request = "component:" + key;
    let result;
    if (!code) result = service.submitBaseline(actor, args, request);
    else {
      const revision = service.openRevision(
        actor,
        { ...args, reasonType: "RATE_CHANGE", reason },
        request,
      );
      result = service.submit(actor, revision.id, request + ":submit");
    }
    return { ...result, recordId: id, code: number };
  }
  return db.isTransaction ? save() : transaction(db, save);
}
export function payslips(deps, actor, { projectId, month }) {
  authorizeRead(deps, actor, projectId, "pay.payslip.own");
  check(
    month === undefined ||
      (valid(month) && /^\d{4}-(0[1-9]|1[012])$/.test(month)),
  );
  return deps.db
    .prepare(
      `SELECT r.period,r.project_id AS projectId,p.code,p.name,l.gross,l.deductions,l.gross-l.deductions AS net,l.components
 FROM hr_punch_profiles h JOIN hr_people p ON p.company_id=h.company_id AND p.project_id=h.project_id AND h.person_code=p.code
 JOIN pay_lines l ON l.company_id=p.company_id AND l.person_id=p.id
 JOIN pay_runs r ON r.id=l.run_id AND r.company_id=h.company_id AND r.project_id=h.project_id
 JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=r.kind AND w.doc_id=r.id AND w.status='APPROVED'
 WHERE h.company_id=? AND h.user_id=? AND r.kind='PAY_RUN' AND h.deleted_at IS NULL AND l.deleted_at IS NULL AND r.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY r.period DESC`,
    )
    .all(actor.companyId, actor.userId)
    .filter(
      (r) =>
        (!projectId || projectId === "all" || projectId === r.projectId) &&
        (!month || month === r.period) &&
        can(actor, "pay.payslip.own", { projectId: r.projectId }),
    )
    .map(({ components, ...r }) => {
      const { pf, esi, professionalTax, tds } = JSON.parse(components);
      return { ...r, pf, esi, professionalTax, tds };
    });
}
