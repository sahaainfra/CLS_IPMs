import { mdmReports } from "../../../shared/mdmReports.js";
import { categories, itemTypes, pageFor } from "../../../shared/mdmPages.js";
import {
  bankChecks,
  gstStateNames,
  msmeCategories,
} from "../../../shared/partners.js";
import { registerRow } from "./partnerPages.js";
import { summary as changeRow } from "./partnerChanges.js";
import { store, today } from "../updates/store.js";
import { scope } from "./access.js";
import { can } from "../../platform/authz/index.js";
import { date } from "../hr/validators.js";
import { check } from "../eng/validators.js";
import { taxBook, ratePermission } from "./tax.js";
import { isEnabled } from "../core/flags.js";
import { todayIST } from "../../../shared/today.js";
export const reportPermissions = Object.fromEntries(
  mdmReports.map((r) => [r.key, pageFor(r.page).permission]),
);
reportPermissions["item-card"] = "mdm.record.view";
const labels = {
  project: "Project",
  code: "Code",
  name: "Name",
  type: "Type",
  category: "Category",
  unit: "Unit",
  hsn: "HSN/SAC",
  gst: "GST",
  status: "Status",
  month: "Month",
  count: "Items",
  other: "Other code",
  source: "Source",
  effective: "Effective from",
  rate: "Rate (₹)",
  city: "City",
  reason: "Reason",
  pct: "GST %",
  pan: "PAN ending",
  states: "GST states",
  msme: "MSME",
  ldcTo: "Certificate to",
  bank: "Bank",
  last4: "Account ending",
  check: "Bank check",
  reference: "Reference",
  kinds: "Change",
  maker: "Made by",
  madeOn: "Made on",
};
const columns = (keys) =>
  keys.split(" ").map((key) => ({
    key,
    label: labels[key],
    width: key === "name" ? 26 : key === "category" ? 19 : 13,
    type: key === "rate" ? "money" : key === "count" ? "number" : "text",
  }));
