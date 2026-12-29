import { registerCloseItem } from "../updates/close.js";
import { homeFlag } from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
const common = {
  department: "Subcontracts",
  module: "ctr",
  ownerDesignation: "COMMGR",
  perProject: true,
  enabled: ({ db, config }, c) => isEnabled(db, homeFlag, config.mode, c),
};
const open = (
  table,
  day,
  words,
  states = "'DRAFT','TO_SIGN','SUBMITTED','RETURNED'",
) => ({
  table,
  day,
  words,
  states,
});
const lines = (period, project, { db, c }, list) =>
  list.flatMap(({ table, day, words, states }) =>
    db
      .prepare(
        `SELECT reference FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN (${states}) AND substr(${day},1,7)<=? ORDER BY reference`,
      )
      .all(c, project, period)
      .map((r) => r.reference + " · " + words),
  );
const item = (code, title, list) =>
  registerCloseItem({
    ...common,
    code,
    title,
    check: (period, project, ctx) => ({
      lines: lines(period, project, ctx, list),
    }),
  });
item("ctr.measurements", "Measurements of the month signed and checked", [
  open("ctr_measurements", "coalesce(measured_to,created_at)", "Not checked"),
]);
item("ctr.bills", "Subcontractor bills of the month decided", [
  open(
    "ctr_bills",
    "coalesce(period_to,billed_on,created_at)",
    "Waiting for a decision",
  ),
]);
item("ctr.recoveries", "Debit notes and material accounts decided", [
  open(
    "ctr_debit_notes",
    "day",
    "Waiting for a decision",
    "'DRAFT','SENT','SUBMITTED'",
  ),
  open("ctr_material_accounts", "period_to", "Waiting for a decision"),
]);
