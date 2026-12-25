import {procHome} from "../proc/home.js";
import {invHome} from "../inv/home.js";
import {subHome} from "../ctr/home.js";
import {financeHome} from "../fin/home.js";
import {planHome} from "../plan/home.js";
import {setupPath} from "../../../shared/finance.js";
import {budgetHome} from "../bud/home.js";
import {projectHome} from "../proj/home.js";
import {estHome} from "../est/home.js";
import {siteSummary} from "../rmc/reads.js";
import {can} from "../../platform/authz/index.js";
import {rmcHome} from "../rmc/home.js";
import { plantHome } from "../plant/home.js";
import {mdmHome} from "../mdm/home.js";
import {payHomePath,payrollHome} from "../pay/home.js";
import { closeSummary } from "../updates/dashboard.js";
import { hrHome, hrHomePath } from "../hr/home.js";
import { iamHome } from "../iam/home.js";
import { coreHome, homePath } from "../core/home.js";
import { workspace } from "./navigation.js";
import { uiHome } from "./home.js";
export const homeRoutes = [
  ["/home", "ui.home.view"],
  ["/launchpad", "ui.home.view"],
  ["/home/needs-you", "ui.home.view"],
];
export function mountHome(api, deps, prefix) {
  const home = uiHome(deps);
  for (const [path] of homeRoutes)
    api.get(prefix + path, (req, res) => {
      res.set("Cache-Control", "no-store");
      const data = home(req.actor, req.query.projectId);
      if (path === "/launchpad") {
        const { entries } = workspace(deps, req.actor, req.query.projectId);
        for (const [path, module, load] of [
          [homePath, "company", coreHome],
          ["/iam/home", "iam", iamHome],
          [hrHomePath, "hr", hrHome],
          ["/proj/home","proj",(d,a,p)=>projectHome(d,a,p,true)],
          ["/bud/home","bud",(d,a,p)=>budgetHome(d,a,p,true)],
          ["/proc","proc",(d,a,p)=>procHome(d,a,p,true)],
          ["/inv","inv",(d,a,p)=>invHome(d,a,{projectId:p},true)],
          ["/ctr/sub","ctr",(d,a,p)=>subHome(d,a,p,true)],
          [setupPath,"fin",(d,a,p)=>financeHome(d,a,p,true)],
          ["/plan/home", "plan", (d, a, p) => planHome(d, a, p, true)],
          ["/est/home","est",(d,a,p)=>estHome(d,a,p,true)],
          ["/rmc/home","rmc",(d,a,p)=>can(a,"rmc.register.view",{projectId:p==="all"?undefined:p})?rmcHome(d,a,p,true):siteSummary(d,a,p)],
          ["/plant/home","plant",(d,a,p)=>plantHome(d,a,p,true)],
          ["/mdm/home","mdm",(d,a,p)=>mdmHome(d,a,p,true)],
          [payHomePath,"pay",(d,a,p)=>payrollHome(d,a,p,true)],
        ]) {
          if (!entries.some((e) => e.path === path)) continue;
          const setup = load(deps, req.actor, req.query.projectId);
          data.byModule[module] = Object.values(setup.byProject).reduce(
            (sum, p) => ({ open: sum.open + p.open, late: sum.late + p.late }),
            { open: 0, late: 0 },
          );
        }
        const modules = launchpad(entries, data);
        return res.json({ data: { modules, asOf: data.asOf } });
      }
      res.json({
        data:
          path === "/home"
            ? data
            : {
                items: data.work.filter((r) => !r.done),
                completedApprovals: data.work.filter(
                  (r) => r.done && r.kind === "approval",
                ),
                close: closeSummary(
                  deps,
                  req.actor,
                  data.projects.map((p) => p.code),
                  "ui",
                ),
                projects: data.projects,
                tiles: data.tiles,
                byModule: data.byModule,
                totals: data.totals,
                asOf: data.asOf,
              },
      });
    });
}
// Known destinations that differ from the module prefix in their permission.
const modulesByPath = {
  [setupPath]: "fin",
  "/home": "ui",
  "/ctr/sub": "ctr",
  "/work": "ui",
  "/work/files": "core",
  "/work/approvals": "workflow",
  "/work/revisions": "revisions",
  "/my-day": "hr",
  "/collab/messages": "msg",
  "/safety": "hse",
  "/quality": "quality",
  "/reports": "reports",
  "/tenders": "tenders",
  "/core/home": "company",
  "/drawings": "drawings",
  "/admin/dashboards": "admin",
};
function launchpad(entries, data) {
  return entries
    .filter(
      ({ menu, path }) =>
        menu &&
        (modulesByPath[path] ||
          path.endsWith("/home") ||
          (/^\/[^/]+$/.test(path) && path !== "/welcome")),
    )
    .map(({ path, name, icon, permission }) => {
      const module = modulesByPath[path] ?? permission.split(".")[0];
      // Personal work and approvals span module boundaries. All other counts
      // come from the same scoped aggregation used by the Home service.
      let { open, late } = data.byModule[module] ?? { open: 0, late: 0 };
      if (module === "ui") {
        open = data.totals.needsYou;
        late = data.totals.lateItems;
      }
      if (module === "workflow") {
        const approvals = data.work.filter(
          (r) => !r.done && r.kind === "approval",
        );
        open = approvals.length;
        late = approvals.filter((r) => r.late).length;
      }
      return { path, name, icon, module, open, late };
    });
}
