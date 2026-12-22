import { estimateReport } from "./reports.js";
import { mountPricing } from "./pricingRoutes.js";
import { mountPages } from "./pages.js";
import { terms } from "./documents.js";
import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { dashboardScope, estHome, list, resources } from "./home.js";
import { estimates, reprice } from "./service.js";
export const homeRoutes = [
  ["get", "/est/home"],
  ["get", "/est/reports"],
  ["get", "/est/reports/:key"],
  ["get", "/est/estimates"],
  ["get", "/est/estimates/:id/resources"],
  ["post", "/est/estimates"],
  ["post", "/est/estimates/:id/reprice"],
];
export function mountHome(api, deps) {
  mountPages(api, deps);
  mountPricing(api, deps);
  for (const [method, path] of homeRoutes)
    api[method](path, (req, res) => {
      const { actor, query, body, params } = req;
      res.set("Cache-Control", "private, no-store");
      if (path.startsWith("/est/reports"))
        return res.json({
          data: estimateReport(deps, actor, params.key, query),
        });
      if (path === "/est/home")
        return res.json({ data: estHome(deps, actor, query.projectId) });
      if (method === "get") {
        const g = dashboardScope(deps, actor, query.projectId);
        return res.json({
          data: params.id ? resources(g, params.id) : list(g, query),
        });
      }
      const projectId = body?.projectId;
      check(valid(projectId) && projectId !== "all", 422, "Choose a project");
      const g = dashboardScope(deps, actor, projectId);
      check(
        can(actor, params.id ? "est.estimate.edit" : "est.estimate.create", {
          projectId,
        }),
        403,
        "Estimate write denied",
      );
      const result = replay(deps, req, () => {
        let data;
        if (params.id) data = reprice(g, params.id, body.version);
        else {
          check(
            valid(body.title) && valid(body.region) && body.due >= today(deps),
            422,
            "Check title, region and due date",
          );
          const doc = estimates(deps, actor, projectId).document({
            kind: "ESTIMATE",
            ...terms(g, body),
          });
          data = { id: doc.id, code: doc.doc_no };
        }
        return { status: 200, body: { data } };
      });
      res.status(result.status).json(result.body);
    });
}
