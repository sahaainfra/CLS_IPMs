import { replay } from "../../platform/http/idempotency.js";
import {
  createChange,
  listChanges,
  readChange,
  resubmitChange,
  withdrawChange,
} from "./changes.js";
import { financeHome } from "./home.js";
import {
  gstSettings,
  listAccounts,
  listBankAccounts,
  listCostCodes,
  listMappings,
  listPostingRules,
  readBankAccount,
} from "./service.js";
import {
  banks,
  currencies,
  paymentTerms,
  tdsForms,
  tdsSections,
} from "../mdm/commonLists.js";
export const financeRoutes = [
  ["get", "/fin/home", (d, a, r) => financeHome(d, a, r.query.projectId)],
  ["get", "/fin/accounts", (d, a) => listAccounts(d, a)],
  ["get", "/fin/cost-codes", (d, a) => listCostCodes(d, a)],
  ["get", "/fin/category-mappings", (d, a) => listMappings(d, a)],
  ["get", "/fin/bank-accounts", (d, a) => listBankAccounts(d, a)],
  [
    "get",
    "/fin/bank-accounts/:code",
    (d, a, r) => readBankAccount(d, a, r.params.code),
  ],
  ["get", "/fin/gst-settings", (d, a) => gstSettings(d, a)],
  ["get", "/fin/posting-rules", (d, a) => listPostingRules(d, a)],
  ["get", "/fin/changes", (d, a, r) => listChanges(d, a, r.query)],
  ["get", "/fin/changes/:id", (d, a, r) => readChange(d, a, r.params.id)],
  [
    "post",
    "/fin/changes",
    (d, a, r, key) => createChange(d, a, r.body, key),
    202,
  ],
  [
    "post",
    "/fin/changes/:id/resubmit",
    (d, a, r, key) => resubmitChange(d, a, r.params.id, r.body, key),
  ],
  [
    "post",
    "/fin/changes/:id/withdraw",
    (d, a, r, key) => withdrawChange(d, a, r.params.id, r.body, key),
  ],
  ["get", "/mdm/common/tds-sections", (d, a) => tdsSections(d, a)],
  ["get", "/mdm/common/tds-forms", (d, a) => tdsForms(d, a)],
  ["get", "/mdm/common/currencies", (d, a) => currencies(d, a)],
  ["get", "/mdm/common/banks", (d, a) => banks(d, a)],
  ["get", "/mdm/common/payment-terms", (d, a) => paymentTerms(d, a)],
];
export function mount(api, deps) {
  for (const [method, path, run, status = 200] of financeRoutes)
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
