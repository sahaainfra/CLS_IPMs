// What Client billing has to finish before a month can be closed: the work of the
// Quantity Surveyor and of the Billing Manager.
import { homeFlag } from "../../../shared/billHome.js";
import { isEnabled } from "../core/flags.js";
import { registerCloseItem } from "../updates/close.js";
const open = (sql, words) => ({ sql, words });
const item = (code, title, ownerDesignation, list) =>
  registerCloseItem({
    department: "QS and Client billing",
    module: "bill",
    perProject: true,
    enabled: ({ db, config }, c) => isEnabled(db, homeFlag, config.mode, c),
    code,
    title,
    ownerDesignation,
    check: (period, project, { db, c }) => ({
      lines: list.flatMap(({ sql, words }) =>
        db
          .prepare(sql + " ORDER BY reference")
          .all(c, project, period)
          .map((r) => r.reference + " · " + words),
      ),
    }),
  });
const from = (table, day, states) =>
  `SELECT reference FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND substr(${day},1,7)<=? AND state IN (${states})`;
item("bill.measurements", "Client measurements of the month checked", "QS", [
  open(from("bill_mb_entries", "measured_on", "'DRAFT','SUBMITTED'"), "Not checked"),
]);
item("bill.bills", "Client bills of the month sent", "QS", [
  open(from("bill_bills", "period_to", "'DRAFT','IN_APPROVAL','APPROVED'"), "Not with the client yet"),
]);
item("bill.certifications", "Client certifications of the month recorded", "BILLMGR", [
  open(from("bill_bills", "certification_due_on", "'SUBMITTED'"), "Certification not recorded"),
]);
item("bill.receipts", "Money of the month from the client allocated", "BILLMGR", [
  open(from("bill_receipts", "received_on", "'DRAFT','SUBMITTED','RETURNED'"), "Waiting for a decision"),
]);
