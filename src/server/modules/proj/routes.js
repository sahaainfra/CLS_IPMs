import { projectPages } from "../../../shared/projectPages.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { access, decision, enabled } from "./provision.js";
import { saveRecord } from "./service.js";
import { readPage } from "./reads.js";
import { projectHome } from "./home.js";
const operations = projectPages.flatMap((p) => [
  ...(p.key === "projects" ? [] : [["get", p.path, p.key]]),
  ...(p.kind && !["baseline-packs", "work-packages"].includes(p.key)
    ? [["post", p.path, p.key]]
    : []),
]);
export const projectRoutes = [
  ...operations,
  ["post", "/proj/projects", "projects"],
];
export function mountProjects(api, deps, createProject, checkCreate) {
  for (const [method, path, key] of projectRoutes)
    api[method](path, (req, res) => {
      const { actor, query, body } = req;
      res.set("Cache-Control", "private, no-store");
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
            !body.action || body.action === "submit",
          );
      const result = replay(deps, req, () => {
        let data;
        if (create) data = { id: createProject(deps.db, actor, body) };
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
