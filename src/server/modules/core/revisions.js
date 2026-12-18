import { revisions } from "../../platform/revisions/index.js";
import { check } from "../eng/validators.js";
import { revisionDemo } from "./revisionDemo.js";
export const revisionRoutes = [
  ["get", "/revisions", "history", "core.revision.view"],
  ["get", "/revisions/compare", "compare", "core.revision.view"],
  ["get", "/revisions/:id", "get", "core.revision.view"],
  ["get", "/revision-reasons", "reasons", "core.revision.view"],
];
export const demoRoute = [
  "post",
  "/demo-revisions/:projectId",
  "start",
  "core.revision.create",
];
export const demoAction = [
  "post",
  "/demo-revisions/:projectId/:id/:action",
  "change",
  "core.revision.create",
];
export function mountRevisions(api, deps) {
  const service = revisions(deps);
  const demo = revisionDemo(deps);
  const routes =
    deps.config.demo && ["development", "test"].includes(deps.config.mode)
      ? [...revisionRoutes, demoRoute, demoAction]
      : revisionRoutes;
  for (const [method, path, action] of routes)
    api[method]("/core" + path, (req, res) => {
      res.set("Cache-Control", "no-store");
      check(req.actor, 401, "Sign in required");
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      if (action === "change") {
        check(req.is("application/json"), 415, "JSON required");
        const { projectId, id, action: operation } = req.params;
        check(
          ["submit", "cancel"].includes(operation),
          422,
          "Invalid operation",
        );
        const r = service.get(req.actor, id);
        check(
          r.entityType === "TEST_REVISION" && r.projectId === projectId,
          403,
          "Access denied",
        );
        return res.json({
          data: service[operation](req.actor, id, req.get("Idempotency-Key")),
        });
      }
      if (action === "start") {
        check(req.is("application/json"), 415, "JSON required");
        return res.json({
          data: demo.start(
            deps,
            req.actor,
            req.params.projectId,
            req.body,
            req.get("Idempotency-Key"),
          ),
        });
      }
      const query = req.query;
      const data = service[action](
        req.actor,
        action === "get"
          ? req.params.id
          : action === "reasons"
            ? query.entityType
            : query,
      );
      res.json({ data });
    });
}
