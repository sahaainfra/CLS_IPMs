import { reads, writes, readPages, writePage, guard } from "./routes.js";
import { can } from "../../platform/authz/index.js";
import { planHome, board } from "./home.js";
import { scope, rows, protocol, view } from "./service.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { replay } from "../../platform/http/idempotency.js";
const types = {
  "weekly-plans": "WEEKLY",
  delays: "DELAY",
};
export const planRoutes = [
  "home",
  ...Object.keys(types),
  "dependencies",
  "calendars",
  "progress",
].map((name) => ["get", "/plan/" + name, view]);
planRoutes.push(...reads, ...writes);
planRoutes.push(["post", "/plan/progress", "plan.schedule.edit"]);
function list(g, name) {
  if (!Object.hasOwn(types, name))
    return rows(g, name === "dependencies" ? "links" : name);
  return rows(g, "documents")
    .filter((d) => d.kind === types[name])
    .map((d) => {
      const payload = JSON.parse(d.payload);
      if (!can(g.actor, "bud.budget.view", { projectId: g.projectId })) {
        delete payload.savedPaise;
        delete payload.overheadPaise;
      }
      const lines =
        name === "weekly-plans"
          ? rows(g, "commitments").filter((x) => x.weekly_id === d.id)
          : [];
      return {
        ...d,
        payload,
        protocol: protocol(g, d),
        ...(lines.length
          ? {
              lines,
              ppc: Math.round(
                (100 * lines.filter((x) => x.done).length) / lines.length,
              ),
            }
          : {}),
      };
    });
}
export const plan = {
  code: "plan",
  routePrefix: "/plan",
  tables: [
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
        const g = scope(
          deps,
          actor,
          method === "get" ? query.projectId : body?.projectId,
          right,
        );
        const name = path.slice(6);
        guard(g, name);
        if (method === "get" && reads.some(([, p]) => p === path))
          return res.json({ data: readPages(g, name, query) });
        if (method === "get")
          return res.json({
            data: {
              rows: g.projects.flatMap((p) =>
                list({ ...g, projectId: p.code }, path.slice(6)),
              ),
            },
          });
        const response = replay(deps, req, () => {
          if (path !== "/plan/progress")
            return {
              status: 200,
              body: { data: writePage(g, name, body, right) },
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
