import {
  catalog,
  categories,
  partnerKinds,
  itemTypes,
} from "../../../shared/mdmPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { validateCode } from "../core/numbering/validators.js";
import { ensureSeries, includeLegacyItem } from "../core/numbering/service.js";
import { can } from "../../platform/authz/index.js";

export const tableFor = (key) =>
  key === "states"
    ? "mdm_states"
    : catalog.some((x) => x.key === key)
      ? "mdm_catalog"
      : "mdm_changes";
export const change = (s, id) =>
  s.find("mdm_changes", id) ||
  s.find("mdm_catalog", id) ||
  s.find("mdm_states", id);
export const writer = (key) =>
  key === "categories"
    ? "mdm.item.category.edit"
    : key === "states"
      ? "mdm.finance.edit"
      : ["gst-rates", "hsn-sac"].includes(key)
        ? "mdm.tax.edit"
        : ["partners", "approvals"].includes(key)
          ? "mdm.vendor.create"
          : "mdm.item.create";

export function template(value = "") {
  const seen = new Set();
  return value
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const [name, unit = "", choices = "", rule = "", ...extra] = line
        .split("|")
        .map((x) => x.trim());
      check(
        /^[\p{L}][\p{L}\p{M}\d _-]{0,31}$/u.test(name) &&
          !seen.has(name) &&
          !extra.length &&
          ["", "required", "optional"].includes(rule) &&
          !["constructor", "prototype", "toString"].includes(name),
        422,
        "Check attribute template",
      );
      seen.add(name);
      const values = choices ? choices.split(",").map((x) => x.trim()) : [];
      check(values.every(valid), 422, "Check allowed values");
      return { name, unit, values, required: rule === "required" };
    });
}
export function catalogOptions(s, p, key) {
  if (key === "categories")
    return s.all(
      "SELECT DISTINCT u.id AS code,u.name,'steward' AS page,? AS projectId FROM iam_users u JOIN iam_assignments r ON r.user_id=u.id AND r.company_id=u.company_id WHERE u.company_id=? AND r.role_code='MDSTEW' AND (r.project_id IS NULL OR r.project_id=?) AND r.deleted_at IS NULL AND u.deleted_at IS NULL",
      p,
      s.c,
      p,
    );
  if (key === "partners")
    return s.all(
      "SELECT DISTINCT code,nature AS name,'tds' AS page,? AS projectId FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      p,
      s.c,
    );
  if (key === "approvals")
    return s.all(
      "SELECT code,name,'partner' AS page,project_id AS projectId FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL",
      s.c,
      p,
    );
  return [];
}
export function validateCatalog(s, key, p, f, master) {
  if (key === "categories") {
    check(
      /^[A-Z]{2,6}$/.test(f.code) && categories.includes(f.category),
      422,
      "Use a category and a prefix of 2 to 6 letters",
    );
    check(
      can(s.person(f.steward), "mdm.item.create", { projectId: p }),
      422,
      "Choose a category steward",
    );
    if (f.allowedTypes) {
      const allowed = f.allowedTypes.split(",");
      check(
        allowed.every((x) => itemTypes.includes(x)) &&
          new Set(allowed).size === allowed.length,
        422,
        "Choose valid item types",
      );
    }
    for (const attr of template(f.template))
      if (attr.unit)
        check(master("uom", attr.unit), 422, "Unknown attribute unit");
  }
  if (["categories", "rates", "migration"].includes(key)) {
    check(master("uom", f.unit), 422, "Choose an approved unit");
    if (f.hsn)
      check(master("hsn-sac", f.hsn), 422, "Choose an approved HSN or SAC");
  }
  if (key === "migration") {
    validateCode("item", f.code);
    check(categories.includes(f.category), 422, "Choose a category");
    check(
      !s.one(
        "SELECT id FROM mdm_items WHERE company_id=? AND code=? UNION ALL SELECT id FROM core_number_issues WHERE company_id=? AND number=?",
        s.c,
        f.code,
        s.c,
        f.code,
      ),
      409,
      "Code already used",
    );
  }
  if (key === "rates")
    check(
      /^\d{1,11}(\.\d{1,2})?$/.test(f.price) &&
        Number(f.price) > 0 &&
        date(f.effective),
      422,
      "Enter a positive rate and date",
    );
  if (key === "partners" && f.tds)
    check(
      catalogOptions(s, p, key).some((x) => x.code === f.tds),
      422,
      "Choose an active TDS section",
    );
  if (key === "partners" && f.phone)
    check(/^\+?\d[\d ]{7,14}$/.test(f.phone), 422, "Check the phone number");
  if (key === "partners")
    check(
      partnerKinds.includes(f.kind) &&
        (!f.gstin ||
          /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(f.gstin)),
      422,
      "Check partner type or GSTIN",
    );
  if (key === "approvals") {
    const partner = catalogOptions(s, p, key).find((x) => x.code === f.partner);
    check(
      partner &&
        /^\d{4}$/.test(f.lastFour) &&
        !/[0-9]{5}/.test(f.bank + f.reason),
      422,
      "Choose an approved partner and enter only the last four digits",
    );
    f.name = partner.name;
  }
}
export function approveCatalog(deps, a, s, r, f) {
  if (r.page === "categories") {
    const max = s.one(
      "SELECT max(code) AS last FROM mdm_items WHERE company_id=? AND code LIKE ?",
      s.c,
      f.code + "-%",
    ).last;
    ensureSeries(deps.db, {
      companyId: s.c,
      series: "item:" + f.code,
      next_no: max ? Number(max.split("-")[1]) + 1 : 1,
      createPermission: "mdm.item.create",
      userId: s.me,
    });
  }
  if (r.page === "migration") {
    includeLegacyItem(deps.db, a, f.code);
    const item = s.save("mdm_items", {
      project_id: r.project_id,
      code: f.code,
      name: f.name,
      hsn: f.hsn || null,
      gst_code: f.gst || null,
      in_use: 1,
    });
    s.save(
      "mdm_item_profiles",
      { category: f.category, unit: f.unit },
      null,
      item,
    );
  }
}
