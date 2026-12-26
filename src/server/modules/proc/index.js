import "./close.js";
import { scope as workScope } from "./workRfqs.js";
import { sendPaper } from "../core/documentFormats.js";
import { replay } from "../../platform/http/idempotency.js";
import {
  comparisonType,
  indentType,
  openingType,
  orderType,
  planType,
  releaseType,
  revisionType,
} from "../../../shared/procurement.js";
import { openingResolver } from "./openingOrders.js";
import { comparisonResolver } from "./comparisons.js";
import { orderFiles, orderResolver } from "./orders.js";
import { revisionOwner, revisionResolver } from "./orderRevisions.js";
import { indentFiles, indentResolver } from "./indents.js";
import { planResolver } from "./plans.js";
import { quoteFiles, rfqFiles } from "./rfqs.js";
import { procRoutes } from "./routes.js";
export const withProc = (deps) => ({
  ...deps,
  fileResolvers: {
    ...deps.fileResolvers,
    proc_indents: indentFiles(deps),
    proc_rfqs: rfqFiles(deps),
    proc_quotes: quoteFiles(deps),
    proc_orders: orderFiles(deps),
  },
  workflowResolvers: {
    ...deps.workflowResolvers,
    [openingType]: openingResolver(deps),
    [planType]: planResolver(deps),
    [comparisonType]: comparisonResolver(deps),
    [indentType]: indentResolver(deps),
    [orderType]: orderResolver(deps, orderType),
    [releaseType]: orderResolver(deps, releaseType),
    [revisionType]: revisionResolver(deps),
  },
  revisionResolvers: {
    ...deps.revisionResolvers,
    [revisionType]: revisionOwner(deps),
  },
});
export const proc = {
  code: "proc",
  routePrefix: "/proc",
  tables: [
    "purchase_plans",
    "purchase_plan_lines",
    "lead_days",
    "indents",
    "indent_lines",
    "vendor_categories",
    "rfqs",
    "rfq_lines",
    "rfq_vendors",
    "quotes",
    "quote_lines",
    "comparisons",
    "comparison_lines",
    "orders",
    "order_lines",
    "order_schedules",
    "order_revisions",
    "followups",
    "order_movements",
    "term_templates",
  ].map((t) => "proc_" + t),
  mount(api, deps) {
    for (const [method, path, permission, answer, created = 200] of procRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        // A read, and the check of a file, save nothing and need no key.
        // A paper, or a file of a report.
        if (path.endsWith("/pdf") || (method === "get" && req.query.format))
          return answer(deps, req).then((paper) => sendPaper(res, paper));
        if (
          method === "get" ||
          (req.body?.dryRun === true &&
            !/^\/proc\/(rfqs|quotes|comparisons)(\/|$)/.test(path))
        )
          return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        // A saved idempotent response can outlive the user's project grant.
        if (
          body.data?.kind === "WORK" &&
          /^\/proc\/(rfqs|comparisons)(\/|$)/.test(path)
        )
          workScope(deps, req.actor, body.data.projectId, permission);
        return res.status(status).json(body);
      });
  },
};
