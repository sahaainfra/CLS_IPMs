import { budgetReport } from "./reports.js";
import {
  ledger,
  availability,
  materialQuantities,
  gate,
  controls,
  acknowledge,
} from "./ledger.js";
import { history, changeRates } from "./revisions.js";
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
import { runMonth } from "./overheads.js";
import { list, flag } from "../proj/commercial.js";
import "./close.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { store } from "../updates/store.js";
import { budgetHome } from "./home.js";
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
const askers = {
  PR: ["proc.indent.create"],
  ALLOC: ["inv.req.create", "inv.req.allocate"],
  ISSUE: ["inv.issue.create"],
};
const permissions = {
  changes: "change.view",
  "check-config": "check.view",
  departments: "dept_budget.view",
  allocations: "alloc.view",
};
export const budgetRoutes = [
  ["get", "/bud/reports/:key", view],
  // Who plans purchases reads the quantities without opening the budget.
  ["get", "/bud/material-quantities", "proc.plan.view"],
  ["get", "/bud/availability", "bud.check.use"],
  ["post", "/bud/check", "bud.check.use"],
  ["get", "/bud/cost-control", "bud.check.view"],
  ["get", "/bud/cost-alerts", "bud.check.view"],
  ["post", "/bud/cost-alerts/:alertId/acknowledge", "bud.check.view"],
  ["get", "/bud/ledger/documents", "bud.ledger.view"],
  ["get", "/bud/ledger/export", "bud.ledger.view"],
  ["get", "/bud/budgets/:id/history", view],
  ["get", "/bud/budgets/:id/revisions", view],
  ["post", "/bud/revisions/:id/rate-change", "bud.budget.edit"],
  ["get", "/bud/changes/:id/print", "bud.budget.print"],
  ["get", "/bud/dept-budgets/:id/print", "bud.budget.print"],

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
  if (path === "/bud/availability") {
    check(g.projectId !== "all", 422, "Choose project");
    return availability(g, query);
  }
  if (path === "/bud/compare" && query.module)
    return {
      rows: g.projects.flatMap((p) =>
        ledger(
          { ...g, projectId: p.code },
          {
            module: query.module,
            by: query.module === "mdm" ? "item" : "cost_head",
          },
        ),
      ),
    };
  if (path === "/bud/cost-control") {
    check(g.projectId !== "all", 422, "Choose project");
    return controls(g);
  }
  if (path.endsWith("/revisions") || path.endsWith("/history")) {
    check(own(g, id).kind === "BUDGET", 422, "Choose budget");
    return {
      rows: history(g).filter(
        (r) => r.kind === "BUDGET" || permitted(g, "bud.change.view"),
      ),
    };
  }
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
      d.kind === "BUDGET" ||
        path === "/bud/budgets/:id" ||
        path.endsWith("/print"),
      422,
      "Select budget",
    );
    if (path === "/bud/changes/:id/print")
      check(d.reference.startsWith("BCR-"), 422, "Choose a change");
    if (path === "/bud/dept-budgets/:id/print")
      check(d.kind === "DEPARTMENT", 422, "Choose a department budget");
    if (path === "/bud/budgets/:id/print")
      check(d.kind === "BUDGET", 422, "Choose a budget");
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
                        r.reference.startsWith("BCR-") &&
                        ["APPROVED", "SUBMITTED"].includes(r.state),
                    )
                    .map((x) => describe(g, x))
                : [],
            readiness: readiness(g, d),
            actions: {
              amend:
                permitted(g, "bud.budget.amend") &&
                d.state === "APPROVED" &&
                !documents(g).some(
                  (r) =>
                    r.parent_id === d.id &&
                    ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state) &&
                    (r.kind === "BUDGET" || r.state === "SUBMITTED"),
                ),
            },
            waitingChange:
              permitted(g, "bud.change.view") &&
              documents(g).find(
                (r) =>
                  r.parent_id === d.id &&
                  r.kind !== "BUDGET" &&
                  r.state === "SUBMITTED",
              )?.reference,
            inForce: current(g)?.reference,
          }
        : {}),
    };
  }
  const rows = g.projects.flatMap((p) => {
    const ctx = { ...g, projectId: p.code };
    if (path.startsWith("/bud/ledger")) {
      if (path.endsWith("/export")) required(ctx, "bud.budget.export");
      return ledger(ctx, {
        by: query.by,
        documents: path.endsWith("/documents"),
      }).filter((r) => !query.code || r.code === query.code);
    }
    if (path === "/bud/cost-alerts") return controls(ctx).alerts;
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
    ...(path === "/bud/ledger"
      ? {
          checks: g.projects
            .flatMap((p) => list({ ...g, projectId: p.code }, "bud_checks"))
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .slice(0, 10),
        }
      : {}),
    projects: budgetScope(g.deps, g.actor, "all", g.right).projects.map(
      ({ code, name }) => ({ code, name }),
    ),
  };
}
function quantitiesOf(deps, actor, projectId) {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId };
  check(
    ["ff.bud.p1201", "ff.bud.p1203"].every((key) => flag(g, key)),
    404,
    "Budget feature disabled",
  );
  check(valid(projectId) && projectId !== "all", 422, "Choose project");
  check(
    ["proc.plan.view", view].some((right) => can(actor, right, { projectId })),
    403,
    "Budget access denied",
  );
  return { projectId, ...materialQuantities(g) };
}
export const bud = {
  code: "bud",
  routePrefix: "/bud",
  tables: [
    "bud_checks",
    "bud_alerts",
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
        if (path === "/bud/material-quantities")
          return res.json({
            data: quantitiesOf(deps, actor, query.projectId),
          });
        const scope = method === "get" ? query.projectId : b.projectId;
        // Who raises an indent or a requisition asks the budget for it, and for
        // nothing else.
        const asks =
          path === "/bud/check" &&
          (askers[b.stage] ?? []).some((key) =>
            can(actor, key, { projectId: scope }),
          );
        let g = {
          ...(asks
            ? {
                deps,
                actor,
                s: store(deps, actor),
                projectId: scope,
                projects: [{ code: scope }],
              }
            : budgetScope(deps, actor, scope, right)),
          right,
        };
        if (params.key)
          return res.json({
            data: budgetReport(deps, actor, params.key, query),
          });
        let id = params.id;
        const page =
          path === "/bud/compare" && query.module
            ? 3
            : /change|compare/.test(path)
              ? 2
              : /ledger|check|availability|cost-/.test(path)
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
          const ok = (data) => ({ status: 200, body: { data } });
          if (path === "/bud/check") return ok(gate(g, b));
          if (params.alertId) return ok(acknowledge(g, params.alertId));
          if (path.endsWith("/rate-change"))
            return ok(changeRates(g, svc, doc, b));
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
            const month = runMonth(g, rule, b.month);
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
                month,
                shares: sharesOf(
                  all,
                  b.amountPaise,
                  JSON.parse(rule.payload),
                  month,
                ),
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
