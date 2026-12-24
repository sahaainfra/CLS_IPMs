import {leaveDecision,duties} from "../updates/cover.js";
import { attendanceFile } from "./evidence.js";
import { assign } from "./designations.js";
import { requireLeaveOpen } from "./periods.js";
import { applyRequest } from "./requests.js";
import { mountHrRoutes } from "./routes.js";
import {
  employeeFiles,
  insertProfile,
  recordChange,
  insertRequisition,
} from "./repository.js";
import { register } from "./register.js";
import { joiningResolvers } from "./joining.js";
import { hrHome, hrHomePath } from "./home.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";

export const hrPath = "/hr/register";
export const hrPermissions = [
  "hr.employee.view",
  "hr.worker.view",
  "att.register.view",
];
const enabled = ({ db, config }, company) =>
  isEnabled(db, "ff.hr.p0701", config.mode, company);
export function withHr(deps) {
  function documentOwner(table, right = "hr.employee.view") {
    return {
      chain: "HR_WORK",
      canView(actor, id, projectId) {
        return (
          enabled(deps, actor.companyId) &&
          (can(actor, right, { projectId }) ||
            can(actor, "hr.employee.team.view", { projectId })) &&
          !!deps.db
            .prepare(
              "SELECT 1 FROM " +
                table +
                " WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
            )
            .get(actor.companyId, projectId, id)
        );
      },
    };
  }

  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      hr_employee: employeeFiles(deps),
      hr_punch: attendanceFile(deps),
    },
    workflowResolvers: {
      ...deps.workflowResolvers,
      ...joiningResolvers(deps),
      HR_EXIT: {
        chain: "STANDARD_PROJECT",
        canView(actor, id, projectId) {
          const row = deps.db
            .prepare(
              "SELECT created_by FROM hr_cases WHERE company_id=? AND project_id=? AND id=? AND kind='exit' AND deleted_at IS NULL",
            )
            .get(actor.companyId, projectId, id);
          return (
            !!row &&
            enabled(deps, actor.companyId) &&
            ((row.created_by === actor.userId &&
              can(actor, "hr.self.request", { projectId })) ||
              can(actor, "hr.cases.manage", { projectId }) ||
              can(actor, "hr.exit.review", { projectId }))
          );
        },
        details(d) {
          return deps.db
            .prepare(
              "SELECT title,details,event_on AS day FROM hr_cases WHERE company_id=? AND project_id=? AND id=?",
            )
            .get(d.company_id, d.project_id, d.doc_id);
        },
      },
      HR_EXPENSE: {
        chain: "STANDARD_PROJECT",
        canView(actor, id, projectId) {
          const row = deps.db
            .prepare(
              "SELECT created_by FROM hr_personnel_entries WHERE company_id=? AND project_id=? AND id=? AND kind IN ('claim','travel','advance') AND deleted_at IS NULL",
            )
            .get(actor.companyId, projectId, id);
          return (
            !!row &&
            enabled(deps, actor.companyId) &&
            ((row.created_by === actor.userId &&
              can(actor, "hr.employee.view", { projectId })) ||
              can(actor, "hr.expense.review", { projectId }))
          );
        },
        details(d) {
          return deps.db
            .prepare(
              "SELECT kind,title,details,event_on AS day,until_on AS until,amount_paise AS amountPaise FROM hr_personnel_entries WHERE company_id=? AND project_id=? AND id=?",
            )
            .get(d.company_id, d.project_id, d.doc_id);
        },
      },
      HR_STAFF_DOC: {
        chain: "HR_WORK",
        canView(actor, id, projectId) {
          const row = deps.db
            .prepare(
              "SELECT created_by,kind FROM hr_staff_documents WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
            )
            .get(actor.companyId, projectId, id);
          return (
            !!row &&
            enabled(deps, actor.companyId) &&
            (row.created_by === actor.userId ||
              can(actor, "hr.employee.team.view", { projectId }) ||
              (can(
                actor,
                row.kind === "course"
                  ? "hr.training.manage"
                  : "hr.performance.manage",
                { projectId },
              ) &&
                ["goal", "appraisal", "course"].includes(row.kind)))
          );
        },
      },
      HR_WAGE: documentOwner("hr_wages", "hr.worker.view"),
      HR_LEAVE_CLOSE: documentOwner("hr_leave_closures"),
      HR_LEAVE_RULE: {
        ...documentOwner("hr_leave_rules"),
        onDecision(actor, d) {
          if (!["SUBMITTED", "APPROVED"].includes(d.status)) return;
          const { effective_year } = deps.db
            .prepare(
              "SELECT effective_year FROM hr_leave_rules WHERE id=? AND company_id=?",
            )
            .get(d.doc_id, actor.companyId);
          requireLeaveOpen(
            deps.db,
            [actor.companyId, d.project_id],
            effective_year,
            9999,
          );
        },
      },
      HR_REQUEST: {
        chain: "HR_WORK",
        onDecision: (actor, d) => applyRequest(deps, actor, d),
        canView(actor, id, projectId) {
          return (
            enabled(deps, actor.companyId) &&
            (can(actor, "att.register.view", { projectId }) ||
              can(actor, "hr.employee.team.view", { projectId })) &&
            !!deps.db
              .prepare(
                "SELECT 1 FROM hr_requests WHERE company_id=? AND project_id=? AND id=? AND kind<>'leave' AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
      HR_OFFER: {
        chain: "HR_WORK",
        canView(actor, id, projectId) {
          if (!can(actor,"pay.salary.view",{projectId})) return false;
          return (
            enabled(deps, actor.companyId) &&
            (can(actor, "hr.employee.view", { projectId }) ||
              can(actor, "hr.employee.team.view", { projectId })) &&
            !!deps.db
              .prepare(
                "SELECT 1 FROM hr_offers WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
      HR_ATTENDANCE: {
        chain: "HR_WORK",
        canView(actor, id, projectId) {
          return (
            enabled(deps, actor.companyId) &&
            (can(actor, "hr.employee.view", { projectId }) ||
              can(actor, "hr.employee.team.view", { projectId })) &&
            !!deps.db
              .prepare(
                "SELECT 1 FROM hr_attendance_rules WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
      HR_WORK: {
        details:d=>{
          const cover=deps.db.prepare("SELECT u.name,h.person,h.notes,h.state FROM hr_covers h JOIN iam_users u ON u.id=h.substitute AND u.company_id=h.company_id WHERE h.company_id=? AND h.request_id=? AND h.state<>'Cancelled'").get(d.company_id,d.doc_id);
          if(cover)cover.moves=duties(deps,{companyId:d.company_id},d.project_id,cover.person).map(r=>r.title);
          return {...deps.db.prepare("SELECT title,reference,start_on,end_on,quantity_milli FROM hr_work WHERE company_id=? AND id=?").get(d.company_id,d.doc_id),cover}
        },
        onDecision: (actor,d)=>{applyRequest(deps,actor,d);leaveDecision(deps,actor,d)},
        chain: "HR_WORK",
        canView(actor, id, projectId) {
          return (
            enabled(deps, actor.companyId) &&
            (can(actor, "hr.employee.view", { projectId }) ||
              can(actor, "hr.employee.team.view", { projectId })) &&
            !!deps.db
              .prepare(
                "SELECT 1 FROM hr_work WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
    },
  };
}
function authorize(deps, actor, projectId, permissions) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor.companyId), 404, "HR disabled");
  check(validProject(projectId), 422, "Project required");
  check(
    permissions.every((key) => can(actor, key, { projectId })),
    403,
    "Access denied",
  );
  check(
    deps.db
      .prepare(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      )
      .get(actor.companyId, projectId),
    404,
    "Project not found",
  );
}
const date = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function provisionHr(
  deps,
  actor,
  maker,
  { projectId, people, asOf, work, manager, expiries = [], requisitions = [] },
) {
  const { db } = deps;
  authorize(deps, actor, projectId, ["hr.employee.create"]);
  check(db.isTransaction, 409, "Provisioning requires a transaction");
  check(date(asOf));
  const { companyId, userId } = actor;
  const now = new Date().toISOString(),
    stamp = [now, userId, now, userId],
    scope = [companyId, projectId];
  const audit = (entity, id, data) =>
    writeAudit(db, companyId, entity, id, null, { projectId, ...data }, userId);
  const person = db.prepare(`INSERT INTO hr_people
 (id,company_id,project_id,code,name,kind,designation_code,trade,id_proof,gang,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
  const attendance = db.prepare(`INSERT INTO hr_attendance
 (id,company_id,project_id,person_code,work_day,present,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
  for (const p of people) {
    const { id: code, name, kind, designationId, present, gang } = p;
    const trade = kind === "Staff" ? null : p.trade,
      proof = p.docs["ID proof"];
    check(
      p.project === projectId &&
        [code, name].every(valid) &&
        typeof present === "boolean" &&
        ["Staff", "Own workers", "Subcontract"].includes(kind) &&
        ["Missing", "Pending", "Verified"].includes(proof),
    );
    const id = [...scope, code].join(":");
    if (
      person.run(
        id,
        ...scope,
        code,
        name,
        kind,
        designationId || null,
        trade,
        proof,
        gang,
        ...stamp,
      ).changes
    )
      audit("hr_people", id, {
        code,
        name,
        kind,
        designationId,
        trade,
        proof,
        gang,
      });
    // Older worker fixtures predate profiles and contractor assignments.
    if (gang && kind === "Subcontract") {
      const old = db
        .prepare(
          "SELECT * FROM hr_people WHERE id=? AND company_id=? AND kind='Subcontract' AND gang IS NULL AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM hr_employee_profiles WHERE id=hr_people.id)",
        )
        .get(id, companyId);
      if (old) {
        db.prepare(
          "UPDATE hr_people SET gang=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(gang, now, userId, id, companyId);
        recordChange(db, actor, "hr_people", id, old);
      }
    }
    insertProfile(db, actor, id, p.docs);
    if (
      kind === "Staff" &&
      designationId &&
      !db
        .prepare("SELECT 1 FROM hr_designation_history WHERE employee_id=?")
        .get(id)
    ) {
      const existing = db
        .prepare(
          "SELECT * FROM hr_people WHERE id=? AND company_id=? AND deleted_at IS NULL",
        )
        .get(id, companyId);
      if (existing && !existing.designation_code && existing.version === 1) {
        db.prepare(
          "UPDATE hr_people SET designation_code=?,updated_by=?,updated_at=?,version=version+1 WHERE id=?",
        ).run(designationId, userId, now, id);
        recordChange(db, actor, "hr_people", id, existing);
      }
      if (existing && (existing.designation_code || existing.version === 1))
        assign(
          db,
          actor,
          id,
          existing.designation_code || designationId,
          asOf,
          "Roster assignment",
        );
    }
    const mark = id + ":" + asOf;
    if (
      attendance.run(mark, ...scope, code, asOf, Number(present), ...stamp)
        .changes
    )
      audit("hr_attendance", mark, { code, asOf, present });
  }
  for (const entry of expiries) {
    const { category, person, contractor, document, expires } = entry;
    check(date(expires) && valid(document) && valid(person ?? contractor));
    const id = [...scope, category, person ?? contractor, document].join(":");
    if (
      db
        .prepare(
          `INSERT INTO hr_expiries
    (id,company_id,project_id,category,person_code,contractor,document_name,expires_on,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
        )
        .run(
          id,
          ...scope,
          category,
          person,
          contractor,
          document,
          expires,
          ...stamp,
        ).changes
    )
      audit("hr_expiries", id, entry);
  }
  const approvals = workflow(withHr(deps));
  const staff = db.prepare(
    "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
  );
  for (const row of work) {
    const {
      code,
      title,
      reference,
      kind,
      due,
      owner,
      subject = null,
      start = null,
      end = null,
      quantityMilli = null,
      candidates = null,
      stage,
    } = row;
    const id = companyId + ":" + code;
    if (
      db
        .prepare(
          "SELECT 1 FROM hr_work WHERE company_id=? AND project_id=? AND code=?",
        )
        .get(...scope, code)
    )
      continue;
    check(
      [code, title, reference, owner].every(valid) &&
        date(due) &&
        Number.isInteger(stage) &&
        stage >= 0 &&
        stage <= 3 &&
        staff.get(...scope, owner),
    );
    check(
      [
        "onboarding",
        "leave",
        "induction",
        "proof",
        "designation",
        "hiring",
      ].includes(kind),
    );
    if (["leave", "onboarding"].includes(kind))
      check(valid(subject) && staff.get(...scope, subject));
    if (kind === "leave")
      check(
        date(start) &&
          date(end) &&
          start <= end &&
          quantityMilli ===
            1000 * (1 + (Date.parse(end) - Date.parse(start)) / 86400000),
      );
    if (kind === "hiring")
      check(Number.isSafeInteger(candidates) && candidates >= 0);
    if (["induction", "proof", "designation"].includes(kind))
      check(
        Number.isSafeInteger(quantityMilli) &&
          quantityMilli > 0 &&
          quantityMilli % 1000 === 0,
      );
    const number = issueNumber(db, {
      companyId,
      series: kind === "leave" ? "LEV" : kind === "onboarding" ? "EMP" : "HR",
      projectId,
      actor,
      requestKey: id,
    });
    db.prepare(
      `INSERT INTO hr_work
 (id,company_id,project_id,code,number,title,reference,kind,due_on,owner_code,subject_code,start_on,end_on,quantity_milli,candidate_count,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      ...scope,
      code,
      number,
      title,
      reference,
      kind,
      due,
      owner,
      subject,
      start,
      end,
      quantityMilli,
      candidates,
      ...stamp,
    );
    audit("hr_work", id, { ...row, number });
    if (!stage) continue;
    let decision = approvals.submit(
      maker,
      { docType: "HR_WORK", docId: id, docNo: number, projectId, amount: 0 },
      id + ":submit",
    );
    for (const reviewer of [manager, actor].slice(0, stage - 1))
      decision = approvals.transition(
        reviewer,
        decision.taskId,
        "act",
        { action: "approve" },
        id + ":" + reviewer.userId,
      );
  }
  for (const detail of requisitions)
    insertRequisition(db, actor, companyId + ":" + detail.code, detail);
}
export function readHr(deps, actor, projectId) {
  authorize(deps, actor, projectId, hrPermissions);
  return register(deps, actor, projectId);
}
export const hr = {
  code: "hr",
  routePrefix: "/hr",
  tables: [
    "hr_employee_plants",
    "hr_covers", "hr_cover_items",
    "hr_people",
    "hr_attendance",
    "hr_work",
    "hr_expiries",
    "hr_employee_profiles",
    "hr_staff_pay",
    "hr_designation_history",
    "hr_employee_documents",
    "hr_site_fences",
    "hr_punch_evidence",
    "hr_requisitions",
    "hr_candidates",
    "hr_offers",
    "hr_attendance_rules",
    "hr_onboarding",
    "hr_punch_profiles",
    "hr_punches",
    "hr_requests",
    "hr_period_events",
    "hr_leave_rules",
    "hr_leave_closures",
    "hr_leave_carry",
    "hr_wages",
    "hr_staff_documents",
    "hr_personnel_entries",
    "hr_cases",
    "hr_training_attendance",
  ],
  mount(api, deps) {
    mountHrRoutes(api, deps);
    api.get(hrHomePath, (req, res) => {
      res.set("Cache-Control", "no-store");
      res.json({ data: hrHome(deps, req.actor, req.query.projectId) });
    });
    api.get(hrPath, (req, res) =>
      res.json({ data: readHr(deps, req.actor, req.query.projectId) }),
    );
  },
};
