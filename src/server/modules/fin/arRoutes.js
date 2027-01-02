import { arCreate, arView } from "../../../shared/receivables.js";
import { replay } from "../../platform/http/idempotency.js";
import { enterReceipt, receiptForm } from "./arReceipts.js";
import { ageing, clientTaxes, pipeline, shortList } from "./receivables.js";
// The routes of the receivables. The third column is the right of the route.
/** @type {any[]} */
export const receivableRoutes = [
  ["get", "/fin/receivables/pipeline", arView, (d, a, r) => pipeline(d, a, r.query)],
  ["get", "/fin/ar/ageing", arView, (d, a, r) => ageing(d, a, r.query)],
  ["get", "/fin/ar/short-payments", arView, (d, a, r) => shortList(d, a, r.query)],
  ["get", "/fin/ar/taxes", arView, (d, a, r) => clientTaxes(d, a, r.query)],
  ["get", "/fin/ar/receipts/form", arCreate, (d, a, r) => receiptForm(d, a, r.query)],
  ["post", "/fin/ar/receipts", arCreate, (d, a, r, key) => enterReceipt(d, a, r.body, key), 201],
];
export function mountReceivables(api, deps) {
  for (const [method, path, , run, status = 200] of receivableRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({ status, body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) } }));
      return res.status(result.status).json(result.body);
    });
}
