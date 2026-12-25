import { plantPages } from "../src/client/modules/plant";
import { rmcPages } from "../src/client/modules/rmc";
import { operationsPages } from "../src/client/modules/ops";
import { estPages } from "../src/client/modules/est";
import { mdmPages } from "../src/client/modules/mdm";
import { rateTabs, recordPath } from "../src/client/modules/mdm/ratePaths";

const rates = new Set([...rateTabs.map(([path]) => path), recordPath]);
const roles = {
  "/admin/approval-matrix": "sridhar.v",
  "/plant/home": "mahesh.r",
  "/plant/reports": "srinu.m",
  "/plant/machine-rates": "srinu.m",
  "/rmc/reports": "mahesh.r",
  "/rmc/home": "mahesh.r",
};
const registry = {
  plant: [plantPages, "ganesh.p"],
  rmc: [rmcPages, "ravi.t"],
  ops: [operationsPages, "it.admin"],
  est: [
    [...estPages, ...mdmPages.filter((p) => rates.has(p.path))],
    "lakshmi.k",
  ],
};
const views = Object.entries(registry).flatMap(([module, [entries, actor]]) =>
  [...new Set(entries.map((e) => e.path))].map((path) => ({
    path,
    module,
    suite: "LAY-C",
    user: roles[path] || actor,
    name: path.slice(1).replaceAll("/", "-"),
  })),
);
function variant(path, state) {
  const screen = views.find((s) => s.path === path);
  if (screen) views.push({ ...screen, state, name: screen.name + "-" + state });
}
for (const state of ["record", "filter-sheet", "no-results", "unavailable"])
  variant("/plant/equipment", state);
for (const key of [
  "plants",
  "mix-designs",
  "batches",
  "transfer-rates",
  "delivery-tickets",
])
  variant("/rmc/" + key, "entry");
variant("/rmc/plants", "plant-detail");
variant("/admin/it-requisitions", "raise");
const raise = views.find((v) => v.state === "raise");
if (raise) raise.user = "ramesh.p";
variant(recordPath, "builder");
variant("/est/estimate", "pricing");
variant("/est/takeoff", "drawing");
variant("/est/estimate", "summary");
export const groupsC = Object.values(
  Object.groupBy(views, (p) => p.module + "/" + p.user),
).flatMap((list) => {
  const result = [];
  for (let i = 0; i < list.length; i += 12) result.push(list.slice(i, i + 12));
  return result;
});
export async function addressC(page, screen) {
  const { path, module, user } = screen;
  let project =
    module === "ops" || path.endsWith("/home") || path === "/est/reports"
      ? "all"
      : user === "srinu.m" || ["/est/review", "/est/import"].includes(path)
        ? "NH44-B"
        : "LVR-A";
  if (screen.state === "raise") project = "LVR-A";
  const params = new URLSearchParams({ project });
  const get = async (url) =>
    (await (await page.request.get("/api/v1/" + url)).json()).data;
  if (screen.state === "entry") params.set("tab", "new");
  if (screen.state === "plant-detail") {
    const list = await get("rmc/plants?projectId=" + project);
    params.set("id", list.rows[0].id);
  }
  if (screen.state === "record") {
    const list = await get("plant/equipment?projectId=" + project);
    params.set("id", list.rows.find((r) => r.code).id);
  }
  if (path === "/plant/record") {
    const list = await get("plant/list?projectId=LVR-A&filter=machinesOnSite");
    params.set("id", list.rows[0].id);
  }
  if (screen.state === "builder") params.set("id", "new");
  if (screen.state === "summary" || screen.state === "drawing")
    params.set("tab", screen.state);
  if (screen.state === "pricing") params.set("project", (project = "NH44-B"));
  if (["/est/estimate", "/est/import", "/est/review"].includes(path)) {
    const list = await get("est/estimates?projectId=" + project);
    params.set(
      "id",
      list.rows.find(
        (r) => r.code === (project === "LVR-A" ? "EST-0012" : "EST-0015"),
      ).id,
    );
  }
  return path + "?" + params;
}

const selectors = {
  "est-estimate": ".priceGrid",
  "est-estimate-new": ".estForm",
  "est-rates": ".rateTable tbody tr",
  "est-reports": ".reportTiles > button",
  "est-compare": "article.estLine",
  "est-resources": "article.estLine",
  "est-mto-delta": "article.estLine",
  "est-mto-explosion": "article.estLine",
  "est-review": ".estCheck",
  "est-import": ".estPages > section.panel",
  "est-bid-price": ".estBid",
  "est-bbs-sheet": ".estSheet",
  "est-takeoff": ".estSheet",
  "est-bbs-summary": ".estSummary tbody tr",
  "admin-rate-analyses-analysis": ".raPages > details",
  "admin-rate-analyses-impact": ".raImpact",
  "admin-schedule-of-rates": ".raBooks button",
  "admin-super": ".opsMetrics button",
  "admin-backups": ".ops .entry",
  "admin-it-requisitions": ".ops .panel",
  "rmc-control": ".rmcQueue .workRow",
  "rmc-power-staff": ".energyPair > section",
  "rmc-reports": ".rmcOps .panel.padBox",
  "rmc-consumption": ".rmcWeights tbody tr",
  "admin-approval-matrix": ".plantChain li",
  // Cards on a phone, a table on a desktop.
  "plant-service-visits": ".visits .workRow,.visitTable tbody tr",
  "plant-service-bills": ".visits .workRow,.visitTable tbody tr",
  "plant-reports": ".reportStats > *",
  "plant-machine-rates": ".plantMetric",
  "plant-record": ".plantRegister article",
  "plant-gantt": ".plantBoard tbody tr",
  "plant-capacity": ".plantBoard tbody tr",
  "plant-hire-bill": ".rentCards article",
  "plant-fuel-dip": ".plantMetric",
  "plant-fuel-reports": ".plantMetric",
  "plant-fuel-tanks": ".plantMetric",
  "plant-fuel-anomalies": ".plantOps section form",
};
export function metricC({ name, state }) {
  if (state === "record") return { selector: ".plantRegister header.panel" };
  if (state === "unavailable")
    return { selector: ".plantRegister [role=alert]" };
  if (state === "entry") return { selector: ".rmcEntry" };
  if (state === "raise") return { selector: ".ops form.panel" };
  if (state === "plant-detail") return { selector: ".rmcDetail" };
  if (state === "builder") return { selector: ".raPages .priceFields" };
  if (state === "summary") return { selector: ".estRecords > section.panel" };
  if (state === "drawing") return { selector: ".estDrawing" };
  if (state === "pricing") return { selector: ".priceGrid" };
  if (state) return { selector: null };
  const form =
    name.endsWith("-new") ||
    ["plant-log-entry", "plant-fuel-issue"].includes(name);
  const selector =
    selectors[name] ||
    (form ? ".plantRegister form:not(.plantFilters)" : ".workRow");
  return {
    selector,
    figures:
      name.endsWith("-home") ||
      (name.includes("fuel-") && name !== "plant-fuel-issues") ||
      [
        "est-reports",
        "admin-super",
        "rmc-power-staff",
        "rmc-reports",
        "plant-reports",
        "plant-machine-rates",
        "plant-hire-bill",
      ].includes(name),
  };
}
