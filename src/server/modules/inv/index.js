import { access, approved } from "../rmc/operations.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { replay } from "../../platform/http/idempotency.js";
import {
  closeType,
  countEntity,
  countType,
  exceptionType,
  grnEntity,
  grnType,
  issueEntity,
  issueType,
  openingType,
  adjustType,
  arrivalEntity,
  gatepassType,
  labelEntity,
  reconEntity,
  reconType,
  reductionType,
  reorderType,
  reqType,
  returnEntity,
  returnType,
  scrapEntity,
  transferEntity,
  transferType,
} from "../../../shared/stores.js";
import { sendPaper } from "../core/documentFormats.js";
import { grnFiles, grnResolver } from "./grns.js";
import { issueFiles, issueResolver } from "./issues.js";
import { returnFiles, returnResolver } from "./returns.js";
import { listIssues } from "./issueRead.js";
import { closeResolver } from "./noPo.js";
import { openingResolver } from "./openingStock.js";
import { requisitionResolver } from "./requisitions.js";
import { invRoutes } from "./routes.js";
import { gatepassResolver } from "./gatePasses.js";
import { labelFiles } from "./labels.js";
import { reorderResolver } from "./reorder.js";
import { adjustResolver } from "./adjustments.js";
import { countFiles, countResolver } from "./counts.js";
import { notePrint, withHistory } from "./history.js";
import { withProtocol } from "./protocol.js";
import { reconFiles, reconResolver } from "./reconciliations.js";
import { reductionResolver } from "./reductions.js";
import { scrapFiles } from "./scraps.js";
import { arrivalFiles, dispatchFiles, transferResolver } from "./transfers.js";
import "./close.js";
import "./events.js";

// What a batching plant was given, for its consumption page. Kilograms, the way
// it weighs: Stores keeps cement in tonnes. A cubic metre has no weight here.
const kilograms = { t: 1000, mt: 1000 };
export function plantIssues(g, plant, from, to) {
  const { s } = g;
  check(
    date(from) && date(to) && from <= to,
    422,
    "Choose a valid issue period",
  );
  return s
    .all(
      `SELECT i.id, i.day, i.plant_id AS plantId, i.item_id AS itemId,
    i.store_id AS storeId, i.batch_id AS batchId, i.unit, i.quantity_milli-i.returned_milli AS quantityMilli,d.reference AS slip
    FROM inv_issues i
    JOIN mdm_items m ON m.company_id=i.company_id AND m.id=i.item_id
    JOIN proj_stores st ON st.company_id=i.company_id AND st.project_id=i.project_id AND st.id=i.store_id
    LEFT JOIN inv_issue_slips d ON d.id=i.slip_id
    WHERE i.company_id=? AND i.project_id=? AND i.plant_id=? AND i.day BETWEEN ? AND ?
    AND (i.slip_id IS NULL OR d.state='POSTED') AND i.deleted_at IS NULL ORDER BY i.day,i.id`,
      s.c,
      plant.project_id,
      plant.id,
      from,
      to,
    )
    .map((r) => {
      const each = kilograms[r.unit.toLowerCase()];
      return each
        ? { ...r, unit: "kg", quantityMilli: r.quantityMilli * each }
        : r;
    });
}
// One receipt can ask for the check and then for the exception, so its
// resolvers know each other.
export function withInv(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      [grnEntity]: grnFiles(deps),
      [issueEntity]: issueFiles(deps),
      [returnEntity]: returnFiles(deps),
      [transferEntity]: dispatchFiles(deps),
      [arrivalEntity]: arrivalFiles(deps),
      [labelEntity]: labelFiles(deps),
      [countEntity]: countFiles(deps),
      [scrapEntity]: scrapFiles(deps),
      [reconEntity]: reconFiles(deps),
    },
    workflowResolvers: { ...deps.workflowResolvers },
  };
  for (const [type, resolver] of Object.entries({
    [openingType]: openingResolver(out),
    [grnType]: grnResolver(out, grnType),
    [exceptionType]: grnResolver(out, exceptionType),
    [closeType]: closeResolver(out),
    [reqType]: requisitionResolver(out),
    [issueType]: issueResolver(out),
    [returnType]: returnResolver(out),
    [transferType]: transferResolver(out),
    [countType]: countResolver(out),
    [adjustType]: adjustResolver(out),
    [gatepassType]: gatepassResolver(out),
    [reorderType]: reorderResolver(out),
    [reductionType]: reductionResolver(out),
    [reconType]: reconResolver(out),
  }))
    out.workflowResolvers[type] = withProtocol(out, type, resolver);
  withHistory(out);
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
    "test_marks",
    "requisitions",
    "requisition_lines",
    "requisition_elements",
    "reservations",
    "issue_slips",
    "issues",
    "returns",
    "return_lines",
    "transfers",
    "transfer_lines",
    "transfer_costs",
    "counts",
    "count_lines",
    "adjustments",
    "adjustment_lines",
    "scraps",
    "ageing_settings",
    "value_reductions",
    "value_reduction_lines",
    "reduction_releases",
    "ageing_notes",
    "reconciliations",
    "reconciliation_lines",
    "reorder_levels",
    "reorder_suggestions",
    "gate_passes",
    "gate_pass_lines",
  ].map((t) => "inv_" + t),
  mount(api, deps) {
    api.get("/inv/issues", (req, res) => {
      const { projectId, plantId, from, to, page } = req.query;
      // The batching plant asks for its own lines of a period, the register of
      // Stores for its pages.
      if (!plantId || page)
        return res
          .set("Cache-Control", "no-store")
          .json({ data: listIssues(deps, req.actor, req.query) });
      const g = access(deps, req.actor, "consumption", projectId);
      const plant = approved(g, "plants", plantId);
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: { rows: plantIssues(g, plant, from, to) } });
    });
    for (const [method, path, , answer, created = 200] of invRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        // Papers, and a page that is asked for as a file.
        if (
          /\/(print|challan|labels)$/.test(path) ||
          (["/inv/ledger", "/inv/reports/:key"].includes(path) &&
            req.query.format)
        )
          return answer(deps, req).then((paper) => {
            if (req.params.id)
              notePrint(deps, req.actor, path, req.params.id, paper);
            return sendPaper(res, paper);
          });
        // A read, and the check of a file, save nothing and need no key.
        if (method === "get" || (req.body?.dryRun === true && !path.endsWith("/assign-subcontractor")))
          return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        if(path.endsWith("/assign-subcontractor")&&body.data?.wrongCode)return res.status(422).json({error:{message:"Check the code"}});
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
