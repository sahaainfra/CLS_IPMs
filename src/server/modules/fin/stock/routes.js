import { stockRight } from "../../../../shared/finStock.js";
import { valuation } from "./ledger.js";
import { atSite } from "./site.js";
import { slowStock } from "./slow.js";
import { reconciliation } from "./use.js";
// The calls of the page Stock in the books. It reads; nothing is written here.
export const stockRoutes = [
  ["get", "/fin/stock/valuation", stockRight, valuation],
  ["get", "/fin/stock/at-site", stockRight, atSite],
  ["get", "/fin/stock/reconciliation", stockRight, reconciliation],
  ["get", "/fin/stock/slow", stockRight, slowStock],
];
export function mountStock(api, deps) {
  for (const [method, path, , read] of stockRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      res.json({ data: read(deps, req.actor, req.query) });
    });
}
