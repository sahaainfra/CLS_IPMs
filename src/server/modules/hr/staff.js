import { assign, history, designationCounts } from "./designations.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { parseQuery, parseWrite } from "./validators.js";
import {
  people,
  insertProfile,
  insertRequisition,
  stamp,
  recordChange,
} from "./repository.js";
import { register } from "./register.js";
import {
  enter,
  parsePay,
  payParts,
  payRecord,
  approvalOf,
  requireOpen,
  saveJoining,
  submitPay,
  changePay,
} from "./joining.js";
import { store } from "../updates/store.js";
import { digest } from "../../platform/auth/crypto.js";
import { hrHome } from "./home.js";
import { todayIST } from "../../../shared/today.js";

export const view = "hr.employee.view",
  manage = "hr.employee.create";
export function guard({ db, config }, actor, right) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(db, "ff.hr.p0701", config.mode, actor.companyId),
    404,
    "HR disabled",
  );
  check(can(actor, right), 403, "Access denied");
}
export function scope(db, actor, projectId, right) {
  const projects = db
    .prepare(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter(
      (p) =>
        (projectId === "all" || p.code === projectId) &&
        can(actor, right, { projectId: p.code }),
    );
  check(projects.length, 403, "Project access denied");
  return projects;
}
export function paginate(rows, query, extra) {
  const total = rows.length,
    size = query.size,
    page = Math.min(query.page, Math.max(1, Math.ceil(total / size)));
  return {
    data: {
      ...extra,
      rows: rows.slice((page - 1) * size, page * size),
      total,
      page,
      size,
    },
    page: { page, size, total },
  };
}
export function readStaff(deps, actor, action, query, id) {
  const worker = ["workers", "worker", "workerOptions"].includes(action);
  const { db } = deps,
    right = worker ? "hr.worker.view" : action === "options" ? enter : view;
  guard(deps, actor, right);
  const params = parseQuery({
    ...query,
    designation: query.designationId ?? query.designation,
  });
  const { projectId, q, designation, sort, group, chip } = params;
  const projects = scope(db, actor, projectId, right);
  const company = actor.companyId;
  const editable = projects
    .filter((p) => can(actor, manage, { projectId: p.code }))
    .map((p) => p.code);
  const entering = projects
    .filter((p) => can(actor, enter, { projectId: p.code }))
    .map((p) => p.code);
  const common = {
    projects,
    editable: ["employees", "employee", "options"].includes(action)
      ? entering
      : editable,
  };
  if (worker) {
    common.contractors = projects.flatMap((p) =>
      db
        .prepare(
          "SELECT DISTINCT contractor AS name, project_id AS project FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND deleted_at IS NULL ORDER BY contractor",
        )
        .all(company, p.code),
    );
    if (action === "workerOptions") return { data: common };
  }
  if (action === "overview") {
    const home = hrHome(deps, actor, projectId);
    let rows = projects
      .map((p, i) => ({
        ...p,
        ...home.byProject[p.code],
        groups: home.chart.data.map(([label, ...values]) => ({
          label,
          value: values[i],
        })),
        tiles: home.tiles.map((t) => ({ key: t.key, value: t.values[i] })),
      }))
      .filter((p) => p.name.toLowerCase().includes(q));
    if (sort) rows.sort((a, b) => a.name.localeCompare(b.name));
    return paginate(rows, params, common);
  }
  if (action === "requisitions" || action === "requisition") {
    const owners = projects
      .filter((p) => editable.includes(p.code))
      .flatMap((p) =>
        db
          .prepare(
            "SELECT code,name,project_id AS project FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY name",
          )
          .all(company, p.code),
      );
    const rows = projects
      .flatMap(({ code }) => {
        const { rows, asOf } = register(deps, actor, code);
        return rows
          .filter((r) => r.kind === "hiring" && r.positionsMilli)
          .map((r) => ({
            ...r,
            id: r.code,
            project: code,
            positions: r.positionsMilli / 1000,
            status: ["Done", "Rejected", "Withdrawn"].includes(r.step)
              ? "Done"
              : r.due < asOf
                ? "Late"
                : r.step === "Request"
                  ? "In progress"
                  : "Waiting",
            canEdit: editable.includes(code) && !r.instanceId,
          }));
      })
      .filter((r) =>
        [r.number, r.title, r.justification, r.state, r.owner]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
    if (action === "requisition") {
      const item = rows.find((r) => r.id === id);
      check(item, 404, "Requisition not found");
      return { data: { ...common, owners, item } };
    }
    if (sort) rows.sort((a, b) => a.title.localeCompare(b.title));
    const chips = ["All", "Late", "Waiting", "Done"].map((key) => ({
      key: key.toLowerCase(),
      count: rows.filter((r) => key === "All" || r.status === key).length,
    }));
    const byProject = Object.fromEntries(
      projects.map(({ code }) => [
        code,
        {
          open: rows.filter((r) => r.project === code && r.status !== "Done")
            .length,
          late: rows.filter((r) => r.project === code && r.status === "Late")
            .length,
        },
      ]),
    );
    return paginate(
      rows.filter((r) => chip === "All" || r.status === chip),
      params,
      { ...common, owners, chips, byProject },
    );
  }
  const designations = worker
    ? []
    : db
        .prepare(
          "SELECT code,name,grade,level FROM iam_designations WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
        )
        .all(company);
  common.designationRequired = isEnabled(
    db,
    "hr.designation.required",
    deps.config.mode,
    company,
  );
  if (action === "designationCounts") {
    check(query.by === "designation", 422, "Choose designation");
    const counts = designationCounts(db, company, projects);
    return {
      data: {
        rows: [
          ...designations,
          { code: "none", name: "Without designation" },
        ].map((d) => ({
          ...d,
          designationId: d.code,
          count: counts.get(d.code) || 0,
        })),
      },
    };
  }
  if (action === "history") {
    check(valid(id), 422, "Invalid employee");
    const person = projects
      .map((p) =>
        db
          .prepare(
            "SELECT id FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
          )
          .get(company, p.code, id),
      )
      .find(Boolean);
    check(person, 404, "Employee not found");
    return { data: { rows: history(db, company, person.id) } };
  }
  const components = () =>
    entering.flatMap((code) => payParts(deps, actor, code));
  if (action === "options")
    return { data: { ...common, designations, components: components() } };
  if (["employee", "worker"].includes(action) && id)
    check(valid(id), 422, "Invalid code");
  let rows = projects.flatMap(({ code }) => {
    const includeWorkers =
      worker ||
      (action === "workforce" &&
        can(actor, "hr.worker.view", { projectId: code }));
    const canAttach =
      editable.includes(code) &&
      can(actor, "core.file.attach", { projectId: code }) &&
      isEnabled(db, "ff.core.files", deps.config.mode, company);
    return people(
      db,
      company,
      code,
      includeWorkers,
      ["employee", "worker"].includes(action) && id !== "first"
        ? id || params.id
        : "",
    )
      .filter((r) => !worker || r.kind !== "Staff")
      .map((r) => {
        if (!can(actor, "att.register.view", { projectId: code }))
          delete r.present;
        if (action === "workforce") delete r.docs;
        return {
          ...r,
          ...(r.waiting && action === "employees"
            ? { approval: approvalOf(deps, actor, r.recordId) }
            : {}),
          canAttach,
          canAddBank:
            canAttach ||
            (can(actor, "pay.payroll.create", { projectId: code }) &&
              can(actor, "core.file.attach", { projectId: code }) &&
              isEnabled(db, "ff.pay.p0801", deps.config.mode, company) &&
              isEnabled(db, "ff.core.files", deps.config.mode, company)),
          job: r.trade || r.designation || "Without designation",
        };
      });
  });
  if (["employee", "worker"].includes(action)) {
    const person = rows[0];
    if (worker && !person && id === "first")
      return { data: { ...common, person: null } };
    check(person, 404, "Employee not found");
    if (!worker) {
      person.history = history(db, company, person.recordId);
      Object.assign(person, payRecord(deps, actor, person));
      person.canEdit = person.waiting
        ? person.canSubmit
        : editable.includes(person.project);
      if (person.canSubmit || person.canChangePay)
        common.components = components();
    }
    const alerts = db
      .prepare(
        "SELECT document_name AS what,expires_on AS date FROM hr_expiries WHERE company_id=? AND project_id=? AND person_code=? AND deleted_at IS NULL ORDER BY expires_on",
      )
      .all(company, person.project, person.id);
    const attachments =
      can(actor, "core.file.view", { projectId: person.project }) &&
      isEnabled(db, "ff.core.files", deps.config.mode, company)
        ? files(deps).listFiles(actor, "hr_employee", person.recordId)
        : [];
    for (const file of attachments) {
      const doc = db
        .prepare(
          "SELECT id AS docId,check_state AS state,valid_to AS validTo,created_by AS uploader FROM hr_employee_documents WHERE company_id=? AND employee_id=? AND file_id=? AND deleted_at IS NULL",
        )
        .get(company, person.recordId, file.id);
      if (doc)
        Object.assign(file, {
          docId: doc.docId,
          state: doc.state,
          validTo: doc.validTo,
          canVerify:
            doc.state === "PRESENT" &&
            doc.uploader !== actor.userId &&
            can(actor, "hr.document.verify", { projectId: person.project }),
        });
    }
    return { data: { ...common, designations, person, alerts, attachments } };
  }
  rows = rows.filter(
    (r) =>
      (!designation ||
        (designation === "none"
          ? !r.designationId
          : r.designationId === designation)) &&
      (q === "without designation"
        ? r.kind === "Staff" && !r.designationId
        : q === "present"
          ? r.present
          : q === "missing id"
            ? r.docs?.["ID proof"] === "Missing"
            : [r.name, r.id, r.job, r.kind, r.gang]
                .join(" ")
                .toLowerCase()
                .includes(q)),
  );
  if (sort || group)
    rows.sort(
      (a, b) =>
        (group ? a.job.localeCompare(b.job) : 0) ||
        (sort ? a.name.localeCompare(b.name) : 0),
    );
  return paginate(rows, params, { ...common, designations });
}

export function writeStaff(deps, actor, action, body, key, code) {
  const staff = ["createEmployee", "editEmployee", "changePay"].includes(
      action,
    ),
    right = staff ? enter : manage;
  guard(deps, actor, right);
  const { db } = deps,
    company = actor.companyId;
  if (action === "changePay") {
    check(body, 422, "Project required");
    scope(db, actor, body.projectId, right);
    const person = db
      .prepare(
        "SELECT * FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
      )
      .get(company, body.projectId, code);
    check(person, 404, "Employee not found");
    return changePay(deps, actor, person, body, key);
  }
  const pay = staff ? parsePay(body?.pay) : null,
    send = staff && body?.submit === true;
  const input = parseWrite(action, body, key);
  // A repeated request is recognised without keeping the pay in the record.
  if (pay || send) input.entry = digest(JSON.stringify([key, pay, send]));
  const { projectId, version } = input;
  scope(db, actor, projectId, right);
  const worker = action.endsWith("Worker");
  if (worker) {
    guard(deps, actor, "hr.worker.view");
    scope(db, actor, projectId, "hr.worker.view");
  }
  const employee = worker || action.endsWith("Employee");
  const base = employee ? "hr_people" : "hr_work",
    extension = employee ? "hr_employee_profiles" : "hr_requisitions";
  let joining = action === "createEmployee";
  return transaction(db, () => {
    const load = () =>
      db
        .prepare(
          "SELECT * FROM " +
            base +
            " WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        )
        .get(company, projectId, code);
    const result = () => ({
      id: code,
      project: projectId,
      version: load().version,
    });
    const before = code ? load() : null;
    if (code) {
      check(
        before &&
          (worker
            ? before.kind !== "Staff"
            : employee
              ? before.kind === "Staff"
              : before.kind === "hiring"),
        404,
        "Record not found",
      );
      check(before.version === version, 409, "Record changed");
      if (action === "submit")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_WORK",
            docId: before.id,
            docNo: before.number,
            projectId,
            amount: 0,
          },
          key,
        );
      if (!employee)
        check(
          !db
            .prepare(
              "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_WORK' AND doc_id=? AND deleted_at IS NULL",
            )
            .get(company, before.id),
          409,
          "Submitted requisition locked",
        );
    } else {
      const old = db
        .prepare(
          "SELECT e.creation_input,b.code FROM " +
            extension +
            " e JOIN " +
            base +
            " b ON b.id=e.id AND b.company_id=e.company_id WHERE e.company_id=? AND e.created_by=? AND e.request_key=?",
        )
        .get(company, actor.userId, key);
      if (old) {
        check(
          old.creation_input === JSON.stringify(input),
          409,
          "Key already used",
        );
        code = old.code;
        return result();
      }
      code = issueNumber(db, {
        actor,
        companyId: company,
        projectId,
        series: employee ? "EMP" : "HR",
        requestKey: actor.userId + ":" + key,
      });
    }
    const id =
      before?.id ??
      (employee ? [company, projectId, code] : [company, code]).join(":");
    const previous =
      before &&
      db
        .prepare("SELECT * FROM " + extension + " WHERE id=? AND company_id=?")
        .get(id, company);
    const updated = [new Date().toISOString(), actor.userId, id, company];
    if (worker) {
      const { name, trade, joined, kind, gang } = input;
      if (gang)
        check(
          db
            .prepare(
              "SELECT 1 FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND contractor=? AND deleted_at IS NULL",
            )
            .get(company, projectId, gang),
          422,
          "Select a project contractor",
        );
      if (!before) {
        db.prepare(
          "INSERT INTO hr_people(id,company_id,project_id,code,name,trade,kind,gang,id_proof,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,'Missing',?,?,?,?)",
        ).run(
          id,
          company,
          projectId,
          code,
          name,
          trade,
          kind,
          gang,
          ...stamp(actor),
        );
        insertProfile(db, actor, id, {}, key, input);
      } else {
        db.prepare(
          "UPDATE hr_people SET name=?,trade=?,kind=?,gang=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(name, trade, kind, gang, ...updated);
        if (!previous) insertProfile(db, actor, id);
        db.prepare(
          "UPDATE hr_employee_profiles SET joined_on=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(joined || null, ...updated);
      }
    } else if (employee) {
      const { name, designationId, joined } = input;
      if (before) joining = !!requireOpen(store(deps, actor), id);
      if (!joining) {
        guard(deps, actor, manage);
        scope(db, actor, projectId, manage);
        check(!pay && !send, 422, "Use a change of pay");
      }
      check(
        designationId ||
          (before && !before.designation_code) ||
          !isEnabled(db, "hr.designation.required", deps.config.mode, company),
        422,
        "Pick a designation",
      );
      check(
        !designationId ||
          db
            .prepare(
              "SELECT 1 FROM iam_designations WHERE company_id=? AND code=? AND deleted_at IS NULL",
            )
            .get(company, designationId),
        422,
        "Invalid designation",
      );
      if (!before) {
        db.prepare(
          `INSERT INTO hr_people(id,company_id,project_id,code,name,kind,designation_code,id_proof,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,'Staff',?,'Missing',?,?,?,?)`,
        ).run(
          id,
          company,
          projectId,
          code,
          name,
          designationId || null,
          ...stamp(actor),
        );
        insertProfile(db, actor, id, {}, key, input);
      } else {
        db.prepare(
          "UPDATE hr_people SET name=?,designation_code=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(name, designationId || null, ...updated);
        db.prepare(
          "UPDATE hr_employee_profiles SET joined_on=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(joined || null, ...updated);
      }
      if ((before?.designation_code || "") !== designationId) {
        const today = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Kolkata",
        });
        if (before?.designation_code && !history(db, company, id).length)
          assign(
            db,
            actor,
            id,
            before.designation_code,
            previous?.joined_on || todayIST(before.created_at),
            "Existing assignment",
          );
        assign(
          db,
          actor,
          id,
          designationId,
          before ? today : joined || today,
          body.reason || (before ? "Designation changed" : "Appointment"),
        );
      }
    } else {
      const { title, owner, positions, due, justification, urgent } = input;
      check(
        db
          .prepare(
            "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
          )
          .get(company, projectId, owner),
        422,
        "Invalid owner",
      );
      if (!before) {
        db.prepare(
          `INSERT INTO hr_work(id,company_id,project_id,code,number,title,reference,kind,due_on,owner_code,candidate_count,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,'hiring',?,?,0,?,?,?,?)`,
        ).run(
          id,
          company,
          projectId,
          code,
          code,
          title,
          justification,
          due,
          owner,
          ...stamp(actor),
        );
        insertRequisition(db, actor, id, input, key);
      } else {
        db.prepare(
          "UPDATE hr_work SET title=?,reference=?,due_on=?,owner_code=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(title, justification, due, owner, ...updated);
        db.prepare(
          "UPDATE hr_requisitions SET positions_milli=?,urgent=?,justification=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(positions * 1000, Number(urgent), justification, ...updated);
      }
    }
    recordChange(db, actor, base, id, before);
    if (before) recordChange(db, actor, extension, id, previous);
    // Every new member of staff waits for management before any pay.
    if (joining) {
      const row = saveJoining(deps, actor, { id, project_id: projectId }, pay);
      if (send) submitPay(deps, actor, row, key + ":joining");
    }
    return result();
  });
}
