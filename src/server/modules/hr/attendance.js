import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { validProject } from "../../../shared/numbering.js";
import { check, valid } from "../eng/validators.js";
import { people, recordChange, stamp } from "./repository.js";
import { guard, scope, paginate, view, manage } from "./staff.js";
import { date, parseQuery } from "./validators.js";
import { register } from "./register.js";

export const configure = "hr.attendance.manage";
export const attendanceRoutes = [
  ["get", "/onboarding", "onboarding", view],
  ["put", "/onboarding/:id", "onboarding:update", manage],
  ...["shifts", "policies", "assignments"].flatMap((kind) => {
    const path = "/attendance/" + kind;
    return [
      ["get", path, kind, view],
      ["get", path + "/:id", kind, view],
      ["post", path, kind + ":create", configure],
      ["put", path + "/:id", kind + ":edit", configure],
      ["post", path + "/:id/submit", kind + ":submit", configure],
    ];
  }),
];

function checklist(deps, actor, project) {
  const company = actor.companyId;
  const checks = new Map(
    deps.db
      .prepare(
        "SELECT h.* FROM hr_onboarding h JOIN hr_people p ON p.id=h.id WHERE h.company_id=? AND p.project_id=? AND h.deleted_at IS NULL",
      )
      .all(company, project)
      .map((r) => [r.id, r]),
  );
  const tasks = register(deps, actor, project).rows.filter(
    (r) => r.kind === "onboarding",
  );
  return people(deps.db, company, project, false, "").map(
    ({ recordId, id, name, docs }) => {
      const c = checks.get(recordId),
        task = tasks.find((r) => r.subject === id);
      const induction = !!c?.induction,
        safetyKit = !!c?.safety_kit;
      const complete =
        induction &&
        safetyKit &&
        Object.values(docs).every((s) => s === "Verified");
      return {
        id,
        name,
        docs,
        induction,
        safetyKit,
        version: c?.version ?? 0,
        docId: task?.instanceId ? task.docId : null,
        state:
          task?.instanceId && task.step !== "Done"
            ? task.state
            : complete
              ? "Done"
              : "Pending",
      };
    },
  );
}

const joinWorkflow =
  "LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_id=r.id AND w.doc_type='HR_ATTENDANCE' AND w.deleted_at IS NULL";
export function readAttendance(deps, actor, kind, query, id) {
  guard(deps, actor, view);
  const params = parseQuery(query),
    { db } = deps,
    company = actor.companyId;
  const projects = scope(db, actor, params.projectId, view);
  const editable = [],
    employees = [],
    policies = [],
    rows = [];
  for (const { code, name } of projects) {
    const allowed = can(actor, kind === "onboarding" ? manage : configure, {
      projectId: code,
    });
    if (allowed) editable.push(code);
    const args = [company, code];
    if (kind === "assignments" && allowed) {
      employees.push(
        ...db
          .prepare(
            "SELECT code,name,project_id AS project FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY name",
          )
          .all(...args),
      );
      policies.push(
        ...db
          .prepare(
            `SELECT r.id,r.name,r.project_id AS project FROM hr_attendance_rules r ${joinWorkflow} WHERE r.company_id=? AND r.project_id=? AND r.kind='policies' AND r.deleted_at IS NULL AND w.status='APPROVED' ORDER BY r.name`,
          )
          .all(...args),
      );
    }
    const items =
      kind === "onboarding"
        ? checklist(deps, actor, code)
        : db
            .prepare(
              `SELECT r.id,r.version,coalesce(r.name,p.name) AS name,r.starts_at AS start,r.ends_at AS end,
 r.break_minutes AS breakMinutes,r.grace_minutes AS graceMinutes,r.minimum_hours_milli AS minimumHoursMilli,
 r.person_code AS employee,r.policy_id AS policyId,r.effective_from AS effectiveFrom,a.name AS policy,
 w.id AS instanceId,coalesce(w.status,'DRAFT') AS state
 FROM hr_attendance_rules r ${joinWorkflow}
 LEFT JOIN hr_people p ON p.company_id=r.company_id AND p.project_id=r.project_id AND p.code=r.person_code
 LEFT JOIN hr_attendance_rules a ON a.id=r.policy_id
 WHERE r.company_id=? AND r.project_id=? AND r.kind=? AND r.deleted_at IS NULL AND (?='' OR r.id=?)
 ORDER BY r.created_at,r.id`,
            )
            .all(...args, kind, id ?? "", id ?? "");
    for (const r of items)
      rows.push({
        ...r,
        project: code,
        projectName: name,
        canEdit: allowed && !r.instanceId,
      });
  }
  const extra = { projects, editable, employees, policies };
  if (id) {
    check(valid(id));
    check(rows.length, 404, "Record not found");
    return { data: { ...extra, item: rows[0] } };
  }
  if (params.sort) rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(
    rows.filter((r) =>
      [r.name, r.id, r.projectName, r.policy, r.employee, r.state]
        .join(" ")
        .toLowerCase()
        .includes(params.q),
    ),
    params,
    extra,
  );
}

