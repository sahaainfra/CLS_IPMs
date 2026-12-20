import { noBank } from "./bank.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { payView, authorize, readPayroll } from "./index.js";
import { isEnabled } from "../core/flags.js";
import { today, store } from "../updates/store.js";
import { runClose } from "../updates/close.js";
export const payHomePath = "/pay/home";
const steps = ["Attendance", "Calculate", "Check", "Approve", "Paid"];
const metrics = {
  payrollPaise: "Payroll total in the current pay period",
  attendanceGaps: "Unresolved attendance gaps in the current pay period",
  missingAccounts:
    "People in open bank transfer runs without a verified account",
  statutoryPaise: "PF and ESI due for the current pay period",
};
const status = {
  checking: "Progress",
  attendance: "Progress",
  calculate: "Progress",
  "fix needed": "Late",
  "needs approval": "Waiting",
  paid: "Done",
  approved: "Done",
  returned: "Late",
  withdrawn: "Done",
  rejected: "Done",
};
export function payrollHome(deps, a, projectId = "all", launch = false) {
  authorize(deps, a, payView);
  const { all, c } = store(deps, a);
  const available = all(
    "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    c,
  ).filter((p) => can(a, payView, { projectId: p.code }));
  const data = readPayroll(deps, a, { projectId });
  const bank = noBank(deps, a, projectId);
  for (const row of data.periods)
    row.missingAccounts = bank.byProject[row.projectId] || 0;
  const period =
    data.periods.find((p) => p.month <= today(deps).slice(0, 7))?.month ||
    data.periods[0]?.month;
  if (
    !launch &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, c) &&
    available.length &&
    can(a, "core.misclose.view")
  )
    runClose(deps, { companyId: c, userId: "scheduler" });
  return buildHome(a, {
    deps,
    module: "pay",
    projectId,
    sections: {
      clock: deps.clock,
      permission: payView,
      projects: available,
      load: ({ projects }) => {
        const periods = projects.map((p) =>
          data.periods.find(
            (r) => r.projectId === p.code && r.month === period,
          ),
        );
        const order = ["wages", "salary", "overtime", "cash", "statutory"];
        const rows = data.rows
          .filter((r) =>
            periods.some(
              (p) => p?.projectId === r.projectId && p.id === r.periodId,
            ),
          )
          .sort(
            (a, b) =>
              a.projectId.localeCompare(b.projectId) ||
              order.indexOf(a.kind) - order.indexOf(b.kind),
          );
        const tiles = Object.entries(metrics).map(([key, formula]) => {
          const values = periods.map((r) => r?.[key] ?? 0);
          return {
            key,
            permission: payView,
            values,
            value: values.reduce((sum, n) => sum + n, 0),
            formula,
            link: payHomePath + "?q=" + key,
          };
        });
        const work = rows.map((r) => {
          const state = status[r.state] || "Progress";
          return {
            ...r,
            project: r.projectId,
            permission: payView,
            meta: r.reference,
            status: state,
            label: state === "Progress" ? "In progress" : state,
            stepBar: { steps, at: Math.max(0, steps.indexOf(r.step)) },
            link:
              payHomePath +
              "?" +
              new URLSearchParams({
                project: r.projectId,
                id: r.id,
                tab: "record",
              }),
          };
        });
        const byProject = Object.fromEntries(
          projects.map(({ code }) => {
            const part = work.filter((r) => r.project === code);
            return [
              code,
              {
                open: part.filter((r) => r.status !== "Done").length,
                late: part.filter((r) => r.status === "Late").length,
              },
            ];
          }),
        );
        const chips = ["all", "late", "waiting", "done"].map((key) => ({
          key,
          count: work.filter(
            (r) => key === "all" || r.status.toLowerCase() === key,
          ).length,
        }));
        const chart = {
          titleKey: "Payroll cost (₹ L)",
          data: [
            ["Wages", "wages"],
            ["Staff", "staff"],
            ["PF and ESI", "contributions"],
          ].map(([label, k]) => [
            label,
            ...periods.map((r) => (r?.[k] || 0) / 10000000),
          ]),
        };
        return {
          tiles,
          work,
          chart,
          chips,
          extra: {
            available,
            byProject,
            period,
            periods: periods.filter(Boolean),
            canCreate: projects.some((p) =>
              can(a, "pay.payroll.create", { projectId: p.code }),
            ),
          },
        };
      },
    },
  });
}
