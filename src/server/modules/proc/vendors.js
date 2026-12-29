import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import {
  rfqFlag,
  rfqView,
  vendorListEdit,
  vendorStates,
} from "../../../shared/procurement.js";
import { openChange } from "../mdm/partnerMaster.js";
import { chooseProject, procScope } from "./service.js";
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
// A change of the bank account that is not decided stops every new order. The
// answer is the reason in words, or an empty text.
export function onHold(s, vendor) {
  const open = "('SUBMITTED','RETURNED')",
    reason = "bank change being checked";
  const work = s
    .all(
      "SELECT m.title,m.owner_id FROM mdm_work m JOIN wf_instances w ON w.company_id=m.company_id AND w.doc_type='MDM_WORK' AND w.doc_id=m.id WHERE m.company_id=? AND m.kind='bank' AND m.deleted_at IS NULL AND w.deleted_at IS NULL AND w.status IN " +
        open,
      s.c,
    )
    .find((r) => r.title.endsWith(": " + vendor.name));
  if (work) {
    const by = s.find("iam_users", work.owner_id)?.name;
    return reason + (by ? " by " + by : "");
  }
  if (openChange(s, vendor.code)?.bank) return reason;
  return s
    .all(
      "SELECT details FROM mdm_catalog WHERE company_id=? AND page='approvals' AND state IN " +
        open +
        " AND deleted_at IS NULL",
      s.c,
    )
    .some((r) => JSON.parse(r.details).partner === vendor.code)
    ? reason
    : "";
}
// Puts a vendor on the approved list of one item category.
export function approveVendor(
  g,
  { vendorId, category, validTo = null, termCode = "" },
) {
  const { s, actor } = g;
  check(can(actor, "proc.vendorlist.edit"), 403, "Procurement access denied");
  const vendor = s.find("mdm_catalog", vendorId);
  check(
    vendor?.page === "partners" &&
      vendor.state === "APPROVED" &&
      kinds.includes(JSON.parse(vendor.details).kind),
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
  const term = termCode && creditTerms(s).find((r) => r.code === termCode);
  check(!termCode || term, 422, "Choose a payment term");
  const old = s.one(
    "SELECT * FROM proc_vendor_categories WHERE company_id=? AND partner_id=? AND category_code=? AND deleted_at IS NULL",
    s.c,
    vendorId,
    category,
  );
  if (
    old?.state === "APPROVED" &&
    old.valid_to === validTo &&
    old.payment_term_id === (term?.id ?? null)
  )
    return old.id;
  return s.save(
    "proc_vendor_categories",
    {
      partner_id: vendorId,
      category_code: category,
      approved_by: s.me,
      valid_to: validTo,
      payment_term_id: term?.id ?? null,
      state: "APPROVED",
    },
    old,
  );
}

// Terms that count from the goods received: what a vendor's credit means.
export const creditTerms = (s) =>
  s.all(
    "SELECT * FROM mdm_payment_terms WHERE company_id=? AND from_event='GOODS_RECEIVED' AND days IS NOT NULL AND state='ACTIVE' AND deleted_at IS NULL ORDER BY days,code",
    s.c,
  );
// The rows of the approved list. A vendor counts in the categories it is on.
export function vendorRows(s, day, category = "") {
  const terms = new Map(creditTerms(s).map((r) => [r.id, r]));
  return s
    .all(
      `SELECT v.*,p.code,p.name FROM proc_vendor_categories v JOIN mdm_catalog p ON p.id=v.partner_id
       WHERE v.company_id=? AND (?='' OR v.category_code=?) AND v.state='APPROVED' AND v.deleted_at IS NULL AND p.deleted_at IS NULL AND p.state='APPROVED' ORDER BY p.name`,
      s.c,
      category,
      category,
    )
    .map((v) => {
      const hold = onHold(s, v),
        term = terms.get(v.payment_term_id),
        state = hold
          ? "ON_HOLD"
          : v.valid_to && v.valid_to < day
            ? "EXPIRED"
            : "APPROVED";
      return {
        id: v.partner_id,
        code: v.code,
        name: v.name,
        category: v.category_code,
        validTo: v.valid_to,
        termCode: term?.code ?? "",
        creditDays: term?.days ?? null,
        state,
        label: vendorStates[state],
        hold,
        lastOrder:
          s.one(
            "SELECT max(ordered_on) AS day FROM proc_orders WHERE company_id=? AND vendor_id=? AND state IN ('APPROVED','ISSUED','CLOSED') AND deleted_at IS NULL",
            s.c,
            v.partner_id,
          )?.day ?? null,
      };
    });
}
const stamp = (rows) => rows.map((r) => r.id + ":" + r.version).join() || "0";
const listed = (s, category) =>
  s.all(
    "SELECT * FROM proc_vendor_categories WHERE company_id=? AND category_code=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY id",
    s.c,
    category,
  );
// The list belongs to the company, so any project with the right opens it.
function listScope(deps, actor) {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, "all", rfqView);
  check(projects.length, 403, "Procurement access denied");
  return procScope(deps, actor, projects[0].code, rfqView, rfqFlag);
}
export function vendorList(deps, actor, category = "") {
  const g = listScope(deps, actor),
    { s } = g;
  const categories = [
      ...new Map(
        s
          .all(
            "SELECT code,name,details FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
            s.c,
          )
          .map((r) => [
            r.code,
            {
              code: r.code,
              name: r.name,
              group: JSON.parse(r.details).category || "",
            },
          ]),
      ).values(),
    ],
    rows = vendorRows(s, today(deps));
  check(
    !category || categories.some((c) => c.code === category),
    404,
    "Category unavailable",
  );
  const own = rows.filter((r) => r.category === category),
    canEdit = can(actor, vendorListEdit);
  return {
    categories: categories.map((c) => ({
      ...c,
      vendors: rows.filter((r) => r.category === c.code).length,
    })),
    category,
    canEdit,
    ...(category && { vendors: own, version: stamp(listed(s, category)) }),
    ...(category &&
      canEdit && {
        terms: creditTerms(s).map((r) => ({ code: r.code, name: r.name })),
        others: s
          .all(
            "SELECT id,code,name,details FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
            s.c,
          )
          .filter(
            (p) =>
              kinds.includes(JSON.parse(p.details).kind) &&
              !own.some((r) => r.id === p.id),
          )
          .map((p) => ({ id: p.id, name: p.name, hold: onHold(s, p) })),
      }),
  };
}
// Saves the whole list of one category. A vendor that is left out is removed.
export function saveVendorList(deps, actor, category, b) {
  const g = listScope(deps, actor),
    { s } = g;
  check(can(actor, vendorListEdit), 403, "Procurement access denied");
  const old = listed(s, category);
  check(b?.version === stamp(old), 409, "Record changed");
  check(
    Array.isArray(b.vendors) &&
      b.vendors.length <= 500 &&
      new Set(b.vendors.map((v) => v?.vendorId)).size === b.vendors.length,
    422,
    "Check the vendors",
  );
  for (const v of b.vendors) {
    check(valid(v?.vendorId), 422, "Choose an approved vendor");
    approveVendor(g, {
      vendorId: v.vendorId,
      category,
      validTo: v.validTo || null,
      termCode: v.termCode || "",
    });
  }
  for (const row of old)
    if (!b.vendors.some((v) => v.vendorId === row.partner_id))
      s.save(
        "proc_vendor_categories",
        { state: "ENDED", valid_to: row.valid_to ?? today(deps) },
        row,
      );
  return vendorList(deps, actor, category);
}
