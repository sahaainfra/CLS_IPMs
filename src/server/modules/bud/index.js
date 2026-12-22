import "./close.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { budgetHome, alerts } from "./home.js";
import {
  budgetScope,
  view,
  documents,
  own,
  describe,
  budgetMargin,
  phases,
  createBudgetService,
  changeBudget,
  ledgerConfig,
  submit,
} from "./service.js";
const make = "bud.budget.create",
  change = "bud.change.create";
export const budgetRoutes = [
  ...[
    "home",
    "budgets",
    "changes",
    "cost-alerts",
    "budgets/:id/margin",
    "budgets/:id",
    "check-config",
    "departments",
    "allocations",
  ].map((path) => ["get", "/bud/" + path, view]),
  ...[
    "generate",
    "budgets/:id/amend",
    "budgets/:id/phasing/generate",
    "budgets/:id/adjust",
    "check-config",
    "departments",
    "allocations",
  ].map((path) => ["post", "/bud/" + path, make]),
  ["post", "/bud/changes", change],
  ["post", "/bud/documents/:id/submit", view],
];
function read(g, path, id) {
  if (id) {
    const d = own(g, id);
    if (path.endsWith("/margin")) return budgetMargin(g, d);
    return {
      ...describe(g, d),
      ...(d.kind === "BUDGET"
        ? { margin: budgetMargin(g, d), phases: phases(g, d) }
        : {}),
    };
  }
  const rows = g.projects.flatMap((p) => {
    const ctx = { ...g, projectId: p.code };
    if (path === "/bud/cost-alerts")
      return alerts(ctx).map((r) => ({ ...r, projectId: p.code }));
    return documents(ctx)
      .filter((r) =>
        path === "/bud/changes"
          ? ["TRANSFER", "DRAWDOWN"].includes(r.kind)
          : r.kind ===
            {
              "/bud/budgets": "BUDGET",
              "/bud/check-config": "CONFIG",
              "/bud/departments": "DEPARTMENT",
              "/bud/allocations": "ALLOCATION",
            }[path],
      )
      .map((r) => {
        const row = describe(ctx, r);
        if (r.kind === "BUDGET") {
          const { lines, nodes, ...margin } = budgetMargin(ctx, r);
          return { ...row, margin };
        }
        return row;
      });
  });
  return {
    rows,
    projects: g.projects.map(({ code, name }) => ({ code, name })),
  };
}
export const bud = {
  code: "bud",
  routePrefix: "/bud",
  tables: ["bud_documents", "bud_lines", "bud_phases", "bud_cost_entries"],
  mount(api, deps) {
    for (const [method, path, right] of budgetRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "private, no-store");
        const { actor, query, params } = req,
          b = req.body || {};
        if (path === "/bud/home")
          return res.json({ data: budgetHome(deps, actor, query.projectId) });
        const scope = method === "get" ? query.projectId : b.projectId;
        let g = budgetScope(deps, actor, scope, right);
        let id = params.id;
        if (id) {
          const doc = g.s.one(
            "SELECT id,project_id FROM bud_documents WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
            g.s.c,
            id,
            /^\d+$/.test(id) ? "BUD-" + id.padStart(4, "0") : id,
          );
          check(doc, 404, "Record unavailable");
          check(
            g.projects.some((p) => p.code === doc.project_id),
            403,
            "Budget access denied",
          );
          g = { ...g, projectId: doc.project_id };
          id = doc.id;
        }
        if (method === "get") return res.json({ data: read(g, path, id) });
        check(
          valid(scope) && scope !== "all" && scope === g.projectId,
          422,
          "Select one project",
        );
        const response = replay(deps, req, () => {
          const svc = createBudgetService(g),
            doc = id && own(g, id);
          if (doc && b.version !== undefined)
            check(doc.version === b.version, 409, "Record changed");
          let saved;
          if (path.endsWith("/submit"))
            return {
              status: 200,
              body: { data: submit(g, doc, req.get("Idempotency-Key")) },
            };
          if (path === "/bud/generate") saved = svc.generate(b);
          else if (path === "/bud/changes") saved = changeBudget(g, b);
          else if (doc)
            saved = path.endsWith("/amend")
              ? svc.amend(doc, b)
              : path.endsWith("/adjust")
                ? svc.adjust(doc, b)
                : svc.phase(doc, b);
          else
            saved = ledgerConfig(
              g,
              {
                "/bud/check-config": "CONFIG",
                "/bud/departments": "DEPARTMENT",
                "/bud/allocations": "ALLOCATION",
              }[path],
              b,
            );
          return { status: 200, body: { data: describe(g, saved) } };
        });
        res.status(response.status).json(response.body);
      });
  },
};