const sets = {
  "item-register": "project code name type category unit hsn gst status",
  "items-by-category": "project category count",
  "item-requests": "project month name code status",
  "item-tax-list": "project hsn name gst pct",
  "item-duplicates": "project code name other status",
  "item-changes": "project code name reason status",
  "item-rates": "project code name source effective unit rate",
  "item-suppliers": "project code name type city status",
  "partner-statutory":
    "project code name type pan states msme ldcTo bank last4 check status",
  "partner-changes":
    "project reference name kinds last4 reason maker madeOn status",
};
function filters(q) {
  const { from = "", to = "", category = "", itemType = "", status = "" } = q;
  check(
    (!from || date(from)) &&
      (!to || date(to)) &&
      (!from || !to || from <= to) &&
      (!category || categories.includes(category)) &&
      (!itemType || itemTypes.includes(itemType)) &&
      [
        "",
        "ACTIVE",
        "INACTIVE",
        "SUPERSEDED",
        "SUBMITTED",
        "APPROVED",
        "DRAFT",
        "RETURNED",
        "REJECTED",
        "WITHDRAWN",
      ].includes(status),
    422,
    "Check filters",
  );
  return { from, to, category, itemType, status };
}
function inventory(s, p, f) {
  const rows = s.all(
    `SELECT i.id,i.code,i.name,i.hsn,i.gst_code AS gst,i.created_at,x.category,x.unit,i.in_use,c.details
 FROM mdm_items i LEFT JOIN mdm_item_profiles x ON x.id=i.id AND x.company_id=i.company_id AND x.deleted_at IS NULL
 LEFT JOIN mdm_item_specs z ON z.item_id=i.id AND z.company_id=i.company_id AND z.deleted_at IS NULL
 LEFT JOIN mdm_changes c ON c.id=z.id AND c.company_id=i.company_id
 WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND (?='' OR x.category=?) ORDER BY i.code`,
    s.c,
    p,
    f.category,
    f.category,
  );
  return rows
    .map(({ in_use, details, created_at, ...r }) => ({
      ...r,
      project: p,
      type: details ? JSON.parse(details).itemType : "Material",
      status: in_use ? "ACTIVE" : "INACTIVE",
      created: todayIST(created_at),
    }))
    .filter((r) => !f.itemType || r.type === f.itemType);
}
function requests(s, p, key, f) {
  const duplicate = key === "item-duplicates",
    newItems = key === "item-requests";
  const rows = s.all(
    `SELECT m.code,m.title AS name,m.reference AS reason,m.duplicate_code AS other,m.created_at,w.status FROM mdm_work m JOIN wf_instances w ON m.company_id=w.company_id AND m.id=w.doc_id AND w.doc_type='MDM_WORK' AND w.deleted_at IS NULL WHERE m.company_id=? AND m.project_id=? AND m.kind=? AND m.deleted_at IS NULL`,
    s.c,
    p,
    duplicate ? "duplicate" : "request",
  );
  for (const r of s.all(
    "SELECT code,name,state AS status,created_at,details,source_id,page FROM mdm_changes WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND page IN (?,?)",
    s.c,
    p,
    duplicate ? "duplicates" : "items",
    duplicate ? "duplicates" : newItems ? "items" : "change-requests",
  )) {
    const d = JSON.parse(r.details);
    if (
      (newItems && r.source_id) ||
      (f.category && f.category !== d.category) ||
      (f.itemType && f.itemType !== d.itemType)
    )
      continue;
    rows.push({
      code:
        r.page === "items" && !r.source_id && r.status !== "APPROVED"
          ? ""
          : r.code,
      name: r.name,
      status: r.status,
      reason: d.reason,
      other: d.duplicate,
      created_at: r.created_at,
      scoped: true,
    });
  }
  const eligible =
    duplicate && (f.category || f.itemType)
      ? new Set(inventory(s, p, f).map((r) => r.code))
      : null;
  return rows
    .filter(
      (r) =>
        (!duplicate || ["SUBMITTED", "RETURNED"].includes(r.status)) &&
        ((!f.category && !f.itemType) || r.scoped || eligible?.has(r.code)) &&
        (!f.from || todayIST(r.created_at) >= f.from) &&
        (!f.to || todayIST(r.created_at) <= f.to) &&
        (!f.status || r.status === f.status),
    )
    .map(({ created_at, scoped, ...r }) => ({
      ...r,
      project: p,
      month: todayIST(created_at).slice(0, 7),
    }))
    .sort(
      (a, b) => b.month.localeCompare(a.month) || a.name.localeCompare(b.name),
    );
}
function group(rows, p) {
  const counts = new Map();
  for (const r of rows)
    counts.set(r.category, (counts.get(r.category) || 0) + 1);
  return [...counts].map(([category, count]) => ({
    project: p,
    category,
    count,
  }));
}
// The same rows as the pages of the partners. Numbers show their last digits.
function partnerRows(s, p, key, f, day) {
  const from = (r) =>
    (!f.from || r.madeOn >= f.from) && (!f.to || r.madeOn <= f.to);
  if (key === "partner-changes")
    return s
      .all(
        "SELECT * FROM mdm_partner_changes WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (?='' OR state=?) ORDER BY created_at DESC,reference DESC",
        s.c,
        p,
        f.status,
        f.status,
      )
      .map((r) => {
        const x = changeRow(s, r);
        return {
          ...x,
          kinds: x.kinds.join(", "),
          madeOn: todayIST(x.madeOn),
          status: x.label,
        };
      })
      .filter(from);
  return s
    .all(
      "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code",
      s.c,
      p,
    )
    .map((r) => {
      const x = registerRow(s, r, day);
      return {
        ...x,
        type: x.kind,
        states: x.states.map((c) => gstStateNames[c] ?? c).join(", "),
        msme: (msmeCategories[x.msme] ?? "").split("|")[0],
        check: bankChecks[x.check] ?? "",
        status: x.label,
      };
    });
}
function read(s, p, key, f, day, rates) {
  if (key.startsWith("partner-")) return partnerRows(s, p, key, f, day);
  if (["item-requests", "item-duplicates", "item-changes"].includes(key))
    return requests(s, p, key, f);
  if (key === "item-tax-list") {
    const { current, hsn } = taxBook(s, p, day);
    return [...hsn.values()].map((x) => ({
      project: p,
      hsn: x.code,
      name: x.name,
      gst: x.gst,
      pct: current.get(x.gst)?.rate,
    }));
  }
  if (key === "item-rates" || key === "item-suppliers") {
    const prices = key === "item-rates";
    const codes =
      prices && (f.category || f.itemType)
        ? new Set(inventory(s, p, f).map((x) => x.code))
        : null;
    return s
      .all(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page=? AND deleted_at IS NULL AND state='APPROVED' ORDER BY code,effective_on",
        s.c,
        p,
        prices ? "rates" : "partners",
      )
      .flatMap((r) => {
        const d = JSON.parse(r.details),
          base = { project: p, code: r.code, name: r.name };
        if (!prices)
          return d.kind === "Supplier"
            ? [{ ...base, city: d.city, type: d.kind, status: r.state }]
            : [];
        if (
          (codes && !codes.has(r.code)) ||
          (f.from && d.effective < f.from) ||
          (f.to && d.effective > f.to)
        )
          return [];
        return [
          {
            ...base,
            unit: d.unit,
            source: d.source,
            effective: d.effective,
            ...(rates ? { rate: r.rate_paise / 100 } : {}),
          },
        ];
      });
  }
  const inactive = key === "items-inactive";
  const rows = inventory(s, p, f).filter(
    (r) =>
      r.status === (inactive ? "INACTIVE" : "ACTIVE") &&
      (!f.status || f.status === r.status),
  );
  if (inactive && (!f.status || f.status === "SUPERSEDED")) {
    for (const r of s.all(
      "SELECT code,name,details FROM mdm_changes WHERE company_id=? AND project_id=? AND page='items' AND state='SUPERSEDED' AND deleted_at IS NULL",
      s.c,
      p,
    )) {
      const d = JSON.parse(r.details);
      if (
        (!f.category || d.category === f.category) &&
        (!f.itemType || d.itemType === f.itemType)
      )
        rows.push({
          project: p,
          code: r.code,
          name: r.name,
          type: d.itemType,
          category: d.category,
          unit: d.unit,
          hsn: d.hsn,
          gst: d.gst,
          status: "SUPERSEDED",
        });
    }
  }
  if (key === "items-by-category") return group(rows, p);
  return key === "item-missing-tax"
    ? rows.filter((x) => !x.hsn || !x.gst)
    : rows;
}
export function summary(deps, a, q) {
  const { projects } = scope(deps, a, "items", q.projectId),
    s = store(deps, a),
    f = filters(q),
    month = today(deps).slice(0, 7);
  const access = mdmReports
    .filter(
      (r) =>
        projects.every((p) =>
          can(a, reportPermissions[r.key], { projectId: p.code }),
        ) &&
        (r.page !== "hsn-sac" ||
          isEnabled(deps.db, "ff.mdm.p0602", deps.config.mode, s.c)),
    )
    .map((r) => r.key);
  const rows = projects.flatMap((p) => read(s, p.code, "item-register", f));
  const duplicates = access.includes("item-duplicates")
    ? projects.reduce(
        (n, p) => n + requests(s, p.code, "item-duplicates", f).length,
        0,
      )
    : null;
  return {
    access,
    month,
    tiles: [
      rows.length,
      rows.filter(
        (r) =>
          r.created.startsWith(month) &&
          (!f.from || r.created >= f.from) &&
          (!f.to || r.created <= f.to),
      ).length,
      duplicates,
      rows.filter((r) => !r.hsn || !r.gst).length,
    ],
    chart: group(rows, "all"),
  };
}
export function registerReport(deps, a, key, q) {
  const def = mdmReports.find((r) => r.key === key);
  check(def, 422, "Unknown register");
  const { projects } = scope(deps, a, def.page, q.projectId);
  const s = store(deps, a),
    f = filters(q),
    day = today(deps);
  const rates = projects.every((p) =>
    can(a, ratePermission, { projectId: p.code }),
  );
  const page = Number(q.page ?? 1),
    size = Number(q.size ?? 500);
  check(
    Number.isSafeInteger(page) &&
      page > 0 &&
      page <= 100000 &&
      Number.isInteger(size) &&
      size > 0 &&
      size <= 1000,
    422,
    "Check page size",
  );
  const all = projects.flatMap((p) => read(s, p.code, key, f, day, rates));
  const cols = columns(sets[key] || sets["item-register"]).filter(
    (c) => rates || c.key !== "rate",
  );
  const countKey =
    { "item-tax-list": "hsn", "partner-changes": "reference" }[key] ?? "code";
  const totals = {
    project: "Total",
    ...(key === "items-by-category"
      ? { count: all.reduce((n, r) => n + r.count, 0) }
      : { [countKey]: all.length }),
  };
  return {
    columns: cols.map((c) =>
      c.key === countKey ? { ...c, aggregate: "count" } : c,
    ),
    rows: all.slice((page - 1) * size, page * size),
    totals,
    total: all.length,
    page,
    size,
  };
}
