// The tax invoices that were issued on paper before the ERP (ERP-139): RA-17 of Lakeview and
// SPS-14 of NH-44, each with the figures of its certificate. Demo rates; confirm with the
// tax adviser.
import { withBill } from "../../src/server/modules/bill/index.js";
import { recordEarlierInvoice } from "../../src/server/modules/bill/taxInvoices.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
export function seedBillInvoices(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withBill({ db, config, clock: () => Date.parse("2026-12-18T09:00:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    bills = [
      ["LVR-A/RA-17", "TI/26-27/0041", "2026-11-29", "pavan.r"],
      ["NH44-B/SPS-14", "TI/26-27/0042", "2026-11-25", "mounika.s"],
    ].map(([reference, ...rest]) => [s.one("SELECT b.id FROM bill_bills b JOIN bill_certifications c ON c.bill_id=b.id AND c.state='ACCEPTED' WHERE b.company_id=? AND b.reference=? AND b.source='EARLIER' AND b.deleted_at IS NULL", s.c, reference)?.id, ...rest]);
  if (!bills.every(([id]) => id) || s.one("SELECT 1 FROM bill_tax_invoices WHERE company_id=?", s.c)) return 0;
  const before = s.one("SELECT total_changes() n").n;
  return atomic(db, () => {
    for (const [billId, number, on, login] of bills) recordEarlierInvoice(deps, { actor: s.person("CLS:" + login), body: { billId, number, on } });
    return s.one("SELECT total_changes() n").n - before;
  });
}
