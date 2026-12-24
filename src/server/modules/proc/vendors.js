import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
const kinds = ["Supplier", "Subcontractor"];
// A vendor is an approved partner. Its code is the same in every project.
export function vendorByCode(s, code) {
  const row = s.one(
    "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND code=? COLLATE NOCASE ORDER BY project_id LIMIT 1",
    s.c,
    code,
  );
  return row && kinds.includes(JSON.parse(row.details).kind) ? row : null;
}
// A change of the bank account that is not decided stops every new order.
export function onHold(s, vendor) {
  const open = "('SUBMITTED','RETURNED')";
  return (
    s
      .all(
        "SELECT details FROM mdm_catalog WHERE company_id=? AND page='approvals' AND state IN " +
          open +
          " AND deleted_at IS NULL",
        s.c,
      )
      .some((r) => JSON.parse(r.details).partner === vendor.code) ||
    s
      .all(
        "SELECT m.title FROM mdm_work m JOIN wf_instances w ON w.company_id=m.company_id AND w.doc_type='MDM_WORK' AND w.doc_id=m.id WHERE m.company_id=? AND m.kind='bank' AND m.deleted_at IS NULL AND w.deleted_at IS NULL AND w.status IN " +
          open,
        s.c,
      )
      .some((r) => r.title.endsWith(": " + vendor.name))
  );
}
// Puts a vendor on the approved list of one item category.
export function approveVendor(g, { vendorId, category, validTo = null }) {
  const { s, actor } = g;
  check(can(actor, "proc.vendorlist.edit"), 403, "Procurement access denied");
  const vendor = s.find("mdm_catalog", vendorId);
  check(
    vendor?.page === "partners" && vendor.state === "APPROVED",
    422,
    "Choose an approved vendor",
  );
  check(
    valid(category) &&
      s.one(
        "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL AND code=?",
        s.c,
        category,
      ),
    422,
    "Choose an item category",
  );
  check(validTo === null || date(validTo), 422, "Check the date");
  const old = s.one(
    "SELECT * FROM proc_vendor_categories WHERE company_id=? AND partner_id=? AND category_code=? AND deleted_at IS NULL",
    s.c,
    vendorId,
    category,
  );
  if (old?.state === "APPROVED" && old.valid_to === validTo) return old.id;
  return s.save(
    "proc_vendor_categories",
    {
      partner_id: vendorId,
      category_code: category,
      approved_by: s.me,
      valid_to: validTo,
      state: "APPROVED",
    },
    old,
  );
}
