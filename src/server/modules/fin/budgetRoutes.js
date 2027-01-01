import {
  accrualConfirm,
  accrualRun,
  alertReport,
  bcaReport,
  bcaView,
  releaseCreate,
} from "../../../shared/budgetActual.js";
import { replay } from "../../platform/http/idempotency.js";
import { sendPaper } from "../core/documentFormats.js";
import {
  changeAccrual,
  confirmAccruals,
  createSpread,
  decideSpread,
  dropAccrual,
  listAccruals,
  runAccruals,
  standingOn,
} from "./accruals.js";
import { bcaPapers, bcaScope, budgetActual } from "./budgetActual.js";
import { askRelease, listAlerts, readAlert, seeAlert } from "./budgetAlerts.js";
import { budgetFile } from "./budgetFiles.js";
// The routes of budget against actual, the accruals and the alerts. The third
// column is the right of the route. A route with a report key gives its Excel and
// PDF with `format`.
const withAccruals = (d, a, q) => {
  const page = budgetActual(d, a, q);
  return {
    ...page,
    accruals: standingOn(bcaScope(d, a, page.project), page.asOf),
  };
};
export const budgetActualRoutes = [
  ["get", "/fin/bca", bcaView, (d, a, r) => withAccruals(d, a, r.query), 200, bcaReport],
  ["get", "/fin/bca/papers", bcaView, (d, a, r) => bcaPapers(d, a, r.query)],
  ["get", "/fin/accruals", bcaView, (d, a, r) => listAccruals(d, a, r.query)],
  ["post", "/fin/accruals/run", accrualRun, (d, a, r) => runAccruals(d, a, r.body)],
  ["post", "/fin/accruals/confirm", accrualConfirm, (d, a, r) => confirmAccruals(d, a, r.body)],
  ["put", "/fin/accruals/:id", accrualRun, (d, a, r) => changeAccrual(d, a, r.params.id, r.body)],
  ["post", "/fin/accruals/:id/drop", accrualRun, (d, a, r) => dropAccrual(d, a, r.params.id, r.body)],
  ["post", "/fin/spreads", accrualRun, (d, a, r, key) => createSpread(d, a, r.body, key), 201],
  ["post", "/fin/spreads/:id/confirm", accrualConfirm, (d, a, r) => decideSpread(d, a, r.params.id, r.body, true)],
  ["post", "/fin/spreads/:id/drop", accrualRun, (d, a, r) => decideSpread(d, a, r.params.id, r.body, false)],
  ["get", "/fin/budget-alerts", bcaView, (d, a, r) => listAlerts(d, a, r.query), 200, alertReport],
  ["get", "/fin/budget-alerts/:id", bcaView, (d, a, r) => readAlert(d, a, r.params.id)],
  ["post", "/fin/budget-alerts/:id/seen", bcaView, (d, a, r) => seeAlert(d, a, r.params.id)],
  ["post", "/fin/budget-alerts/:id/release", releaseCreate, (d, a, r, key) => askRelease(d, a, r.params.id, r.body, key), 201],
];
export function mountBudgetActual(api, deps) {
  for (const [method, path, , run, status = 200, report] of budgetActualRoutes)
    api[method](path, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const { format, view } = req.query;
        if (report && (view || (format && format !== "json")))
          return sendPaper(
            res,
            await budgetFile(deps, req.actor, report, {
              format: "pdf",
              ...req.query,
            }),
          );
        return res.json({ data: run(deps, req.actor, req) });
      }
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
}
