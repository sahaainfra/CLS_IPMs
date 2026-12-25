import { scope } from "./access.js";
import { store, today } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { splitGst } from "../../../shared/gst.js";
import { itemRecord } from "./categories.js";
export const ratePermission = "mdm.item.rate.view";
export function taxFields(key, f) {
  if (key === "states") {
    check(
      /^[A-Z]{2}$/.test(f.code) &&
        /^\d{2}$/.test(f.gstState) &&
        ["", "Yes", "No"].includes(f.site),
      422,
      "Enter state and two-digit GST code",
    );
  }
  if (["gst-rates", "hsn-sac"].includes(key)) {
    check(
      (!f.effective || date(f.effective)) &&
        (!f.until || (date(f.until) && f.effective && f.until >= f.effective)),
      422,
      "Check the date range",
    );
    if (f.cess)
      check(
        /^\d{1,3}(\.\d{1,3})?$/.test(f.cess) && Number(f.cess) <= 100,
        422,
        "Invalid cess percentage",
      );
  }
}
export function saveTerms(s, key, f, id) {
  if (!["gst-rates", "hsn-sac"].includes(key)) return;
  const old = s.find("mdm_tax_terms", id);
  if (f.until || f.cess || old)
    s.save(
      "mdm_tax_terms",
      {
        effective_to: f.until || null,
        cess_milli: Math.round(Number(f.cess || 0) * 1000),
      },
      old,
      id,
    );
}
function rate(r) {
  return {
    code: r.code,
    rate: r.rate_milli / 1000,
    cgst: r.cgst_ten_thousandths / 10000,
    sgst: r.sgst_ten_thousandths / 10000,
    igst: r.igst_milli / 1000,
    cess: r.cess_milli / 1000,
    effectiveFrom: r.effective_from,
    effectiveTo: r.effective_to,
  };
}
// A later approved effective date supersedes the preceding period.
export function taxBook(s, p, day) {
  const codes = s.all(
    "SELECT * FROM mdm_gst_codes WHERE company_id=? AND project_id=? ORDER BY code,effective_from DESC",
    s.c,
    p,
  );
  const mappings = s.all(
    `SELECT m.id,m.code,m.name,m.details,m.effective_on,t.effective_to FROM mdm_changes m LEFT JOIN mdm_tax_terms t ON t.id=m.id AND t.company_id=m.company_id AND t.deleted_at IS NULL WHERE m.company_id=? AND m.project_id=? AND m.page='hsn-sac' AND m.state='APPROVED' AND m.deleted_at IS NULL ORDER BY m.code,m.effective_on DESC`,
    s.c,
    p,
  );
  const current = new Map(),
    hsn = new Map();
  for (const r of codes)
    if (!current.has(r.code) && r.effective_from <= day)
      current.set(r.code, {
        ...rate(r),
        id: r.id,
        closed: !!r.effective_to && r.effective_to < day,
      });
  const seen = new Set();
  for (const m of mappings) {
    if (seen.has(m.code) || m.effective_on > day) continue;
    seen.add(m.code);
    if (m.effective_to && m.effective_to < day) continue;
    hsn.set(m.code, {
      id: m.id,
      code: m.code,
      name: m.name,
      gst: JSON.parse(m.details).gst,
    });
  }
  const states = s
    .all(
      "SELECT code,name,details FROM mdm_states WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY code",
      s.c,
      p,
    )
    .map((r) => JSON.parse(r.details));
  return { current, hsn, states };
}
export function fillGst(s, p, f, day) {
  const { current, hsn } = taxBook(s, p, day);
  const mapped = hsn.get(f.hsn)?.gst;
  if (!f.gst && mapped) f.gst = mapped;
  check(!f.hsn || mapped, 422, "Choose an HSN or SAC in force");
  check(
    !f.gst || (current.has(f.gst) && !current.get(f.gst).closed),
    422,
    "Choose a GST code in force. Closed codes are for old bills only.",
  );
  if (mapped && mapped !== f.gst) f.hsnDefault = mapped;
}
export function gstLookup(deps, a, q) {
  const { projects } = scope(deps, a, "gst-rates", q.projectId);
  const day = q.date ?? today(deps);
  check(
    date(day) &&
      ((valid(q.code) && q.hsn === undefined && /^[A-Z0-9_-]+$/.test(q.code)) ||
        (q.code === undefined &&
          typeof q.hsn === "string" &&
          /^\d{4}(\d{2}){0,2}$/.test(q.hsn))),
    422,
    "Enter GST code or HSN and date",
  );
  const s = store(deps, a);
  const results = projects.map(({ code: p }) => {
    const { current, hsn } = taxBook(s, p, day);
    const r = current.get(q.code || hsn.get(q.hsn)?.gst);
    return r && !r.closed
      ? { ...r, id: undefined, date: day, hsn: q.hsn }
      : null;
  });
  check(
    results.every((r) => JSON.stringify(r) === JSON.stringify(results[0])),
    422,
    "Select one project",
  );
  check(results[0], 404, "No rate in force on this date");
  return results[0];
}
function prices(s, p, day) {
  const list = s.all(
    "SELECT code,rate_paise,details FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND state='APPROVED' AND effective_on<=? AND deleted_at IS NULL ORDER BY effective_on",
    s.c,
    p,
    day,
  );
  return new Map(
    list.map((x) => [
      x.code,
      { paise: x.rate_paise, unit: JSON.parse(x.details).unit },
    ]),
  );
}
export function taxOverview(deps, a, q) {
  const { projects } = scope(deps, a, "gst-rates", q.projectId);
  const day = q.date ?? today(deps);
  check(date(day));
  const s = store(deps, a);
  return projects.map(({ code: p }) => {
    const { current, hsn, states } = taxBook(s, p, day);
    const rows = [...current.values()].map((r) => {
      const mapped = [...hsn.values()].filter((h) => h.gst === r.code);
      return {
        ...r,
        count: mapped.length,
        examples: mapped.slice(0, 3).map((x) => x.name),
      };
    });
    const rates = prices(s, p, day);
    const items = can(a, ratePermission, { projectId: p })
      ? s
          .all(
            "SELECT id,code,name,hsn,gst_code FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND deleted_at IS NULL ORDER BY code",
            s.c,
            p,
          )
          .filter((x) => rates.has(x.code) && (x.hsn || x.gst_code))
      : [];
    const missing = s.one(
      "SELECT count(*) AS n FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND (hsn IS NULL OR gst_code IS NULL) AND deleted_at IS NULL",
      s.c,
      p,
    ).n;
    return {
      projectId: p,
      rows,
      mappings: [...hsn.values()],
      states,
      items,
      missing,
      day,
    };
  });
}
// The code of the HSN, unless the item was approved with a code of its own.
export function itemTaxCode(s, p, item, hsn) {
  const override = s.one(
    "SELECT details FROM mdm_changes WHERE company_id=? AND project_id=? AND page='items' AND code=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
    s.c,
    p,
    item.code,
  );
  return override && JSON.parse(override.details).hsnDefault
    ? item.gst_code
    : hsn.get(item.hsn)?.gst || item.gst_code;
}
export function itemGst(deps, a, id, q) {
  const item = itemRecord(deps, a, id, q.projectId),
    p = item.project_id;
  scope(deps, a, "gst-rates", p);
  check(can(a, ratePermission, { projectId: p }), 403, "Rate access denied");
  const day = q.date ?? today(deps);
  check(
    date(day) && (q.supplierState === undefined || valid(q.supplierState)),
    422,
    "Check date and supplier state",
  );
  const s = store(deps, a),
    { current, hsn, states } = taxBook(s, p, day);
  const site = states.find((x) => x.site === "Yes");
  const supplier =
    q.supplierState === undefined
      ? site
      : states.find((x) =>
          [x.code, x.gstState, x.name].some(
            (v) => v.toLowerCase() === q.supplierState.toLowerCase(),
          ),
        );
  check(site && supplier, 422, "Check supplier and project states");
  const tax = current.get(itemTaxCode(s, p, item, hsn));
  const price = prices(s, p, day).get(item.code);
  check(
    tax && !tax.closed && price,
    404,
    "No approved rate for this item and date",
  );
  const sameState = site.code === supplier.code,
    split = splitGst(price.paise, tax.rate, sameState);
  const cess = splitGst(price.paise, tax.cess, false).igst;
  return {
    ...tax,
    hsn: item.hsn,
    date: day,
    amount: price.paise,
    unit: price.unit,
    sameState,
    ...split,
    cessPaise: cess,
    total: split.total + cess,
  };
}
