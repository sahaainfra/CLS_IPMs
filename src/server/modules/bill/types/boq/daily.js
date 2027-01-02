// The work of each day of the items of a BOQ at the rate of the contract (ERP-147): the
// rows that the site measured, sent or approved, and what the book has without a row of
// the site. It says what was done and is never the basis of a bill; the value of the day
// (ERP-150) reads it. Each row is rounded once, so the days of two periods add up.
import { outsideKind } from "../../../proj/outsideBoq.js";
import { priced } from "../../calc.js";
export function dailyOf(g, { partOf, from, to }) {
  const rows = [
    ...g.s.all(
      `SELECT m.day,m.boq_line_id boqLineId,NULL code,NULL extraItemId,m.quantity_milli milli,b.rate_paise rate,m.unit,m.state='APPROVED' approved,h.reference no
       FROM site_daily_measures m JOIN site_daily_measure_sheets h ON h.id=m.sheet_id AND h.deleted_at IS NULL JOIN proj_boq_lines b ON b.id=m.boq_line_id AND b.unit=m.unit JOIN proj_records r ON r.id=b.record_id AND r.kind<>?
       WHERE m.company_id=? AND m.project_id=? AND m.state IN ('SUBMITTED','APPROVED') AND m.quantity_milli>0 AND m.day BETWEEN ? AND ? AND m.deleted_at IS NULL`,
      outsideKind,
      g.s.c,
      g.projectId,
      from,
      to,
    ),
    ...g.s.all(
      `SELECT e.measured_on day,e.boq_line_id boqLineId,e.item_code code,e.extra_item_id extraItemId,e.quantity_milli milli,e.rate_paise rate,e.unit,e.state='APPROVED' approved,e.reference no
       FROM bill_mb_entries e WHERE e.company_id=? AND e.project_id=? AND e.state IN ('SUBMITTED','APPROVED') AND e.stage_id IS NULL AND e.measured_on BETWEEN ? AND ? AND e.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM bill_mb_sources x WHERE x.entry_id=e.id AND x.deleted_at IS NULL)`,
      g.s.c,
      g.projectId,
      from,
      to,
    ),
  ];
  return rows
    .map((r) => ({ ...r, approved: !!r.approved, partId: partOf?.(r) ?? null, valuePaise: r.rate ? priced(r.milli, r.rate) : null }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.no.localeCompare(b.no));
}
