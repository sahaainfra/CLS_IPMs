import {reportRoutes,readReport} from "./reports.js";
import { commercialRoutes, commercialScope } from "./commercialRoutes.js";
import { contractRoutes, contractAction, contractScope } from "./contracts.js";
import { importBoq, mapBoq } from "./boq.js";
import { complete } from "./coordination.js";
import { projectPages } from "../../../shared/projectPages.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { access, decision, enabled } from "./provision.js";
import { saveRecord } from "./service.js";
import { readPage } from "./reads.js";
import { projectHome } from "./home.js";
const operations = projectPages.flatMap((p) => [
  ...(["projects", "money"].includes(p.key) ? [] : [["get", p.path, p.key]]),
  ...(p.kind &&
  ![
    "baseline-packs",
    "work-packages",
    "boq-reports",
    "meetings",
    "risks",
    "issues",
  ].includes(p.key)
    ? [["post", p.path, p.key]]
    : []),
]);
export const projectRoutes = [
  ...reportRoutes,
  ...commercialRoutes,
  ...operations,
  ...contractRoutes,
  ["post", "/proj/projects", "projects"],
];
export function mountProjects(api, deps, createProject, checkCreate) {
  for (const [method, path, key] of projectRoutes)
    api[method](path, (req, res) => {
      const { actor, query, body } = req;
      res.set("Cache-Control", "private, no-store");
      if(reportRoutes.some(r=>r[2]===key))return res.json({data:readReport(deps,req,key)});
      const route = commercialRoutes.find(
        (r) => r[0] === method && r[1] === path,
      );
      if (
        route ||
        contractRoutes.some((r) => r[2] === key) ||
        (key === "projects" && body?.basics)
      ) {
        const operation = key === "projects" ? "create" : key;
        const scope = route
          ? commercialScope(deps, req, route)
          : contractScope(deps, req, operation);
        const run = route
          ? scope
          : () => contractAction(scope, req, operation, createProject);
        if (method === "get") return res.json({ data: run() });
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: run() },
        }));
        return res.status(result.status).json(result.body);
      }
      if (method === "get") {
        const data =
          key === "home"
            ? projectHome(deps, actor, query.projectId)
            : readPage(access(deps, actor, key, query.projectId), query);
        return res.json({ data });
      }
      check(actor?.userId, 401, "Sign in required");
      check(enabled(deps, actor.companyId), 404, "Projects disabled");
      const create = key === "projects";
      if (create) checkCreate(actor, body?.code);
      else check(valid(body?.projectId), 422, "Choose a project");
      const g = create
        ? null
        : access(
            deps,
            actor,
            key,
            body.projectId,
            ["boq-import", "boq-mapping"].includes(key) || !body.action,
          );
      const result = replay(deps, req, () => {
        let data;
        if (create) data = { id: createProject(deps.db, actor, body) };
        else if (key === "boq-import") data = importBoq(g, body);
        else if (key === "boq-mapping") data = mapBoq(g, body);
        else if (body.action === "complete") data = complete(g, body);
        else if (body.action) {
          check(
            !["WBS", "SITE"].includes(g.page.kind),
            422,
            "No workflow for this master",
          );
          const p = decision(
            g,
            body,
            req.get("Idempotency-Key"),
            req.sessionId,
          );
          data = { id: body.id, state: p.status };
        } else data = saveRecord(g, body);
        return { status: 200, body: { data } };
      });
      res.status(result.status).json(result.body);
    });
}
