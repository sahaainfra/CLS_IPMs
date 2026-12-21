import { registerCloseItem } from "../updates/close.js";
import { homeEnabled } from "./service.js";

registerCloseItem({
  department: "Batching plant",
  module: "rmc",
  code: "rmc.material-cost",
  title: "Batching material and cost per m³",
  ownerDesignation: "PLANTMGR",
  demoOwner: "PM",
  perProject: true,
  requiresComplete: true,
  enabled: homeEnabled,
  check(period, project, { db, c }) {
    const batches = db
      .prepare(
        "SELECT source_code,quantity_milli,material_milli,cost_paise,cement_variance_milli,limit_milli FROM rmc_batches WHERE COALESCE(approval,'APPROVED')='APPROVED' AND company_id=? AND project_id=? AND day LIKE ? AND deleted_at IS NULL ORDER BY source_code",
      )
      .all(c, project, period + "-%");
    const lines = [];
    if (!batches.length) lines.push("Batch production missing");
    const missing = batches.filter(
      (b) => !b.material_milli || b.cost_paise == null,
    );
    if (missing.length)
      lines.push(
        missing.length +
          " batches missing material or cost · " +
          missing[0].source_code,
      );
    const quantityMilli = batches.reduce((n, b) => n + b.quantity_milli, 0);
    const costPaise = batches.reduce((n, b) => n + b.cost_paise, 0);
    return {
      lines,
      quantityMilli,
      materialMilli: batches.reduce((n, b) => n + b.material_milli, 0),
      costPerM3Paise: lines.length
        ? null
        : Math.round((costPaise * 1000) / quantityMilli),
    };
  },
});
