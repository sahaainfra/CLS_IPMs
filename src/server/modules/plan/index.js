import "./calendarFeed.js";
import "./quantityProgress.js";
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
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { material, resource } from "./material.js";
import { planReport } from "./reports.js";
const resources = "plan.resource.view";
const extras = [
  ["get", "/plan/material-plan", resources],
  ["post", "/plan/material-plan", "plan.schedule.edit"],
  ["get", "/plan/activities/:id/resources", resources],
  ["put", "/plan/activities/:id/resources", "plan.schedule.edit"],
  ["get", "/plan/schedules/:id/loading", resources],
  ["get", "/plan/schedules/:id/print", "plan.schedule.print"],
  ["get", "/plan/reports", view],
  ["get", "/plan/reports/:key", view],
  ["get", "/plan/photos", "core.file.view"],
];
export const planRoutes = [
  ...extras,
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
    "resources",
    "material_plans",
    "material_lines",
    "code_masks",
    "lookaheads",
    "documents",
    "activities",
    "calendars",
    "links",
    "constraints",
    "commitments",
    "progress",
    "quantity_progress",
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
            method === "get" && !path.includes("activities/:id")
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
        if (extras.some((x) => x[1] === path)) {
          const q = method === "get" ? query : body;
          const run = () => {
            if (
              name === "reports" ||
              name === "reports/:key" ||
              name.endsWith("/print")
            )
              return planReport(
                deps,
                actor,
                req.params.id ? "programme" : req.params.key,
                {
                  ...q,
                  projectId: project,
                  ...(req.params.id ? { scheduleId: req.params.id } : {}),
                },
              );
            if (name === "photos") {
              const schedules = rows(g, "documents");
              const live = schedules.find(
                (d) => d.kind === "SCHEDULE" && d.state === "APPROVED",
              );
              const weekly =
                can(actor, "plan.weekly_plan.view", { projectId: project }) &&
                isEnabled(deps.db, "ff.plan.p1304", deps.config.mode, g.s.c) &&
                schedules
                  .filter(
                    (d) =>
                      d.kind === "WEEKLY" &&
                      d.state === "APPROVED" &&
                      !JSON.parse(d.payload).closed,
                  )
                  .sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
              const tasks = new Set(
                rows(g, "commitments")
                  .filter((c) => c.weekly_id === weekly?.id)
                  .map((c) => c.activity_id),
              );
              return {
                weekly: weekly?.id,
                activities: rows(g, "activities")
                  .filter((a) => a.schedule_id === live?.id)
                  .map(({ id, code, title, wbs_code }) => ({
                    id,
                    code,
                    title,
                    wbs_code,
                  }))
                  .sort(
                    (a, b) => Number(tasks.has(b.id)) - Number(tasks.has(a.id)),
                  ),
              };
            }
            check(g.projectId !== "all", 422, "Choose a project");
            if (method !== "get") scope(deps, actor, project, resources);
            if (name.endsWith("/resources"))
              return resource(g, req.params.id, method === "get" ? null : body);
            if (name.endsWith("/loading"))
              check(!q.by || q.by === "month", 422, "Choose monthly loading");
            return material(
              g,
              { ...q, scheduleId: req.params.id || q.scheduleId },
              method !== "get",
            );
          };
          if (method === "get") return res.json({ data: run() });
          const response = replay(deps, req, () => ({
            status: 200,
            body: { data: run() },
          }));
          return res.status(response.status).json(response.body);
        }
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
