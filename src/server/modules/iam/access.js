import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { todayIST } from "../../../shared/today.js";

function enabled({ db, config }, company) {
  return isEnabled(db, "ff.iam.p0203", config.mode, company);
}
export function withAccess(deps) {
  return {
    ...deps,
    workflowResolvers: {
      ...deps.workflowResolvers,
      IAM_ACCESS: {
        chain: "IAM_ACCESS",
        canView(actor, id, projectId) {
          return (
            enabled(deps, actor.companyId) &&
            (can(actor, "iam.user.view", { projectId }) ||
              can(actor, "iam.access.create", { projectId }) ||
              actor.roles.some(
                (r) => r.code === "PM" && r.projectId === projectId,
              )) &&
            !!deps.db
              .prepare(
                "SELECT 1 FROM iam_access_requests WHERE company_id=? AND project_id=? AND id=? AND kind_detail IS NULL AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
    },
  };
}
function authorize(deps, actor, projectId, permission) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor.companyId), 404, "Access disabled");
  check(can(actor, permission, { projectId }), 403, "Access denied");
  check(validProject(projectId), 422, "Project required");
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

// Initial provisioning runs inside the caller's transaction. An existing code
// never replays a decision or resets the account's security observations.
export function provisionAccess(
  deps,
  maker,
  { projectId, accounts, requests, manager, admin },
) {
  const { db } = deps;
  authorize(deps, maker, projectId, "iam.access.create");
  check(db.isTransaction, 409, "Provisioning requires a transaction");
  const { companyId, userId } = maker;
  const now = new Date().toISOString();
  const audit = (entity, id, data) =>
    writeAudit(db, companyId, entity, id, null, data, userId);
  const assigned = db.prepare(
    "SELECT 1 FROM iam_assignments a JOIN iam_users u ON a.user_id=u.id AND a.company_id=u.company_id WHERE a.company_id=? AND a.user_id=? AND (a.project_id IS NULL OR a.project_id=?) AND a.deleted_at IS NULL AND u.deleted_at IS NULL",
  );
  const scoped = (id) => !!assigned.get(companyId, id, projectId);
  const add = db.prepare(`INSERT INTO iam_project_accounts
  (id,company_id,project_id,account_code,user_id,as_of,last_sign_in,two_step,created_at,created_by,updated_at,updated_by)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
  const classify = db.prepare(`INSERT INTO iam_account_roles
    (id,company_id,account_id,role_group,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account_id) DO NOTHING`);
  for (const account of accounts) {
    const { code, user, asOf, lastSignIn, twoStep } = account;
    check(
      valid(code) &&
        (!user || scoped(user)) &&
        typeof twoStep === "boolean" &&
        lastSignIn <= asOf &&
        [lastSignIn, asOf].every(
          (d) =>
            /^\d{4}-\d{2}-\d{2}$/.test(d) &&
            Number.isFinite(Date.parse(d)) &&
            new Date(d).toISOString().slice(0, 10) === d,
        ),
    );
    const id = [companyId, projectId, code].join(":");
    if (
      add.run(
        id,
        companyId,
        projectId,
        code,
        user,
        asOf,
        lastSignIn,
        +twoStep,
        now,
        userId,
        now,
        userId,
      ).changes
    )
      audit("iam_project_accounts", id, account);
    const { roleGroup } = account;
    if (roleGroup !== undefined) {
      check(["Site", "Office", "Partners"].includes(roleGroup));
      if (
        classify.run(id, companyId, id, roleGroup, now, userId, now, userId)
          .changes
      )
        audit("iam_account_roles", id, { accountId: id, roleGroup });
    }
  }
  const approvals = workflow(withAccess(deps));
  for (const row of requests) {
    const {
      code,
      title,
      reference,
      kind,
      due,
      owner,
      stage,
      subject = null,
      limitPaise = null,
      durationDays = null,
    } = row;
    const id = companyId + ":" + code;
    if (db.prepare("SELECT 1 FROM iam_access_requests WHERE id=?").get(id))
      continue;
    check(
      [code, title, reference].every(valid) &&
        ["grant", "removal", "review"].includes(kind) &&
        /^\d{4}-\d{2}-\d{2}$/.test(due) &&
        Number.isFinite(Date.parse(due)) &&
        new Date(due).toISOString().slice(0, 10) === due,
    );
    check(
      Number.isInteger(stage) &&
        stage >= 0 &&
        stage <= 3 &&
        scoped(owner) &&
        (!subject || scoped(subject)),
    );
    check(
      (limitPaise === null ||
        (Number.isSafeInteger(limitPaise) && limitPaise >= 0)) &&
        (durationDays === null ||
          (Number.isSafeInteger(durationDays) && durationDays > 0)),
    );
    const number = issueNumber(db, {
      companyId,
      series: "IAM",
      projectId,
      actor: maker,
      requestKey: id,
    });
    db.prepare(
      `INSERT INTO iam_access_requests
    (id,company_id,project_id,code,number,title,reference,kind,due_on,owner_id,subject_id,limit_paise,duration_days,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      companyId,
      projectId,
      code,
      number,
      title,
      reference,
      kind,
      due,
      owner,
      subject,
      limitPaise,
      durationDays,
      now,
      userId,
      now,
      userId,
    );
    audit("iam_access_requests", id, { ...row, number, projectId });
    if (stage === 0) continue;
    let p = approvals.submit(
      maker,
      {
        docType: "IAM_ACCESS",
        docId: id,
        docNo: number,
        projectId,
        amount: limitPaise ?? 0,
      },
      id + ":submit",
    );
    for (const reviewer of [manager, admin].slice(0, stage - 1))
      p = approvals.transition(
        reviewer,
        p.taskId,
        "act",
        { action: "approve" },
        id + ":" + reviewer.userId,
      );
  }
}

export function readAccess(deps, actor, projectId) {
  authorize(deps, actor, projectId, "iam.user.view");
  const { db } = deps;
  const params = [actor.companyId, projectId];
  const accounts = db
    .prepare(
      `SELECT max(as_of) AS asOf, count(*) AS users, coalesce(sum(two_step),0) AS protectedCount,
    count(CASE WHEN julianday(as_of)-julianday(last_sign_in)>=60 THEN 1 END) AS unused,
    coalesce(round(100.0*avg(two_step)),0) AS twoStepPercent
    FROM iam_project_accounts WHERE company_id=? AND project_id=? AND deleted_at IS NULL`,
    )
    .get(...params);
  const rows = db
    .prepare(
      `SELECT r.code,r.number,r.title,r.reference,r.kind,r.due_on AS due,u.name AS owner,
    u.designation,r.limit_paise AS limitPaise,r.duration_days AS durationDays,w.id AS instanceId,w.status AS approval,
    CASE WHEN w.status='APPROVED' THEN 'Done' WHEN w.status='RETURNED' THEN 'Returned'
    WHEN w.status='WITHDRAWN' THEN 'Withdrawn' WHEN w.status='REJECTED' THEN 'Rejected' WHEN t.role='PM' THEN 'Manager'
    WHEN t.role='ITADM' THEN 'Admin' ELSE 'Requested' END AS step
    FROM iam_access_requests r JOIN iam_users u ON u.id=r.owner_id AND u.company_id=r.company_id
    LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='IAM_ACCESS' AND w.doc_id=r.id AND w.deleted_at IS NULL
    LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL
    WHERE r.company_id=? AND r.project_id=? AND r.kind_detail IS NULL AND r.deleted_at IS NULL ORDER BY r.code`,
    )
    .all(...params);
  const today = accounts.asOf ?? todayIST((deps.clock ?? Date.now)());
  for (const row of rows) {
    row.state = ["Manager", "Admin"].includes(row.step)
      ? row.due < today
        ? "Overdue"
        : row.step + " check"
      : row.step;
  }
  return {
    projectId,
    ...accounts,
    accessRequests: rows.filter((r) => r.kind !== "removal").length,
    rows,
  };
}
