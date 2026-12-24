import { projPages } from "../src/client/modules/proj";
import { budPages } from "../src/client/modules/bud";
import { planPages } from "../src/client/modules/plan";

// Every registered Projects, Budget and Planning page, then the states that
// have no registry entry of their own: record tabs, new forms and open rows.
const registry = { proj: projPages, bud: budPages, plan: planPages };
const wide = ["/proj/map", "/proj/strip-chart", "/plan/approvals"];
const views = Object.entries(registry).flatMap(([module, entries]) =>
  [...new Set(entries.map((e) => e.path))].map((path) => ({
    path,
    module,
    suite: "LAY-D",
    user: "sravani.t",
    name: path.slice(1).replaceAll("/", "-"),
    project: path.endsWith("/home") || wide.includes(path) ? "all" : "LVR-A",
  })),
);
function variant(path, state, more = {}) {
  const screen = views.find((s) => s.path === path);
  if (!screen) throw new Error("No page at " + path);
  views.push({ ...screen, ...more, state, name: screen.name + "-" + state });
}
for (let i = 2; i <= 8; i++) variant("/proj/project", "tab" + i);
for (const key of [
  "issues",
  "risks",
  "meetings",
  "milestones",
  "changes",
  "work-packages",
  "team",
  "stakeholders",
  "locations",
  "action-tracker",
])
  variant("/proj/" + key, "new", { q: "new" });
variant("/proj/wizard", "edit", { q: "edit" });
for (const key of ["projects", "project-360", "portfolio", "money"])
  variant("/proj/" + key, "all", { project: "all" });
for (let i = 2; i <= 10; i++) variant("/bud/budget", "tab" + i);
variant("/bud/budget", "all", { project: "all" });
variant("/plan/schedules", "open");
variant("/plan/weekly", "trend");
variant("/plan/baselines", "revision", { project: "NH44-B" });
variant("/plan/milestones", "bridge", { project: "NH44-B" });

export const groupsD = Object.values(
  Object.groupBy(views, (p) => p.module),
).flatMap((list) => {
  const result = [];
  for (let i = 0; i < list.length; i += 10) result.push(list.slice(i, i + 10));
  return result;
});
export function addressD({ path, project, q }) {
  return path + "?" + new URLSearchParams({ project, ...(q ? { q } : {}) });
}
export async function openD(page, { path, state = "" }) {
  const root = page.locator(".frame .content");
  const tab = Number(state.replace("tab", "")) - 1;
  const target =
    tab > 0
      ? root
          .locator(
            path === "/bud/budget"
              ? ".budgetTabs .chips button"
              : ".projTabs button",
          )
          .nth(tab)
      : state === "open"
        ? root.locator(".workRow:visible").first()
        : state === "trend"
          ? root.locator(".planHead .chips button").last()
          : null;
  if (target) await target.click();
}

const selectors = {
  "bud-budget": ".treeTable .treeRow",
  "proj-money": ".projPage .stats > *",
  "proj-boq-mapping": ".projPage .panel",
  "bud-home": ".worklist .workRow",
  "bud-compare": ".budScroll tbody tr",
  "bud-reports": ".budPage .stats > *",
  "bud-generate": ".budPage .facts",
  "bud-check-settings": ".budScroll tbody tr",
  "bud-ledger": ".budLedgerCards > *, .budPage tbody tr",
  "plan-activities": ".planRecords > details",
  "plan-generate": ".planPages .fields label",
  "plan-critical": ".planRows tbody tr",
  "plan-programme": ".planRows tbody tr",
  "plan-variance": ".planRows tbody tr",
  "plan-milestones": ".milestoneRow",
  "plan-gantt": ".ganttRow",
  "plan-histogram": ".planBarRow",
  "plan-import": ".planPages .fields label",
  "plan-baselines": ".revCard",
  "plan-lookahead": ".weekBoard .planTask",
  "plan-constraints": ".planRegisterRow",
  "plan-weekly": ".promise",
  "plan-delays": ".planTask",
  "plan-tia": ".planPages .fields",
  "plan-calendars": ".planPages .fields",
  "plan-delay-summary": ".planFacts",
  "plan-material-plan": ".materialGrid article",
  "plan-photos": ".proofGrid button",
  "plan-reports": ".stats > *",
  "plan-schedule": ".planHome form",
};
// Home, dashboard, report and record pages open with their figures, so they
// have the figure-page start. Everything else is measured as a list.
const figures = new Set([
  "proj-project",
  "proj-project-360",
  "proj-portfolio",
  "proj-money",
  "proj-reports",
  "proj-risk-dashboard",
  "bud-budget",
  "bud-reports",
  "bud-compare",
  "plan-gantt",
  "plan-weekly",
  "plan-baselines",
  "plan-photos",
  "plan-reports",
  "plan-material",
  "plan-approvals",
]);
export function metricD({ name, module, state, path }) {
  const page = path.slice(1).replaceAll("/", "-");
  let selector = selectors[page];
  if (state?.startsWith("tab"))
    selector = module === "bud" ? ".budgetTabs ~ *" : ".projTabs ~ *";
  else if (state === "new" || state === "edit") selector = ".projFields";
  else if (state === "open") selector = ".planFacts";
  else if (state === "trend") selector = ".planHome .panel";
  else if (!selector)
    selector = {
      proj: ".workRow, .projCard, .projPage article, .projFields, .riskMetrics button, .stats button",
      bud: ".workRow, .budPage .panel",
      plan: ".workRow, .planLine",
    }[module];
  return {
    selector,
    figures: name.endsWith("-home") || figures.has(page) || state === "open",
  };
}
