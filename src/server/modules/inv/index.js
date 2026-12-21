import { access, approved } from "../rmc/operations.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";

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
export const inv = {
  code: "inv",
  routePrefix: "/inv",
  tables: ["inv_issues"],
  mount(api, deps) {
    api.get("/inv/issues", (req, res) => {
      const { projectId, plantId, from, to } = req.query;
      const g = access(deps, req.actor, "consumption", projectId);
      const plant = approved(g, "plants", plantId);
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: { rows: plantIssues(g, plant, from, to) } });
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
