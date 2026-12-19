import { check } from "../eng/validators.js";
import { readStaff, writeStaff, view, manage } from "./staff.js";
export const hrRoutes = [
  ["get", "/overview", "overview", view],
  ["get", "/workforce", "workforce", view],
  ["get", "/employees", "employees", view],
  ["get", "/employees/options", "options", manage],
  ["get", "/employees/:id", "employee", view],
  ["post", "/employees", "createEmployee", manage],
  ["put", "/employees/:id", "editEmployee", manage],
  ["get", "/requisitions", "requisitions", view],
  ["get", "/requisitions/:id", "requisition", view],
  ["post", "/requisitions", "createRequisition", manage],
  ["put", "/requisitions/:id", "editRequisition", manage],
  ["post", "/requisitions/:id/submit", "submit", manage],
].map(([method, path, ...rest]) => [method, "/hr" + path, ...rest]);
export function mountHrRoutes(api, deps) {
  for (const [method, path, action] of hrRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get")
        return res.json(
          readStaff(deps, req.actor, action, req.query, req.params.id),
        );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      check(req.is("application/json"), 415, "JSON required");
      res.json({
        data: writeStaff(
          deps,
          req.actor,
          action,
          req.body,
          req.get("Idempotency-Key"),
          req.params.id,
        ),
      });
    });
}
