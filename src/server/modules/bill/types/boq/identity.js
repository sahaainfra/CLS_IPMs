// One item of the contract through the versions of its BOQ (ERP-147). A new version of
// Step 11 writes its lines anew, so the same item has another id in each. What was measured
// and billed of it goes on: the code and the unit say that it is the same item.
const kept = new WeakMap();
function linesOf(g) {
  if (kept.has(g)) return kept.get(g);
  const rows = g.s.all(
      `SELECT b.id,b.record_id version,coalesce(b.item_code,w.code) code,b.unit FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.kind='VERSION' AND r.state='APPROVED' AND r.deleted_at IS NULL
       LEFT JOIN proj_wbs w ON w.id=b.wbs_id WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL ORDER BY r.created_at DESC,r.rowid DESC`,
      g.s.c,
      g.projectId,
    ),
    same = Map.groupBy(rows, (r) => r.code + "|" + r.unit),
    out = new Map();
  for (const group of same.values()) {
    // A code that stands twice in one version names two items. Then each line is its own.
    const clear = new Set(group.map((r) => r.version)).size === group.length;
    for (const r of group) out.set(r.id, clear ? group.map((x) => x.id) : [r.id]);
  }
  kept.set(g, out);
  return out;
}
// The ids of the lines that are this item, as a list and for json_each().
export const sameItem = (g, id) => linesOf(g).get(id) ?? [id];
// The line of an item in the newest version that has it: its contract quantity is the one
// that counts, also for work that was measured under an older version.
export const lineInForce = (g, id) => (id ? g.s.find("proj_boq_lines", sameItem(g, id)[0]) : null);
export const sameItemJson = (g, id) => JSON.stringify(id ? sameItem(g, id) : []);
// What stands for the item in a list: the same in every version.
export const itemKey = (g, id) => (id ? [...sameItem(g, id)].sort()[0] : null);
// What is known of an item beside the BOQ: the forecast, the part, and what the paper book
// had of it before the ERP. An item that the BOQ of the ERP has not is named by its code.
export const knownOf = (g, { boqLineId = null, code = null }) =>
  g.s.one(
    `SELECT * FROM bill_qty_forecasts WHERE company_id=? AND project_id=? AND (boq_line_id IN (SELECT value FROM json_each(?)) OR ? IS NULL AND boq_line_id IS NULL AND item_code=?) AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    sameItemJson(g, boqLineId),
    boqLineId,
    code,
  );
// The rows of one item in a table, as the end of a WHERE with its one value.
export const ofItem = (g, { boqLineId = null, code = null }, row = "") =>
  boqLineId
    ? [`${row}boq_line_id IN (SELECT value FROM json_each(?))`, sameItemJson(g, boqLineId)]
    : [`${row}boq_line_id IS NULL AND ${row}extra_item_id IS NULL AND ${row}stage_id IS NULL AND ${row}item_code=?`, code];
