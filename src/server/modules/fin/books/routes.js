import {
  ledgerView,
  vouchersCreate,
  vouchersView,
} from "../../../../shared/finBooks.js";
import { replay } from "../../../platform/http/idempotency.js";
import { sendPaper } from "../../core/documentFormats.js";
import { readBook } from "./books.js";
import { bookFile } from "./files.js";
import { ledger } from "./ledger.js";
import { trialBalance } from "./trial.js";
import {
  changeVoucher,
  createVoucher,
  dropVoucher,
  listVouchers,
  readVoucher,
  submitVoucher,
  voucherChoices,
  voucherParties,
  wrongVoucher,
} from "./vouchers.js";
// The routes of the books. The third column is the right of the route. A route
// with a report key gives its Excel and PDF with `format`.
export const bookRoutes = [
  [
    "get",
    "/fin/books/:book",
    ledgerView,
    (d, a, r) => readBook(d, a, r.params.book, r.query),
    200,
    "fin-book",
  ],
  [
    "get",
    "/fin/ledger",
    ledgerView,
    (d, a, r) => ledger(d, a, r.query),
    200,
    "fin-ledger",
  ],
  [
    "get",
    "/fin/trial-balance",
    ledgerView,
    (d, a, r) => trialBalance(d, a, r.query),
    200,
    "fin-trial-balance",
  ],
  [
    "get",
    "/fin/vouchers",
    vouchersView,
    (d, a, r) => listVouchers(d, a, r.query),
    200,
    "fin-manual-vouchers",
  ],
  [
    "get",
    "/fin/vouchers/choices",
    vouchersCreate,
    (d, a, r) => voucherChoices(d, a, r.query),
  ],
  [
    "get",
    "/fin/vouchers/parties/:line",
    vouchersCreate,
    (d, a, r) => voucherParties(d, a, r.params.line),
  ],
  [
    "get",
    "/fin/vouchers/wrong",
    vouchersCreate,
    (d, a, r) => wrongVoucher(d, a, r.query),
  ],
  [
    "get",
    "/fin/vouchers/:id",
    vouchersView,
    (d, a, r) => readVoucher(d, a, r.params.id),
  ],
  [
    "post",
    "/fin/journals",
    vouchersCreate,
    (d, a, r, key) => createVoucher(d, a, r.body, key),
    201,
  ],
  [
    "put",
    "/fin/vouchers/:id",
    vouchersCreate,
    (d, a, r) => changeVoucher(d, a, r.params.id, r.body),
  ],
  [
    "post",
    "/fin/vouchers/:id/submit",
    vouchersCreate,
    (d, a, r, key) => submitVoucher(d, a, r.params.id, key),
  ],
  [
    "post",
    "/fin/vouchers/:id/drop",
    vouchersCreate,
    (d, a, r) => dropVoucher(d, a, r.params.id),
  ],
];
export function mountBooks(api, deps) {
  for (const [method, path, , run, status = 200, report] of bookRoutes)
    api[method](path, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const { format, view } = req.query;
        if (report && (view || (format && format !== "json")))
          return sendPaper(
            res,
            await bookFile(deps, req.actor, report, {
              format: "pdf",
              ...req.params,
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
