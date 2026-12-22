export const percent = (a, b) => (b ? Math.round((10000 * a) / b) / 100 : 0);
export const withGst = (a, p) =>
  p == null ? null : a + Math.round((a * p) / 100);
export function distribute(amount, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let used = 0,
    running = 0;
  return weights.map((w) => {
    running += w;
    const next = sum ? Math.round(amount * (running / sum)) : 0,
      share = next - used;
    used = next;
    return share;
  });
}
export function saleByWbs(lines, mappings) {
  const out = {};
  for (const l of lines) {
    let nodes = mappings.filter((m) => m.line_id === l.id);
    if (!nodes.length) nodes = [{ wbs_code: l.wbs_code, share_bp: 10000 }];
    const amounts = distribute(
      l.amount_paise ?? Math.round((l.quantity_milli * l.rate_paise) / 1000),
      nodes.map((m) => m.quantity_milli ?? m.share_bp),
    );
    nodes.forEach((m, i) => {
      const k = m.wbs_code || "Not on a WBS node";
      out[k] = (out[k] || 0) + amounts[i];
    });
  }
  return out;
}
export function marginByWbs(cost, sale, target) {
  const result = Object.create(null);
  for (const code of new Set([...Object.keys(cost), ...Object.keys(sale)])) {
    const parts = code.split(".");
    for (let i = 1; i <= parts.length; i++) {
      const k = parts.slice(0, i).join("."),
        r = (result[k] ??= { code: k, cost: 0, sale: 0 });
      r.cost += cost[code] || 0;
      r.sale += sale[code] || 0;
      r.margin = r.sale - r.cost;
      r.pct = percent(r.margin, r.sale);
      r.word =
        r.margin < 0
          ? "Loss"
          : r.pct < target
            ? "Below target"
            : "Above target";
    }
  }
  return result;
}