const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
export function clock(s) {
  check(
    typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s),
    422,
    "Invalid time",
  );
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(-2));
}
function fields(kind, b) {
  const values = {
    name: null,
    starts_at: null,
    ends_at: null,
    break_minutes: null,
    grace_minutes: null,
    minimum_hours_milli: null,
    person_code: null,
    policy_id: null,
    effective_from: null,
  };
  if (kind === "assignments") {
    check(
      valid(b.employee) && valid(b.policyId) && date(b.effectiveFrom),
      422,
      "Employee, policy and date required",
    );
    return {
      ...values,
      person_code: b.employee,
      policy_id: b.policyId,
      effective_from: b.effectiveFrom,
    };
  }
  check(valid(b.name) && b.name.length <= 100, 422, "Name required");
  values.name = b.name.trim();
  if (kind === "shifts") {
    const minutes = (clock(b.end) - clock(b.start) + 1440) % 1440;
    check(
      minutes && whole(b.breakMinutes, minutes - 1),
      422,
      "Break must be shorter than shift",
    );
    return {
      ...values,
      starts_at: b.start,
      ends_at: b.end,
      break_minutes: b.breakMinutes,
    };
  }
  check(
    whole(b.graceMinutes, 1439) &&
      whole(b.minimumHoursMilli, 24000) &&
      b.minimumHoursMilli > 0,
    422,
    "Invalid policy hours",
  );
  return {
    ...values,
    grace_minutes: b.graceMinutes,
    minimum_hours_milli: b.minimumHoursMilli,
  };
}
function saveChecks(db, actor, b, code) {
  const { projectId, induction, safetyKit, version } = b,
    company = actor.companyId;
  check(
    typeof induction === "boolean" &&
      typeof safetyKit === "boolean" &&
      whole(version, Number.MAX_SAFE_INTEGER),
    422,
    "Invalid checklist",
  );
  const person = db
    .prepare(
      "SELECT id FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
    )
    .get(company, projectId, code);
  check(person, 404, "Employee not found");
  const before = db
    .prepare("SELECT * FROM hr_onboarding WHERE id=? AND company_id=?")
    .get(person.id, company);
  const pair = [Number(induction), Number(safetyKit)];
  if (before && before.induction === pair[0] && before.safety_kit === pair[1])
    return { id: code, project: projectId, version: before.version };
  check((before?.version ?? 0) === version, 409, "Checklist changed");
  if (before)
    db.prepare(
      "UPDATE hr_onboarding SET induction=?,safety_kit=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
    ).run(...pair, new Date().toISOString(), actor.userId, person.id, company);
  else
    db.prepare(
      "INSERT INTO hr_onboarding(id,company_id,induction,safety_kit,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)",
    ).run(person.id, company, ...pair, ...stamp(actor));
  recordChange(db, actor, "hr_onboarding", person.id, before);
  return { id: code, project: projectId, version: version + 1 };
}
export function writeAttendance(deps, actor, action, b, key, id) {
  const [kind, op] = action.split(":"),
    right = kind === "onboarding" ? manage : configure;
  guard(deps, actor, right);
  check(
    b && validProject(b.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const { db } = deps,
    company = actor.companyId,
    { projectId, version } = b;
  scope(db, actor, projectId, right);
  function persist() {
    if (kind === "onboarding") return saveChecks(db, actor, b, id);
    const create = op === "create";
    if (!create)
      check(
        Number.isSafeInteger(version) && version > 0 && valid(id),
        422,
        "Version required",
      );
    const before = create
      ? null
      : db
          .prepare(
            "SELECT * FROM hr_attendance_rules WHERE company_id=? AND project_id=? AND kind=? AND id=? AND deleted_at IS NULL",
          )
          .get(company, projectId, kind, id);
    if (!create) {
      check(before, 404, "Record not found");
      check(before.version === version, 409, "Record changed");
      if (op === "submit")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_ATTENDANCE",
            docId: id,
            docNo: (before.name || before.person_code) + " · " + id.slice(0, 8),
            projectId,
            amount: 0,
          },
          key,
        );
      check(
        !db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_ATTENDANCE' AND doc_id=?",
          )
          .get(company, id),
        409,
        "Submitted record locked",
      );
    }
    const values = fields(kind, b),
      raw = JSON.stringify({ projectId, kind, values });
    if (create) {
      const prior = db
        .prepare(
          "SELECT id,creation_input FROM hr_attendance_rules WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(company, actor.userId, key);
      if (prior) {
        check(prior.creation_input === raw, 409, "Key already used");
        return { id: prior.id, project: projectId, version: 1 };
      }
      id = randomUUID();
    }
    const args = [company, projectId];
    if (kind === "assignments") {
      check(
        db
          .prepare(
            "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
          )
          .get(...args, b.employee),
        422,
        "Invalid employee",
      );
      check(
        db
          .prepare(
            `SELECT 1 FROM hr_attendance_rules r ${joinWorkflow} WHERE r.company_id=? AND r.project_id=? AND r.kind='policies' AND r.id=? AND w.status='APPROVED' AND r.deleted_at IS NULL`,
          )
          .get(...args, b.policyId),
        422,
        "Approved project policy required",
      );
      check(
        !db
          .prepare(
            `SELECT 1 FROM hr_attendance_rules r ${joinWorkflow} WHERE r.company_id=? AND r.project_id=? AND r.person_code=? AND r.effective_from=? AND r.id<>? AND r.deleted_at IS NULL AND coalesce(w.status,'DRAFT') NOT IN ('REJECTED','WITHDRAWN')`,
          )
          .get(...args, b.employee, b.effectiveFrom, id),
        409,
        "Assignment already exists",
      );
    }
    const columns = Object.keys(values);
    if (create)
      db.prepare(
        `INSERT INTO hr_attendance_rules(id,company_id,project_id,kind,${columns.join(",")},request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,${columns.map(() => "?").join(",")},?,?,?,?,?,?)`,
      ).run(
        id,
        ...args,
        kind,
        ...Object.values(values),
        key,
        raw,
        ...stamp(actor),
      );
    else
      db.prepare(
        `UPDATE hr_attendance_rules SET ${columns.map((c) => c + "=?").join(",")},updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?`,
      ).run(
        ...Object.values(values),
        new Date().toISOString(),
        actor.userId,
        id,
        company,
      );
    recordChange(db, actor, "hr_attendance_rules", id, before);
    return { id, project: projectId, version: create ? 1 : version + 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
