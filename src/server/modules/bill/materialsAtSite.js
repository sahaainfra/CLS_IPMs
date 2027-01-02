// What a secured advance is paid on: the materials of the contract's list that lie in the
// stores of the project on a day, so bought and not built in yet. Stores knows the quantity
// and the rate (Step 16); nothing is typed here and nothing is written.
// The average over the stores, without losing a paisa on the way.
const average = (value, milli) => Number((value * 2n + BigInt(milli)) / (2n * BigInt(milli)));
export function materialsAtSite(g, itemIds, on) {
  if (!itemIds.length) return [];
  return g.s
    .all(
      `WITH m AS (SELECT item_id,store_id,sum(in_milli-out_milli) milli,max(seq) last FROM inv_stock_moves
        WHERE company_id=?1 AND project_id=?2 AND moved_on<=?3 AND item_id IN (SELECT value FROM json_each(?4)) AND deleted_at IS NULL GROUP BY item_id,store_id)
       SELECT i.id,i.code,i.name,p.stock_unit unit,m.milli,v.average_paise rate,coalesce(k.damaged_milli,0) damaged
       FROM m JOIN mdm_items i ON i.id=m.item_id JOIN mdm_item_profiles p ON p.id=i.id
       LEFT JOIN inv_stock_moves v ON v.company_id=?1 AND v.item_id=m.item_id AND v.store_id=m.store_id AND v.seq=m.last AND v.deleted_at IS NULL
       LEFT JOIN inv_stock k ON k.company_id=?1 AND k.item_id=m.item_id AND k.store_id=m.store_id AND k.deleted_at IS NULL
       ORDER BY i.name,i.code`,
      g.s.c,
      g.projectId,
      on < g.day ? on : g.day,
      JSON.stringify(itemIds),
    )
    .reduce((all, r) => {
      // Damaged pieces are no security for the client.
      const milli = Math.max(0, r.milli - r.damaged),
        row = all.find((x) => x.itemId === r.id),
        value = BigInt(milli) * BigInt(r.rate ?? 0);
      if (!milli) return all;
      if (row) {
        row.quantityMilli += milli;
        row.value += value;
      } else
        all.push({ itemId: r.id, code: r.code, name: r.name, unit: r.unit, quantityMilli: milli, value });
      return all;
    }, [])
    .map(({ value, ...m }) => ({ ...m, ratePaise: average(value, m.quantityMilli) }));
}
// The materials that the contract may name: the items that Stores keeps for the project.
export const stockItems = (g) =>
  g.s.all(
    `SELECT i.id,i.code,i.name,p.stock_unit unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
     WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND p.stock_unit IS NOT NULL ORDER BY i.name,i.code`,
    g.s.c,
    g.projectId,
  );
