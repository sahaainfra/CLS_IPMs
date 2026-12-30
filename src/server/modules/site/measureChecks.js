// What a daily quantity is compared with: the work order of a subcontractor, the
// budget of the project for our gang, the plan of the day, and an open NCR. A row
// that is above one of the first three needs a reason.
import { needsReason, overPlan } from "../../../shared/siteMeasure.js";
import { check } from "../eng/validators.js";
import { current } from "../bud/service.js";
import { optionOf } from "./options.js";
// Quantities that are sent or approved. A draft counts for nothing, and a sheet
// that waits does count, so that two sheets cannot pass the limit side by side.
const counted = "r.state IN ('SUBMITTED','APPROVED') AND r.deleted_at IS NULL";
const sumOf = (g, sheetId, where, ...args) =>
  g.s.one(
    `SELECT coalesce(sum(r.quantity_milli),0) n FROM site_daily_measures r WHERE r.company_id=? AND r.project_id=? AND r.sheet_id IS NOT ? AND ${counted} AND ${where}`,
    g.s.c,
    g.projectId,
    sheetId,
    ...args,
  ).n;
// The work order holds what was certified before the ERP.
function orderLimit(g, sheetId, row) {
  const item = g.s.find("ctr_work_order_items", row.work_order_item_id),
    order = g.s.find("ctr_work_orders", item.work_order_id);
  return {
    word: "BEYOND_ORDER",
    before:
      item.certified_milli + sumOf(g, sheetId, "r.work_order_item_id=?", item.id),
    limit: item.quantity_milli,
    most:
      item.quantity_milli +
      Math.floor((item.quantity_milli * (order.tolerance_bp || 0)) / 10000),
  };
}
// The budget knows the work by its WBS code and not by who does it, so what the
// subcontractors did of it counts too. A work may stand on several lines of one
// unit. The line of the work itself comes before the line of its material, which
// holds the wastage too. A budget without a line in this unit says nothing.
function budgetLimit(g, sheetId, row) {
  const budget = current(g),
    limit =
      budget &&
      g.s.one(
        "SELECT max(quantity_milli) n FROM bud_lines WHERE company_id=? AND budget_id=? AND wbs_code=? AND unit=? AND deleted_at IS NULL GROUP BY category IN ('MATERIAL','PLANT_CONCRETE') ORDER BY category IN ('MATERIAL','PLANT_CONCRETE') LIMIT 1",
        g.s.c,
        budget.id,
        row.wbs_code,
        row.unit,
      )?.n;
  if (!limit) return null;
  const certified = g.s.one(
    "SELECT coalesce(sum(i.certified_milli),0) n FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL WHERE i.company_id=? AND i.project_id=? AND i.wbs_code=? AND i.unit=? AND i.deleted_at IS NULL",
    g.s.c,
    g.projectId,
    row.wbs_code,
    row.unit,
  ).n;
  return {
    word: "BEYOND_BUDGET",
    before:
      certified + sumOf(g, sheetId, "r.wbs_code=? AND r.unit=?", row.wbs_code, row.unit),
    limit,
    most: limit,
  };
}
const limitOf = (g, sheetId, row) =>
  row.work_order_item_id
    ? orderLimit(g, sheetId, row)
    : budgetLimit(g, sheetId, row);
const sameLimit = (a, b) =>
  a.work_order_item_id
    ? a.work_order_item_id === b.work_order_item_id
    : a.wbs_code === b.wbs_code && a.unit === b.unit;
// The rows of one sheet with the words of each. A row counts together with the
// rows before it on the sheet.
export function checkedRows(g, sheetId, rows) {
  const pct = optionOf(g.s, g.projectId, "site.opt.daily_measure_over_plan_pct");
  return rows.map((row, n) => {
    const limit = limitOf(g, sheetId, row),
      before =
        limit &&
        limit.before +
          rows
            .slice(0, n)
            .filter((x) => sameLimit(row, x))
            .reduce((sum, x) => sum + x.quantity_milli, 0),
      words = [];
    if (limit && before + row.quantity_milli > limit.most)
      words.push(limit.word);
    if (overPlan(row.quantity_milli, row.planned_qty, pct))
      words.push("ABOVE_PLAN");
    else if (row.planned_qty > row.quantity_milli) words.push("BELOW_PLAN");
    return {
      words,
      pct,
      ...(limit && { before, limit: limit.limit, most: limit.most }),
    };
  });
}
// The room that is left for a piece of work, for the form.
export function roomOf(g, row) {
  const x = limitOf(g, null, row);
  return x && { word: x.word, before: x.before, limit: x.limit, most: x.most };
}
const reasonText = {
  BEYOND_ORDER: () => "Beyond the work order: give a reason",
  BEYOND_BUDGET: () => "Beyond the budget quantity: give a reason",
  ABOVE_PLAN: (pct) => `Give a reason: more than ${pct} % above the plan`,
};
export function reasonsGiven(rows, checks) {
  rows.forEach((row, n) => {
    const word = !row.reason && needsReason.find((w) => checks[n].words.includes(w));
    check(!word, 422, word && reasonText[word](checks[n].pct));
  });
}
// ---------- an open NCR on the work ----------
// Quality has the NCRs with an activity and a place in words. Two places are the
// same when every word of the shorter one stands in the longer one. The name of the
// site in front of a place says nothing: the activity is of one site already.
const wordsOf = (place) =>
  new Set(
    String(place)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(" ")
      .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)),
  );
export function samePlace(a, b) {
  const [small, large] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.size - y.size);
  return [...small].every((w) => large.has(w));
}
export function openNcrs(s, projectIds) {
  const list = s.all(
    `SELECT id,reference,project_id,activity_id,wbs_code,location,status FROM qa_ncrs WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND (activity_id IS NOT NULL OR wbs_code IS NOT NULL)
     AND status NOT IN ('CLOSED','CONCESSION_APPROVED') AND deleted_at IS NULL ORDER BY reference`,
    s.c,
    JSON.stringify(projectIds),
  );
  const sites = !list.length
      ? []
      : s
          .all(
            "SELECT name FROM proj_sites WHERE company_id=? AND deleted_at IS NULL",
            s.c,
          )
          .map((x) => x.name + " · "),
    inside = (place) =>
      place.slice(sites.find((x) => place.startsWith(x))?.length ?? 0),
    // The activity says which work it is. Where one of the two names none, the WBS
    // code says it (a test or the client raises an NCR without an activity).
    sameWork = (n, row) =>
      n.activity_id && row.activity_id
        ? n.activity_id === row.activity_id
        : !!n.wbs_code && n.wbs_code === row.wbs_code;
  return (row) =>
    list
      .filter(
        (n) =>
          n.project_id === row.project_id &&
          sameWork(n, row) &&
          samePlace(inside(n.location), inside(row.location)),
      )
      .map((n) => ({ id: n.id, reference: n.reference, location: n.location, status: n.status }));
}
