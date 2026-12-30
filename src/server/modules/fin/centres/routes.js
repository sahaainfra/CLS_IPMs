import { centresCreate, centresView } from "../../../../shared/finCentres.js";
import { replay } from "../../../platform/http/idempotency.js";
import { overheadRuns } from "./overheads.js";
import { centreStatement, costCentres, profitCentres } from "./statement.js";
import {
  changeTransfer,
  createTransfer,
  listTransfers,
  transferChoices,
} from "./transfers.js";
// The routes of the centres. The third column is the right of the route.
export const centreRoutes = [
  ["get", "/fin/cost-centres", centresView, (d, a, r) => costCentres(d, a, r.query)],
  ["get", "/fin/profit-centres", centresView, (d, a, r) => profitCentres(d, a, r.query)],
  ["get", "/fin/centres/:id/statement", centresView, (d, a, r) => centreStatement(d, a, r.params.id, r.query)],
  ["get", "/fin/overheads/runs", centresView, (d, a, r) => overheadRuns(d, a, r.query)],
  ["get", "/fin/centre-transfers", centresView, (d, a, r) => listTransfers(d, a, r.query)],
  ["get", "/fin/centre-transfers/choices", centresCreate, (d, a) => transferChoices(d, a)],
  ["post", "/fin/centre-transfers", centresCreate, (d, a, r, key) => createTransfer(d, a, r.body, key), 201],
  ["put", "/fin/centre-transfers/:id", centresCreate, (d, a, r, key) => changeTransfer(d, a, r.params.id, r.body, key)],
];
export function mountCentres(api, deps) {
  for (const [method, path, , run, status = 200] of centreRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get")
        return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
}
