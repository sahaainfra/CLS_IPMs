import {
  fieldRoutes,
  revisionRoutes,
  reads,
  writes,
  readPages,
  writePage,
  guard,
} from "./routes.js";
import { compareBaselines } from "./revisions.js";
import { planHome, board } from "./home.js";
import { scope, rows, view } from "./service.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { replay } from "../../platform/http/idempotency.js";
export const planRoutes = [
  ...["home", "dependencies", "progress"].map((name) => [
    "get",
    "/plan/" + name,
    view,
  ]),
  ...reads,
  ...writes,
  ...fieldRoutes,
  ...revisionRoutes,
  ["post", "/plan/progress", "plan.schedule.edit"],
];
export const plan = {
  code: "plan",
  routePrefix: "/plan",
  tables: [
    "code_masks",
    "lookaheads",
    "documents",
    "activities",
    "calendars",
    "links",
    "constraints",
    "commitments",
    "progress",
  ].map((t) => "plan_" + t),
  mount(api, deps) {
    for (const [method, path, right] of planRoutes)
      api[method](path, (req, res) => {
        const { actor, query, body } = req;
        res.set("Cache-Control", "no-store");
        if (path === "/plan/home")
          return res.json({ data: planHome(deps, actor, query.projectId) });
        let project = method === "get" ? query.projectId : body?.projectId;
        if (path === "/plan/baselines/compare" && actor?.userId) {
          check(
            typeof query.a === "string" &&
              typeof query.b === "string" &&
              query.a !== query.b,
            422,
            "Choose two revisions",
          );
          if (project == null)
            project = deps.db
              .prepare(
                "SELECT project_id FROM plan_documents WHERE company_id=? AND id=? AND kind='BASELINE' AND deleted_at IS NULL",
              )
              .get(actor.companyId, query.a)?.project_id;
          check(project && project !== "all", 404, "Choose one project");
        }
        if (req.params.id && project == null && actor?.userId) {
          const sql =
            method === "get"
              ? "SELECT project_id FROM plan_documents WHERE company_id=? AND id=? AND kind='SCHEDULE' AND deleted_at IS NULL"
              : "SELECT project_id FROM plan_activities WHERE company_id=? AND id=? AND deleted_at IS NULL";
          project = deps.db
            .prepare(sql)
            .get(actor.companyId, req.params.id)?.project_id;
          check(project, 403, "Planning access denied");
        }
        if (method !== "get")
          check(
            body && typeof body === "object" && !Array.isArray(body),
            422,
            "Invalid planning request",
          );
        const g = scope(deps, actor, project, right);
        const name = path.slice(6);
        guard(g, name);
        if (name === "baselines/compare")
          return res.json({ data: compareBaselines(g, query) });
        if (method === "get" && !["dependencies", "progress"].includes(name)) {
          const route = req.params.id ? name.split("/").at(-1) : name;
          return res.json({
            data: readPages(
              g,
              route,
              req.params.id ? { ...query, scheduleId: req.params.id } : query,
            ),
          });
        }
        if (method === "get")
          return res.json({
            data: {
              rows: g.projects.flatMap((p) =>
                rows(
                  { ...g, projectId: p.code },
                  name === "dependencies" ? "links" : name,
                ),
              ),
            },
          });
        const response = replay(deps, req, () => {
          if (path !== "/plan/progress")
            return {
              status: 200,
              body: {
                data: writePage(
                  g,
                  name,
                  {
                    ...body,
                    projectId: project,
                    activityPathId: req.params.id,
                  },
                  right,
                ),
              },
            };
          const { day, actualBp } = body || {};
          check(
            g.projectId !== "all" &&
              date(day) &&
              Number.isInteger(actualBp) &&
              actualBp >= 0 &&
              actualBp <= 10000,
            422,
            "Check date and progress",
          );
          const doc = board(g)?.schedule;
          check(doc, 409, "Approved schedule required");
          const latest = rows(g, "progress")
            .filter((x) => x.schedule_id === doc.id)
            .sort((a, b) => b.day.localeCompare(a.day))[0];
          check(
            !latest || (day > latest.day && actualBp >= latest.actual_bp),
            409,
            "Choose a later day and cumulative progress",
          );
          const id = g.s.save("plan_progress", {
            project_id: g.projectId,
            schedule_id: doc.id,
            day,
            actual_bp: actualBp,
          });
          return { status: 200, body: { data: { id } } };
        });
        res.status(response.status).json(response.body);
      });
  },
};
