import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { readAccess } from "./access.js";

const permission = "iam.user.view";
const assignments = "iam.assignment.view";
const steps = ["Requested", "Manager", "Admin", "Done"];

function requestItem(r, project) {
  const to = "/admin/assignments";
  const status = ["Done", "Rejected", "Withdrawn"].includes(r.step)
    ? "Done"
    : r.state === "Overdue"
      ? "Late"
      : r.step === "Admin"
        ? "Waiting"
        : "Progress";
  return {
    id: r.code,
    project,
    title: r.title,
    meta: r.reference,
    number: r.number,
    kind: r.kind,
    due: r.due,
    owner: r.owner === "Admin CLS" ? "Admin" : r.owner,
    label: r.state,
    status,
    approval: r.approval,
    instanceId: r.instanceId,
    stepBar: {
      steps,
      at: status === "Done" ? 3 : Math.max(0, steps.indexOf(r.step)),
    },
    permission: assignments,
    to,
    link: to + "?" + new URLSearchParams({ project, id: r.code }),
  };
}

function projectData(deps, actor, project) {
  const data = readAccess(deps, actor, project);
  const work = can(actor, assignments, { projectId: project })
    ? data.rows.map((r) => requestItem(r, project))
    : [];
  const groups = deps.db
    .prepare(
      `SELECT g.role_group AS name,count(*) AS n
    FROM iam_project_accounts a JOIN iam_account_roles g ON g.account_id=a.id AND g.company_id=a.company_id
    WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL AND g.deleted_at IS NULL
    GROUP BY g.role_group`,
    )
    .all(actor.companyId, project);
  return {
    ...data,
    work,
    groups: Object.fromEntries(groups.map((g) => [g.name, g.n])),
  };
}

function accounts(db, company, project) {
  return db
    .prepare(
      `SELECT a.id,a.project_id AS project,coalesce(u.name,a.account_code) AS title,
    a.account_code AS code, a.last_sign_in AS lastSignIn,a.two_step AS twoStep,
    julianday(a.as_of)-julianday(a.last_sign_in)>=60 AS unused
    FROM iam_project_accounts a LEFT JOIN iam_users u ON u.id=a.user_id AND u.company_id=a.company_id AND u.deleted_at IS NULL
    WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL ORDER BY a.account_code`,
    )
    .all(company, project);
}

export function iamHome(deps, actor, projectId = "all", view = "home") {
  const { db, config, clock } = deps;
  check(actor?.userId, 401, "Sign in required");
  check(can(actor, permission), 403, "Home access denied");
  check(
    isEnabled(db, "ff.iam.p0203", config.mode, actor.companyId),
    404,
    "Access disabled",
  );
  check(["home", "users"].includes(view), 422, "Invalid view");
  const available = db
    .prepare(
      "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter((p) => can(actor, permission, { projectId: p.code }));
  return buildHome(actor, {
    deps,view,
    module: "iam",
    projectId: projectId === "" ? "all" : projectId,
    sections: {
      permission,
      clock,
      projects: available,
      load: ({ projects }) => {
        if (view === "users")
          return {
            extra: {
              accounts: projects.flatMap((p) =>
                accounts(db, actor.companyId, p.code),
              ),
            },
          };
        const rows = projects.map((p) => projectData(deps, actor, p.code));
        const work = rows.flatMap((r) => r.work);
        const byProject = Object.fromEntries(
          rows.map((r) => [
            r.projectId,
            {
              open: r.work.filter((w) => w.status !== "Done").length,
              late: r.work.filter((w) => w.status === "Late").length,
            },
          ]),
        );
        const sum = (field) => rows.reduce((total, r) => total + r[field], 0);
        const tiles = [
          "users",
          "accessRequests",
          "unused",
          "twoStepPercent",
        ].map((key) => ({
          key,
          permission: key === "accessRequests" ? assignments : permission,
          values: rows.map((r) => r[key]),
          value:
            key === "twoStepPercent"
              ? Math.round((100 * sum("protectedCount")) / (sum("users") || 1))
              : sum(key),
        }));
        return {
          tiles,
          work,
          extra: { available, byProject },
          chips: ["All", "Late", "Waiting", "Done"].map((key) => ({
            key: key.toLowerCase(),
            count: work.filter((r) => key === "All" || r.status === key).length,
          })),
          chart: {
            titleKey: "Users by role",
            data: ["Site", "Office", "Partners"].map((label) => [
              label,
              ...rows.map((r) => r.groups[label] ?? 0),
            ]),
          },
        };
      },
    },
  });
}
