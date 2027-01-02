// The papers of Accounts itself: the journals, the bills of suppliers, and the older receipts and
// payments of the project ledger.
import { defineDocument, defineLinks } from "./docLinks.js";
import { clientOf } from "./docParts.js";
import {
  vouchersPath,
  vouchersView,
  voucherType,
} from "../../../shared/finBooks.js";
import { postingsView } from "../../../shared/finPostings.js";
import {
  apView,
  billType,
  directType,
  noteType,
  payablesPath,
} from "../../../shared/payables.js";
import { lineType, paymentsPath, payView } from "../../../shared/payments.js";
import {
  assetMonth,
  assetPaper,
  assetsPath,
  assetsView,
} from "../../../shared/finAssets.js";
import { guaranteesPath, guaranteesView, moneyType } from "../../../shared/finGuarantees.js";
export const journalType = "FIN_JOURNAL";
defineDocument(journalType, {
  module: "fin",
  label: "Journal",
  table: "fin_journals",
  right: postingsView,
  no: (r) => r.number,
  day: (r) => r.posting_date,
  amount: (r) => r.debit_paise,
});
defineDocument("RECEIPT", {
  module: "fin",
  label: "Receipt in the ledger",
  table: "fin_receipts",
  right: "fin.receipt.view",
  day: (r) => r.posted_on,
  party: clientOf,
});
defineDocument("PAYMENT", {
  module: "fin",
  label: "Payment in the ledger",
  table: "fin_payments",
  right: "fin.payment.view",
  day: (r) => r.posted_on,
});
defineDocument("BUD_POLICY", {
  module: "bud",
  label: "Overhead allocation",
  table: "bud_documents",
  where: "kind='RUN'",
  right: "bud.budget.view",
  amount: () => null,
});
// The manual voucher (ERP-161). Its journal is written by its last approval.
defineDocument(voucherType, {
  module: "fin",
  label: "Manual voucher",
  table: "fin_vouchers",
  right: vouchersView,
  page: vouchersPath,
  no: (r) => r.number,
  day: (r) => r.voucher_on,
  amount: (r) => r.total_paise,
});
// The money beside a guarantee (ERP-171): margin money, commission, earnest money.
defineDocument(moneyType, {
  module: "fin",
  label: "Guarantee money",
  table: "fin_guarantee_money",
  right: guaranteesView,
  page: guaranteesPath,
  no: (r) => r.reference,
  day: (r) => r.on_day,
  amount: (r) => r.amount_paise,
});
// The posting engine writes the journal; its paper is on it.
defineLinks(
  "fin_journals",
  `SELECT j.id source_id,j.project_id,'JOURNAL' kind,j.source_type from_type,j.source_id from_id,'FIN_JOURNAL' to_type,j.id to_id,j.debit_paise amount_paise
   FROM fin_journals j WHERE j.company_id=?1 AND (?2 IS NULL OR j.id=?2) AND j.source_type<>'FIN_JOURNAL'`,
);
// The bills of suppliers (ERP-164). The TDS and the debit note are not paid to the
// supplier, so they leave what is still open.
defineDocument(billType, {
  module: "fin",
  label: "Supplier bill",
  table: "fin_ap_bills",
  right: apView,
  page: payablesPath,
  steps: { PURCHASE: "ACCOUNTS_BILL", MACHINE: "BILL" },
  names: [directType],
  no: (r) => r.number,
  day: (r) => r.invoice_date,
  amount: (r) => r.total_paise,
  settled: (r, s) =>
    r.tds_paise +
    s.one(
      "SELECT coalesce(sum(total_paise),0) n FROM fin_ap_debit_notes WHERE company_id=? AND bill_id=? AND state='APPROVED' AND deleted_at IS NULL",
      s.c,
      r.id,
    ).n,
  due: (r) => r.due_on,
  party: (s, r) => r.partner_name,
});
defineDocument(noteType, {
  module: "fin",
  label: "Debit note to the supplier",
  table: "fin_ap_debit_notes",
  right: apView,
  no: (r) => r.number,
  day: (r) => r.created_at.slice(0, 10),
  amount: (r) => r.total_paise,
});
// A bill comes from its receipts, from the order of a service or a hire, or from the
// agreement of a machine. Of a receipt it takes the value that was received.
defineLinks(
  "fin_ap_bills",
  `SELECT b.id source_id,b.project_id,
     CASE WHEN r.grn_id IS NOT NULL THEN 'INV_GRN' WHEN o.order_id IS NOT NULL THEN 'PROC_ORDER' ELSE 'PLANT_HIRE_AGREEMENT' END from_type,
     coalesce(r.grn_id,o.order_id,l.agreement_id) from_id,'FIN_AP_BILL' to_type,b.id to_id,
     sum(CASE WHEN r.grn_id IS NOT NULL AND b.state='APPROVED' THEN l.received_paise ELSE l.taxable_paise END) amount_paise
   FROM fin_ap_bills b JOIN fin_ap_bill_lines l ON l.bill_id=b.id AND l.deleted_at IS NULL
     LEFT JOIN inv_grn_lines r ON r.id=l.grn_line_id LEFT JOIN proc_order_lines o ON o.id=l.order_line_id
   WHERE b.company_id=?1 AND (?2 IS NULL OR b.id=?2) AND b.state NOT IN ('REJECTED','WITHDRAWN') AND b.deleted_at IS NULL
     AND coalesce(r.grn_id,o.order_id,l.agreement_id) IS NOT NULL GROUP BY b.id,3,4`,
);
defineLinks(
  "fin_ap_debit_notes",
  `SELECT n.id source_id,n.project_id,'FIN_AP_BILL' from_type,n.bill_id from_id,'FIN_AP_DEBIT_NOTE' to_type,n.id to_id,n.total_paise amount_paise
   FROM fin_ap_debit_notes n WHERE n.company_id=?1 AND (?2 IS NULL OR n.id=?2) AND n.state<>'CANCELLED' AND n.deleted_at IS NULL`,
);
// A line of a released payment run pays one paper (ERP-166).
defineDocument(lineType, {
  module: "fin",
  label: "Payment",
  table: "fin_pay_lines",
  where: "state IN ('PAID','RETURNED')",
  right: payView,
  page: paymentsPath,
  steps: { PURCHASE: "PAYMENT", SUBCONTRACT: "PAYMENT", MACHINE: "PAYMENT" },
  done: ["PAID"],
  state: (r) => (r.state === "RETURNED" ? "REVERSED" : r.state),
  no: (r) => r.number,
  day: (r) => r.updated_at.slice(0, 10),
  amount: (r) => r.paid_paise,
  party: (s, r) => r.partner_name,
});
defineLinks(
  "fin_pay_lines",
  `SELECT l.id source_id,l.project_id,CASE l.source WHEN 'PO_ADVANCE' THEN 'PROC_ORDER' ELSE l.source END from_type,l.source_id from_id,'FIN_PAYMENT_LINE' to_type,l.id to_id,l.settled_paise amount_paise
   FROM fin_pay_lines l WHERE l.company_id=?1 AND (?2 IS NULL OR l.id=?2) AND l.state='PAID' AND l.source IN ('FIN_AP_BILL','CTR_SUB_BILL','SHUT_HIRE_BILL','PO_ADVANCE') AND l.deleted_at IS NULL`,
);
// The papers of a fixed asset and the depreciation of a month (ERP-179).
defineDocument(assetPaper, {
  module: "fin",
  label: "Paper of a fixed asset",
  table: "fin_asset_papers",
  right: assetsView,
  page: assetsPath,
  no: (r) => r.number,
  day: (r) => r.day,
  amount: (r) => r.amount_paise,
  party: (s, r) => r.partner_name,
});
defineDocument(assetMonth, {
  module: "fin",
  label: "Depreciation of a month",
  table: "fin_asset_months",
  right: assetsView,
  page: assetsPath,
  no: (r) => "DEP " + r.month,
  day: (r) => r.confirmed_on,
  amount: (r) => r.amount_paise,
});
