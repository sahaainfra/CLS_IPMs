import {withReports} from "./reportRuns.js";
import {mount as mountReports} from "./reportRoutes.js";
import { componentOwner, entityType } from "./components.js";
import { mountPages } from "./routes.js";
import { documentResolvers } from "./documents.js";
import { payHomePath, payrollHome } from "./home.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { date } from "../hr/validators.js";

export const payPath = "/pay/register";
export const payView = "pay.payroll.view";
export const payFlag = "ff.pay.p0801";
export function authorize({ db, config }, actor, permission, projectId) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(db, payFlag, config.mode, actor.companyId),
    404,
    "Payroll disabled",
  );
  check(can(actor, permission, { projectId }), 403, "Payroll access denied");
}

const items = `SELECT i.id,i.period_id AS periodId,i.number,i.code,i.kind,i.owner_id AS ownerId,i.title,i.reference,i.headcount,i.hours_milli AS hoursMilli,
 i.amount_paise AS amountPaise,i.due_on AS due,u.name AS owner,u.designation,p.project_id AS projectId,
 w.status AS approval,
 CASE WHEN i.kind='overtime' AND w.status<>'SUBMITTED' THEN lower(w.status) ELSE i.state END AS state,
 CASE WHEN i.kind='overtime' AND w.status='RETURNED' THEN 'Correct'
      WHEN i.kind='overtime' AND w.status<>'SUBMITTED' THEN 'Closed' ELSE i.step END AS step
 FROM pay_items i JOIN pay_periods p ON p.id=i.period_id AND p.company_id=i.company_id
 JOIN iam_users u ON u.id=i.owner_id AND u.company_id=i.company_id
 LEFT JOIN wf_instances w ON w.company_id=i.company_id AND w.project_id=p.project_id AND w.doc_id=i.id
  AND w.doc_type IN ('HR_PAYROLL','PAY_OVERTIME') AND w.deleted_at IS NULL
 WHERE i.deleted_at IS NULL AND p.deleted_at IS NULL AND i.company_id=?`;

export function readPayroll(deps, actor, { projectId = "all", month }) {
  authorize(deps, actor, payView);
  check(validProject(projectId) || projectId === "all", 422, "Check project");
  check(
    month === undefined || (typeof month === "string" && date(month + "-01")),
    422,
    "Check month",
  );
  if (projectId !== "all") authorize(deps, actor, payView, projectId);
  const periods = deps.db
    .prepare(
      `SELECT p.id,p.project_id AS projectId,p.wages_paise AS wages,p.staff_paise AS staff,p.contributions_paise AS contributions,p.period_month AS month,p.payroll_paise AS payrollPaise,
  p.attendance_gaps AS attendanceGaps,p.missing_accounts AS missingAccounts,p.statutory_paise AS statutoryPaise,p.statutory_due AS statutoryDue
  FROM pay_periods p JOIN proj_projects j ON j.company_id=p.company_id AND j.code=p.project_id
  WHERE j.deleted_at IS NULL AND p.company_id=? AND p.deleted_at IS NULL AND (?='all' OR p.project_id=?) AND (? IS NULL OR p.period_month=?)
  ORDER BY p.period_month DESC,p.project_id`,
    )
    .all(actor.companyId, projectId, projectId, month ?? null, month ?? null)
    .filter((p) => can(actor, payView, p));
  const list = deps.db.prepare(items + " AND p.id=? ORDER BY i.code");
  return {
    periods,
    rows: periods.flatMap((p) => list.all(actor.companyId, p.id)),
  };
}
export function withPay(deps) {
  const lookup = () =>
    deps.db.prepare(items + " AND i.id=? AND p.project_id=?");
  function resolver(chain, kind) {
    return {
      chain,
      canView(actor, id, projectId) {
        return (
          isEnabled(deps.db, payFlag, deps.config.mode, actor.companyId) &&
          can(actor, payView, { projectId }) &&
          lookup().get(actor.companyId, id, projectId)?.kind === kind
        );
      },
      details(doc) {
        return lookup().get(doc.company_id, doc.doc_id, doc.project_id);
      },
    };
  }
  const owner = componentOwner(deps);
  return {
    ...deps,
    revisionResolvers: { ...deps.revisionResolvers, [entityType]: owner },
    workflowResolvers: {
      ...withReports(deps).workflowResolvers,
      ...documentResolvers(deps),
      [entityType]: owner,
      HR_PAYROLL: resolver("HR_PAY", "wages"),
      PAY_OVERTIME: resolver("STANDARD_PROJECT_NO_MONEY", "overtime"),
    },
  };
}
export const pay = {
  code: "pay",
  routePrefix: "/pay",
  tables: [
    "pay_runs","pay_lines","pay_statement_details",
    "pay_periods",
    "pay_items",
    "pay_documents",
    "pay_components",
    "pay_run_components",
  ],
  mount(api, deps) {
    mountPages(api, deps);
    mountReports(api,deps);
    api.get(payHomePath, (req, res) =>
      res
        .set("Cache-Control", "no-store")
        .json({ data: payrollHome(deps, req.actor, req.query.projectId) }),
    );
    api.get(payPath, (req, res) =>
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: readPayroll(deps, req.actor, req.query) }),
    );
  },
};
