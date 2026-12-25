import { access, approved } from "../rmc/operations.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { replay } from "../../platform/http/idempotency.js";
import {
  closeType,
  exceptionType,
  grnEntity,
  grnType,
  openingType,
  reqType,
} from "../../../shared/stores.js";
import { sendPaper } from "../core/documentFormats.js";
import { grnFiles, grnResolver } from "./grns.js";
import { closeResolver } from "./noPo.js";
import { openingResolver } from "./openingStock.js";
import { requisitionResolver } from "./requisitions.js";
import { invRoutes } from "./routes.js";
import "./events.js";

// Only posted issue lines appear here. The Stores entry workflow will own writes.
export function plantIssues(g, plant, from, to) {
  const { s } = g;
  check(
    date(from) && date(to) && from <= to,
    422,
    "Choose a valid issue period",
  );
  return s.all(
    `SELECT i.id, i.day, i.plant_id AS plantId, i.item_id AS itemId,
    i.store_id AS storeId, i.batch_id AS batchId, i.unit, i.quantity_milli AS quantityMilli
    FROM inv_issues i
    JOIN mdm_items m ON m.company_id=i.company_id AND m.id=i.item_id
    JOIN proj_stores st ON st.company_id=i.company_id AND st.project_id=i.project_id AND st.id=i.store_id
    WHERE i.company_id=? AND i.project_id=? AND i.plant_id=? AND i.day BETWEEN ? AND ?
    AND i.deleted_at IS NULL ORDER BY i.day,i.id`,
    s.c,
    plant.project_id,
    plant.id,
    from,
    to,
  );
}
// One receipt can ask for the check and then for the exception, so its
// resolvers know each other.
export function withInv(deps) {
  const out = {
    ...deps,
    fileResolvers: { ...deps.fileResolvers, [grnEntity]: grnFiles(deps) },
    workflowResolvers: { ...deps.workflowResolvers },
  };
  Object.assign(out.workflowResolvers, {
    [openingType]: openingResolver(out),
    [grnType]: grnResolver(out, grnType),
    [exceptionType]: grnResolver(out, exceptionType),
    [closeType]: closeResolver(out),
    [reqType]: requisitionResolver(out),
  });
  return out;
}
export const inv = {
  code: "inv",
  routePrefix: "/inv",
  // inv_issues holds the lines of the issue slips.
  tables: [
    "stores",
    "bins",
    "stock",
    "stock_moves",
    "opening_stock",
    "opening_lines",
    "lots",
    "grns",
    "grn_lines",
    "grn_new_items",
    "grn_order_links",
    "grn_closes",
    "grn_returns",
    "rate_effects",
    "stock_uses",
    "no_po_reminders",
    "quality_hold_rules",
    "requisitions",
    "requisition_lines",
    "reservations",
    "issue_slips",
    "issues",
    "returns",
    "return_lines",
    "transfers",
    "transfer_lines",
    "counts",
    "count_lines",
    "adjustments",
    "adjustment_lines",
    "reorder_levels",
    "gate_passes",
    "gate_pass_lines",
  ].map((t) => "inv_" + t),
  mount(api, deps) {
    api.get("/inv/issues", (req, res) => {
      const { projectId, plantId, from, to } = req.query;
      const g = access(deps, req.actor, "consumption", projectId);
      const plant = approved(g, "plants", plantId);
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: { rows: plantIssues(g, plant, from, to) } });
    });
    for (const [method, path, , answer, created = 200] of invRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        if (path.endsWith("/print"))
          return answer(deps, req).then((paper) => sendPaper(res, paper));
        // A read, and the check of a file, save nothing and need no key.
        if (method === "get" || req.body?.dryRun === true)
          return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};

export function importIssue(deps, actor, id, row) {
  const g = access(
    deps,
    actor,
    "consumption",
    row.project_id,
    "rmc.batch.create",
  );
  check(
    deps.db.isTransaction &&
      deps.config.demo &&
      ["test", "development"].includes(deps.config.mode),
    403,
    "Import disabled",
  );
  const { s } = g;
  if (s.find("inv_issues", id)) return;
  if (row.plant_id != null) approved(g, "plants", row.plant_id);
  check(
    date(row.day) &&
      row.unit === "kg" &&
      Number.isSafeInteger(row.quantity_milli) &&
      row.quantity_milli > 0,
    422,
    "Invalid issue",
  );
  check(
    s.find("proj_stores", row.store_id)?.project_id === row.project_id &&
      s.find("mdm_items", row.item_id)?.project_id === row.project_id,
    422,
    "Check store and item",
  );
  s.save("inv_issues", row, null, id);
}
