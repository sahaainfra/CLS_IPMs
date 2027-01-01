import {
  cashCreate,
  cashView,
  payCreate,
  payRelease,
  payView,
} from "../../../shared/payments.js";
import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { store, today } from "../updates/store.js";
import {
  askException,
  cancelCash,
  cashProjects,
  cashReport,
  enterCash,
  listCash,
  payByBank,
  readCash,
} from "./cashLimit.js";
import { sendPaper } from "../core/documentFormats.js";
import { limitsPage } from "./payLimits.js";
import { paymentPaper } from "./paymentPrint.js";
import { markCritical, toPay } from "./payments.js";
import {
  addChequeBook,
  addLine,
  advanceChoices,
  approvalCode,
  bankFile,
  changeLine,
  chequeAccounts,
  clearLine,
  confirmCode,
  decideRun,
  discardRun,
  dropLine,
  listRuns,
  propose,
  readRun,
  releaseRun,
  returnLine,
  runOf,
  submitRun,
} from "./paymentRuns.js";
// The routes of payments. The third column is the right of the route.
const P = "/fin/payments/";
/** @type {any[]} */
export const paymentRoutes = [
  ["get", P + "runs", payView, (d, a, r) => listRuns(d, a, r.query)],
  ["get", P + "to-pay", payView, (d, a, r) => toPay(d, a, r.query)],
  ["get", P + "orders", payCreate, (d, a, r) => advanceChoices(d, a, r.query)],
  ["get", P + "limits", cashView, (d, a) => {
    cashProjects(d, a);
    return {
      ...limitsPage(store(d, a), today(d)),
      accounts: chequeAccounts(d, a),
      canPropose: can(a, payCreate) && can(a, "fin.change.create"),
    };
  }],
  ["get", P + "proposals/:id", payView, (d, a, r) => readRun(d, a, r.params.id)],
  ["get", P + "cash", cashView, (d, a, r) => listCash(d, a, r.query)],
  ["get", P + "cash/:id", cashView, (d, a, r) => readCash(d, a, r.params.id)],
  ["post", P + "runs/propose", payCreate, (d, a, r, key) => propose(d, a, r.body, key), 201],
  ["post", P + "proposals/:id/lines", payCreate, (d, a, r) => addLine(d, a, r.params.id, r.body)],
  ["put", P + "proposals/:id/lines/:line", payCreate, (d, a, r) => changeLine(d, a, r.params.id, r.params.line, r.body)],
  ["post", P + "proposals/:id/lines/:line/drop", payView, (d, a, r) => dropLine(d, a, r.params.id, r.params.line, r.body)],
  ["post", P + "proposals/:id/submit", payCreate, (d, a, r, key) => submitRun(d, a, r.params.id, key)],
  ["post", P + "proposals/:id/discard", payCreate, (d, a, r) => discardRun(d, a, r.params.id)],
  ["post", P + "proposals/:id/approve", payView, (d, a, r, key) => decideRun(d, a, r.params.id, r.body, key, r.sessionId), 200, approvalStep],
  ["post", P + "proposals/:id/release", payRelease, (d, a, r) => releaseRun(d, a, r.params.id), 200, releaseStep],
  ["post", P + "lines/:line/clear", payCreate, (d, a, r) => clearLine(d, a, r.params.line, r.body)],
  ["post", P + "lines/:line/return", payRelease, (d, a, r) => returnLine(d, a, r.params.line, r.body)],
  ["post", P + "critical", payCreate, (d, a, r) => markCritical(d, a, r.body)],
  ["post", P + "cheque-books", payRelease, (d, a, r) => addChequeBook(d, a, r.body), 201],
  ["post", P + "cash", cashCreate, (d, a, r, key) => enterCash(d, a, r.body, key), 201],
  ["post", P + "cash/:id/exception", cashCreate, (d, a, r, key) => askException(d, a, r.params.id, r.body, key)],
  ["post", P + "cash/:id/bank", cashCreate, (d, a, r) => payByBank(d, a, r.params.id)],
  ["post", P + "cash/:id/cancel", cashCreate, (d, a, r) => cancelCash(d, a, r.params.id)],
];
// The code of the person is checked and counted before the step, outside its
// transaction, so that a wrong try stays written.
function approvalStep(d, r) {
  approvalCode(d, r.actor, r.params.id, r.body, r.sessionId);
}
function releaseStep(d, r) {
  const { r: run } = runOf(d, r.actor, r.params.id, payRelease);
  if (run.state === "APPROVED")
    confirmCode(d, r.actor, r.body?.code, "payment-release:" + run.id);
}
/** The files: the bank file, the report on cash, the voucher and the advice. */
export const paymentFiles = [
  ["get", P + "proposals/:id/bank-file", payRelease],
  ["get", P + "cash-payments-over-limit", cashView],
  ["get", P + ":id/advice", payView],
  ["get", P + ":id/voucher", payView],
];
const csv = (res, name, text) => {
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="' + name + '"',
  });
  return res.send(text);
};
export function mountPayments(api, deps) {
  for (const [method, path, , run, status = 200, before] of paymentRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get")
        return res.json({ data: run(deps, req.actor, req) });
      before?.(deps, req);
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
  api.get(P + "proposals/:id/bank-file", (req, res) => {
    const f = bankFile(deps, req.actor, req.params.id);
    return csv(res, f.name, f.text);
  });
  api.get(P + "cash-payments-over-limit", (req, res) =>
    csv(res, "cash-payments-over-limit.csv", cashReport(deps, req.actor, req.query)),
  );
  for (const kind of ["advice", "voucher"])
    api.get(P + ":id/" + kind, async (req, res) =>
      sendPaper(res, await paymentPaper(deps, req, kind)),
    );
}
