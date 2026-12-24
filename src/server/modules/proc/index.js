import { replay } from "../../platform/http/idempotency.js";
import { openingType } from "../../../shared/procurement.js";
import {
  importOpening,
  listOpening,
  openingResolver,
} from "./openingOrders.js";
export const withProc = (deps) => ({
  ...deps,
  workflowResolvers: {
    ...deps.workflowResolvers,
    [openingType]: openingResolver(deps),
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
    "followups",
  ].map((t) => "proc_" + t),
  mount(api, deps) {
    const fresh = (res) => res.set("Cache-Control", "no-store");
    api.get("/proc/opening-orders", (req, res) =>
      fresh(res).json({
        data: listOpening(deps, req.actor, req.query.projectId),
      }),
    );
    api.post("/proc/opening-orders/import", (req, res) => {
      fresh(res);
      // The check of a file saves nothing, so it needs no request key.
      if (req.body?.dryRun === true)
        return res.json({ data: importOpening(deps, req.actor, req.body) });
      const { status, body } = replay(deps, req, () => ({
        status: 202,
        body: {
          data: importOpening(
            deps,
            req.actor,
            req.body,
            req.get("Idempotency-Key"),
          ),
        },
      }));
      return res.status(status).json(body);
    });
  },
};
