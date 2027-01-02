import { core } from "../src/client/modules/core";
import { hr } from "../src/client/modules/hr";
import { iam } from "../src/client/modules/iam";
import { mdmPages } from "../src/client/modules/mdm";
import { operationsPages } from "../src/client/modules/ops";
import { calendarPages } from "../src/client/modules/calendar";
import { themePage } from "../src/client/modules/theme";
import { payPages, reportPages } from "../src/client/modules/pay";
import { workflowPage } from "../src/client/modules/workflow";
import { filePage } from "../src/client/modules/files";
import { revisionPage } from "../src/client/modules/revisions";

// Keep the live registries in the matrix. Additional entries are shell routes,
// overlays and secondary states, which do not have their own registry entries.
const modules = {
  hr: [...hr, "/hr/cover"],
  pay: [...payPages, ...reportPages],
  iam: [...iam, "/admin/dashboards"],
  core: [...core, "/admin/approval-matrix", ...calendarPages],
  ops: [...operationsPages, themePage],
  mdm: [...mdmPages, "/admin/master-data/common/pay-components"],
  work: [
    "/home",
    "/work",
    workflowPage,
    filePage,
    revisionPage,
    "/field/scan",
    "/agentic",
    "/my-day",
    "/collab/messages",
    "/reports",
    "/mis-close",
    "/me",
  ],
};
const actors = {
  hr: "suresh.k",
  pay: "swathi.g",
  iam: "admin.cls",
  core: "sridhar.v",
  ops: "it.admin",
  mdm: "gopal.r",
  work: "mahesh.r",
  auth: "",
};
const otherRoles = {
  "/expenses/approvals": "mahesh.r",
  "/admin/company-holidays": "suresh.k",
  // Who may bring a book in from Excel.
  "/admin/schedule-of-rates/import": "lakshmi.k",
  "/admin/master-data/common/pay-components": "swathi.g",
};
const screens = [];
function add(
  module,
  path,
  name = path.slice(1).replaceAll("/", "-"),
  state = "",
) {
  screens.push({
    module,
    path,
    name,
    state,
    user: otherRoles[path] ?? actors[module],
  });
}
for (const [module, entries] of Object.entries(modules)) {
  for (const entry of entries)
    add(module, typeof entry === "string" ? entry : entry.path);
}
for (const name of ["menu", "search", "capture", "notifications"])
  add("work", "/home", name, name);
for (const name of ["proofs", "filters", "empty", "error"])
  add("hr", "/hr/employees", "employee-" + name, name);
add("iam", "/admin/organisation", "admin-designations", "designation");
for (const phase of [
  "credentials",
  "pin",
  "mfa",
  "enrol",
  "backup",
  "forgot",
  "reset",
  "password",
])
  add("auth", phase, phase === "credentials" ? "signin" : "signin-" + phase);

const metrics = {
  home: ".homeList .workRow",
  work: ".worklist .workRow",
  reports: ".worklist .workRow",
  "admin-dashboards": ".worklist .workRow",
  "work-approvals": ".wfInbox .wfItem",
  "work-revisions": ".revHistory li",
  agentic: ".worklist .workRow",
  "my-day": ".dailyGroups .workRow",
  "mis-close": ".tiles > *",
  "admin-approval-matrix": ".plantChain li",
  "admin-designations": ".iamGrid section",
  calendar: ".calDay",
  "admin-holidays": ".calRow",
  "admin-company-holidays": ".calFestival",
  "admin-super": ".opsMetrics button",
  "admin-backups": ".entry",
  hr: ".hrGrid > section",
  "hr-onboarding": ".induction",
  "hr-requisitions": ".worklist .workRow",
  "admin-items-reports": ".reportTiles > *",
  "admin-schedule-of-rates": ".sorBook",
  "admin-schedule-of-rates-cost-index": ".sorIndexes tbody tr",
  "admin-partners-settings": ".partnerOption",
  "admin-master-data-common-pay-components": ".masterList article",
  "payroll-reports": ".payCharts",
  "payroll-costs": ".payCharts",
  "payroll-my-payslips": ".paySlips details",
  "payroll-statement-runs": ".workRow",
  "payroll-warnings": ".payRecord",
};
const nonLists = new Set(
  "welcome account-profile account-security account-sessions admin-security-policy admin-items-new admin-items-item admin-rate-analyses-analysis admin-rate-analyses-impact admin-schedule-of-rates-book admin-schedule-of-rates-import admin-partners-partner admin-partners-new admin-it-requisitions admin-theme work-files field-scan collab-messages me admin-company-settings hr-cover hr-employees-employee hr-employees-new hr-requisitions-requisition hr-requisitions-new hr-recruitment-candidate hr-offers-offer hr-attendance-shifts-shift hr-attendance-policies-policy hr-attendance-assignment att-punch att-crew-punch att-kiosk att-regularisation att-overtime leave-apply labour-workers-new labour-workers-worker labour-contractors-contractor expenses-claim expenses-travel expenses-advance exit-resign exit-separation grievances-new grievances-grievance payroll-my-statement".split(
    " ",
  ),
);
export function layoutMetric({ module, name, state, path }) {
  if (
    module === "auth" ||
    (state && state !== "designation") ||
    nonLists.has(name)
  )
    return {};
  let selector = metrics[name];
  if (name.endsWith("-home")) selector = ".worklist .workRow";
  if (!selector) {
    if (module === "hr") selector = ".peopleGrid > article";
    else if (module === "pay")
      selector = payPages.some((p) => p.path === path)
        ? ".payRow"
        : ".payCards article, .payGrid tbody tr";
    else selector = ".workRow";
  }
  const figures =
    name.endsWith("-home") ||
    [
      "home",
      "calendar",
      "work",
      "reports",
      "admin-dashboards",
      "mis-close",
      "agentic",
      "hr",
      "admin-super",
      "admin-items-reports",
      "payroll-costs",
      "payroll-reports",
    ].includes(name);
  return { selector, figures };
}
export const layoutGroups = Object.values(
  Object.groupBy(screens, (p) => p.user + "/" + p.module),
).flatMap((pages) => {
  const groups = [];
  for (let i = 0; i < pages.length; i += 15)
    groups.push(pages.slice(i, i + 15));
  return groups;
});
