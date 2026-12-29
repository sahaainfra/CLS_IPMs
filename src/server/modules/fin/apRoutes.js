import { apAnswer, apCreate, apHold, apView } from "../../../shared/payables.js";
import { replay } from "../../platform/http/idempotency.js";
import {
  askBill,
  changeBill,
  confirmService,
  createBill,
  grni,
  holdBill,
  listBills,
  matchAgain,
  matchDesk,
  readBillPage,
  releaseBill,
  submitBill,
} from "./ap.js";
import { billChoices } from "./apChoices.js";
import { dropNote, makeNote } from "./apFlow.js";
// The routes of supplier bills. The third column is the right of the route.
export const payableRoutes = [
  ["get", "/fin/ap/match-desk", apView, (d, a, r) => matchDesk(d, a, r.query)],
  ["get", "/fin/ap/bills", apView, (d, a, r) => listBills(d, a, r.query)],
  ["get", "/fin/ap/grni", apView, (d, a, r) => grni(d, a, r.query)],
  ["get", "/fin/ap/choices", apCreate, (d, a, r) => billChoices(d, a, r.query)],
  // Also open to the people who answer a question, without the money.
  ["get", "/fin/ap/bills/:id", apAnswer, (d, a, r) => readBillPage(d, a, r.params.id)],
  ["post", "/fin/ap/bills", apCreate, (d, a, r, key) => createBill(d, a, r.body, key), 201],
  ["put", "/fin/ap/bills/:id", apCreate, (d, a, r) => changeBill(d, a, r.params.id, r.body)],
  ["post", "/fin/ap/bills/:id/submit", apCreate, (d, a, r, key) => submitBill(d, a, r.params.id, key)],
  ["post", "/fin/ap/bills/:id/match", apCreate, (d, a, r) => matchAgain(d, a, r.params.id)],
  ["post", "/fin/ap/bills/:id/hold", apHold, (d, a, r) => holdBill(d, a, r.params.id, r.body)],
  ["post", "/fin/ap/bills/:id/release", apHold, (d, a, r) => releaseBill(d, a, r.params.id)],
  ["post", "/fin/ap/bills/:id/ask", apHold, (d, a, r, key) => askBill(d, a, r.params.id, r.body, key)],
  ["post", "/fin/ap/bills/:id/service", apView, (d, a, r) => confirmService(d, a, r.params.id, r.body)],
  ["post", "/fin/ap/bills/:id/debit-note", apCreate, (d, a, r, key) => makeNote(d, a, r.params.id, r.body, key), 201],
  ["post", "/fin/ap/bills/:id/debit-note/cancel", apCreate, (d, a, r) => dropNote(d, a, r.params.id)],
];
export function mountPayables(api, deps) {
  for (const [method, path, , run, status = 200] of payableRoutes)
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
