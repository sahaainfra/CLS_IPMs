import { permitted } from "../proj/commercial.js";
import {
  phasing,
  cashInput,
  saveBilling,
  setLag,
  phaseBudget,
} from "./phasing.js";
import { cashFlow } from "../../../client/modules/bud/cashFlow.js";
import { effect, compare, reasons } from "./changes.js";
import { preview, codes } from "./baseline.js";
import { financials, views, sharesOf } from "./views.js";
import { list, flag } from "../proj/commercial.js";
import "./close.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { budgetHome, alerts } from "./home.js";
import {
  budgetScope,
  newDoc,
  current,
  required,
  readiness,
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
const permissions = {
  changes: "change.view",
  "check-config": "check.view",
  departments: "dept_budget.view",
  allocations: "alloc.view",
};
export const budgetRoutes = [
  ...["phasing", "cashflow", "billing-plan"].map((p) => [
    "get",
    "/bud/budgets/:id/" + p,
    view,
  ]),
  ["put", "/bud/budgets/:id/billing-plan", "bud.budget.edit"],
  ["put", "/bud/budgets/:id/payment-lags", "bud.budget.edit"],
  ["put", "/bud/lines/:lineId/phasing", "bud.budget.edit"],
  ["get", "/bud/reasons", view],
  ["get", "/bud/compare", view],
  ["get", "/bud/compare/export", "bud.budget.export"],
  ["post", "/bud/changes/preview", change],
  ["post", "/bud/budgets/:id/submit", make],
  ["get", "/bud/budgets/:id/print", "bud.budget.print"],
  ["get", "/bud/project-options", make],
  ["get", "/bud/structure-options", make],
  ["get", "/bud/generate/preview", make],
  ["post", "/bud/generate/preview", make],
  ["get", "/bud/budgets/export", "bud.budget.export"],
  ["get", "/bud/budgets/print", "bud.budget.print"],
  ["get", "/bud/budgets/:id/views", view],
  ["get", "/bud/ledger", "bud.ledger.view"],
  ["get", "/bud/dept-report", "bud.dept_report.view"],
  ["get", "/bud/alloc/runs", "bud.alloc.view"],
  ["post", "/bud/alloc/runs", "bud.alloc.run"],
  ["post", "/bud/budgets/:id/reopen", "bud.budget.edit"],
  ["patch", "/bud/lines/:lineId", "bud.budget.edit"],
  ["post", "/bud/budgets/:id/lines", "bud.budget.edit"],
  ["post", "/bud/budgets/:id/import", "bud.budget.edit"],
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
  ].map((path) => [
    "get",
    "/bud/" + path,
    permissions[path] ? "bud." + permissions[path] : view,
  ]),
  ...[
    "generate",
    "budgets/:id/amend",
    "budgets/:id/phasing/generate",
    "budgets/:id/adjust",
    "check-config",
    "departments",
    "allocations",
  ].map((path) => [
    "post",
    "/bud/" + path,
    path.endsWith("/amend")
      ? "bud.budget.amend"
      : path === "check-config"
        ? "bud.check.configure"
        : path.endsWith("adjust")
          ? "bud.budget.edit"
          : make,
  ]),
  ["post", "/bud/changes", change],
  ["post", "/bud/documents/:id/submit", view],
];
function read(g, path, id, query) {
  if (path === "/bud/reasons") return { rows: reasons(g) };
  if (path === "/bud/changes/preview") return effect(g, query);
  if (path.startsWith("/bud/compare")) return compare(g, query);
  if (path.endsWith("project-options"))
    return { projects: g.projects.map(({ name, code }) => ({ name, code })) };
  if (path.endsWith("structure-options")) {
    check(g.projectId !== "all", 422, "Choose project");
    return {
      nodes: list(g, "proj_wbs").map(({ name, code }) => ({ name, code })),
      codes,
    };
  }
  if (path.endsWith("preview")) {
    check(g.projectId !== "all", 422, "Choose project");
    const data = preview(g, query);
    return { ...data, lines: data.lines.slice(0, 400) };
  }
  if (id) {
    const d = own(g, id);
    if (d.kind !== "BUDGET")
      required(
        g,
        {
          CONFIG: "bud.check.view",
          DEPARTMENT: "bud.dept_budget.view",
          ALLOCATION: "bud.alloc.view",
          RUN: "bud.alloc.view",
        }[d.kind] || "bud.change.view",
      );
    check(
      d.kind === "BUDGET" || path === "/bud/budgets/:id",
      422,
      "Select budget",
    );
    const m = d.kind === "BUDGET" ? financials(g, d, budgetMargin(g, d)) : null;
    if (path.endsWith("/phasing")) return phasing(g, d);
    if (path.endsWith("/billing-plan"))
      return { rows: cashInput(g, d).saved || [] };
    if (path.endsWith("/cashflow")) {
      const input = cashInput(g, d);
      return { input, plan: cashFlow(input) };
    }
    if (path.endsWith("/margin") || path.endsWith("/views")) {
      check(m, 422, "Select budget");
      return path.endsWith("/views") ? views(g, m, query.by) : m;
    }
    return {
      ...describe(g, d),
      ...(d.kind === "BUDGET"
        ? {
            margin: m,
            phases: phases(g, d),
            versions: documents(g, "BUDGET").map((x) => ({
              ...describe(g, x),
              pct: budgetMargin(g, x).marginPct,
            })),
            changes:
              flag(g, "ff.bud.p1202") && permitted(g, "bud.change.view")
                ? documents(g)
                    .filter(
                      (r) =>
                        r.parent_id === id &&
                        r.state === "APPROVED" &&
                        r.kind !== "BUDGET",
                    )
                    .map((x) => describe(g, x))
                : [],
            readiness: readiness(g, d),
          }
        : {}),
    };
  }
  const rows = g.projects.flatMap((p) => {
    const ctx = { ...g, projectId: p.code };
    if (path === "/bud/ledger") {
      const d = current(ctx),
        costs = list(ctx, "bud_cost_entries");
      if (!d) return [];
      const m = budgetMargin(ctx, d);
      const groups = Object.groupBy(
        m.lines,
        (l) => l.wbs_code || "Not allocated to WBS",
      );
      return [
        ...new Set([...Object.keys(groups), ...costs.map((c) => c.wbs_code)]),
      ].map((code) => {
        const amount = (kind) =>
          costs
            .filter((c) => c.kind === kind && c.wbs_code === code)
            .reduce((a, c) => a + c.amount_paise, 0);
        const budget = (groups[code] || []).reduce(
            (a, l) => a + l.amount_paise,
            0,
          ),
          committed = amount("COMMITTED"),
          actual = amount("ACTUAL");
        return {
          projectId: p.code,
          code,
          budget,
          committed,
          actual,
          balance: budget - committed - actual,
          variance: budget - actual,
        };
      });
    }
    if (path === "/bud/cost-alerts")
      return alerts(ctx).map((r) => ({ ...r, projectId: p.code }));
    return documents(ctx)
      .filter((r) =>
        path === "/bud/changes"
          ? ["TRANSFER", "DRAWDOWN", "REVISION", "VARIATION"].includes(r.kind)
          : r.kind ===
            {
              "/bud/budgets": "BUDGET",
              "/bud/check-config": "CONFIG",
              "/bud/departments": "DEPARTMENT",
              "/bud/dept-report": "DEPARTMENT",
              "/bud/alloc/runs": "RUN",
              "/bud/allocations": "ALLOCATION",
            }[path],
      )
      .map((r) => {
        const row = describe(ctx, r);
        if (r.kind === "BUDGET") delete row.details.boqItems;
        if (r.kind === "ALLOCATION") {
          row.details.shares = sharesOf(g, 10000, JSON.parse(r.payload));
          delete row.details.weights;
        }
        if (r.kind === "RUN")
          row.details.shares = row.details.shares.filter((x) =>
            g.projects.some((p) => p.code === x.projectId),
          );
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
  tables: [
    "bud_reason_codes",
    "bud_billing_plan",
    "bud_payment_lags",
    "bud_documents",
    "bud_lines",
    "bud_phases",
    "bud_cost_entries",
  ],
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
        const page = /change|compare/.test(path)
          ? 2
          : /ledger|check-config/.test(path)
            ? 3
            : /departments|dept-report|alloc/.test(path)
              ? 4
              : 1;
        check(flag(g, "ff.bud.p120" + page), 404, "Budget feature disabled");
        if (params.lineId) {
          const line = g.s.find("bud_lines", params.lineId);
          check(line && line.project_id === scope, 404, "Line unavailable");
          id = line.budget_id;
        }
        if (["/bud/budgets/export", "/bud/budgets/print"].includes(path)) {
          check(valid(query.id), 422, "Select budget");
          id = query.id;
        }
        if (id) {
          const doc = g.s.one(
            "SELECT id,project_id,kind FROM bud_documents WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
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
          const part =
            {
              TRANSFER: 2,
              DRAWDOWN: 2,
              REVISION: 2,
              VARIATION: 2,
              CONFIG: 3,
              DEPARTMENT: 4,
              ALLOCATION: 4,
              RUN: 4,
            }[doc.kind] || 1;
          check(flag(g, "ff.bud.p120" + part), 404, "Budget feature disabled");
          id = doc.id;
        }
        if (method === "post" && path.endsWith("/preview"))
          check(valid(scope) && scope !== "all", 422, "Choose project");
        if (method === "get" || path.endsWith("/preview"))
          return res.json({
            data: read(g, path, id, method === "get" ? query : b),
          });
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
          if (path.startsWith("/bud/budgets/") && doc)
            check(doc.kind === "BUDGET", 422, "Select a budget");
          if (path.endsWith("/submit"))
            return {
              status: 200,
              body: { data: submit(g, doc, req.get("Idempotency-Key")) },
            };
          if (path.endsWith("/phasing"))
            saved = phaseBudget(g, doc, b, params.lineId);
          else if (path.endsWith("/payment-lags")) saved = setLag(g, doc, b);
          else if (path.endsWith("/billing-plan")) {
            check(
              doc.kind === "BUDGET" &&
                doc.state === "DRAFT" &&
                doc.created_by === g.s.me,
              409,
              "Choose your own draft",
            );
            saved = saveBilling(g, doc, b.rows);
          } else if (path.endsWith("/reopen")) saved = svc.reopen(doc);
          else if (path === "/bud/alloc/runs") {
            const rule = own(g, b.ruleId);
            check(
              rule.kind === "ALLOCATION" &&
                rule.state === "APPROVED" &&
                Number.isSafeInteger(b.amountPaise) &&
                b.amountPaise > 0,
              422,
              "Check rule and amount",
            );
            const all = budgetScope(deps, actor, "all", "bud.alloc.run");
            check(
              all.projects.length ===
                g.s.one(
                  "SELECT COUNT(*) n FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
                  g.s.c,
                ).n,
              403,
              "All participating projects required",
            );
            saved = newDoc(
              g,
              "RUN",
              {
                shares: sharesOf(all, b.amountPaise, JSON.parse(rule.payload)),
              },
              b.amountPaise,
              b.reason,
              { parent: rule.id },
            );
          } else if (
            params.lineId ||
            path.endsWith("/lines") ||
            path.endsWith("/import")
          ) {
            check(
              doc.kind === "BUDGET" && doc.state === "DRAFT",
              409,
              "Start a revision",
            );
            const lines = params.lineId
              ? [{ ...b, id: params.lineId }]
              : path.endsWith("/lines")
                ? [b]
                : b.lines;
            check(
              Array.isArray(lines) &&
                lines.every((x) => x && (!x.id || params.lineId)),
              422,
              "Check line data",
            );
            saved = svc.adjust(doc, { lines, reason: b.reason });
          } else if (path === "/bud/generate") saved = svc.generate(b);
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
