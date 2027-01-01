import { replay } from "../../platform/http/idempotency.js";
import {
  createChange,
  listChanges,
  readChange,
  resubmitChange,
  withdrawChange,
} from "./changes.js";
import { chartFile, checkImport } from "./accountImport.js";
import { financeHome } from "./home.js";
import {
  accountUsedBy,
  checkPosting,
  dimensionRules,
  noDirectChange,
  postingChoices,
} from "./postings.js";
import { setupReport } from "./reports.js";
import { masterRevisions } from "./revisions.js";
import {
  gstSettings,
  listAccounts,
  listBankAccounts,
  listCostCodes,
  listMappings,
  listPostingRules,
  readBankAccount,
  similarCodes,
} from "./service.js";
import {
  banks,
  currencies,
  paymentTerms,
  tdsForms,
  tdsSections,
} from "../mdm/commonLists.js";
import {
  applyMapping,
  mappingRules,
  previewMapping,
  saveRules,
} from "./wbsMapping.js";
import { rulesHealth } from "./health.js";
import { getAccountSettings, optionRequest } from "./options.js";
import { repost, runNow } from "./engine.js";
import {
  coverage,
  failedPostings,
  listJournals,
  moduleMatch,
  oneJournal,
} from "./postingPages.js";
import { docBar, trace } from "./trace.js";
import { drill } from "./drill.js";
import { auditTrail, refuseJournal } from "./auditTrail.js";
import { dryRun, replayRequest } from "./replay.js";
import { defaultsRequest, missingDefaults } from "./ruleDefaults.js";
import { partyPapers, partyRoutes } from "./parties/routes.js";
export const financeRoutes = [
  ["get", "/fin/home", (d, a, r) => financeHome(d, a, r.query.projectId)],
  ["get", "/fin/accounts", (d, a) => listAccounts(d, a)],
  [
    "get",
    "/fin/accounts/:code/used-by",
    (d, a, r) => accountUsedBy(d, a, r.params.code),
  ],
  [
    "get",
    "/fin/accounts/:code/dimension-rules",
    (d, a, r) => dimensionRules(d, a, r.params.code),
  ],
  ["get", "/fin/postings/choices", (d, a) => postingChoices(d, a)],
  [
    "get",
    "/fin/cost-codes",
    (d, a, r) =>
      listCostCodes(d, a, { withUsage: r.query.withUsage === "true" }),
  ],
  [
    "get",
    "/fin/cost-codes/similar",
    (d, a, r) => similarCodes(d, a, r.query.name),
  ],
  ["get", "/fin/category-mappings", (d, a) => listMappings(d, a)],
  [
    "get",
    "/fin/wbs-mapping/rules",
    (d, a, r) => mappingRules(d, a, r.query.projectId),
  ],
  ["put", "/fin/wbs-mapping/rules", (d, a, r) => saveRules(d, a, r.body)],
  [
    "post",
    "/fin/wbs-mapping/apply",
    (d, a, r) => applyMapping(d, a, r.body),
    201,
  ],
  ["get", "/fin/bank-accounts", (d, a) => listBankAccounts(d, a)],
  [
    "get",
    "/fin/bank-accounts/:code",
    (d, a, r) => readBankAccount(d, a, r.params.code),
  ],
  ["get", "/fin/gst-settings", (d, a) => gstSettings(d, a)],
  ["get", "/fin/posting-rules", (d, a) => listPostingRules(d, a)],
  [
    "get",
    "/fin/masters/:type/:id/revisions",
    (d, a, r) => masterRevisions(d, a, r.params.type, r.params.id),
  ],
  [
    "get",
    "/fin/setup-reports/:key",
    (d, a, r) => setupReport(d, a, r.params.key, r.query),
  ],
  [
    "get",
    "/fin/settings/accounts",
    (d, a, r) => getAccountSettings(d, a, r.query),
  ],
  // It sends a change request. The option itself changes on the approval.
  [
    "put",
    "/fin/settings/accounts/:key",
    (d, a, r, key) =>
      createChange(d, a, optionRequest(d, a, r.params.key, r.body), key),
    202,
  ],
  ["get", "/fin/rules/health", (d, a) => rulesHealth(d, a)],
  ["get", "/fin/postings/coverage", (d, a, r) => coverage(d, a, r.query)],
  [
    "get",
    "/fin/postings/module-match",
    (d, a, r) => moduleMatch(d, a, r.query),
  ],
  ["get", "/fin/postings/failed", (d, a, r) => failedPostings(d, a, r.query)],
  [
    "post",
    "/fin/postings/failed/:id/repost",
    (d, a, r) => repost(d, a, r.params.id),
  ],
  // What waits now, without the wait for the next minute. Also the failed ones.
  ["post", "/fin/postings/run", (d, a, r) => runNow(d, a, r.body)],
  ["get", "/fin/postings/defaults", (d, a) => missingDefaults(d, a)],
  [
    "post",
    "/fin/postings/defaults",
    (d, a, r, key) => createChange(d, a, defaultsRequest(d, a, r.body), key),
    202,
  ],
  ["get", "/fin/postings/replay", (d, a, r) => dryRun(d, a, r.query)],
  [
    "post",
    "/fin/postings/replay",
    (d, a, r, key) => createChange(d, a, replayRequest(d, a, r.body), key),
    202,
  ],
  ["get", "/fin/journals", (d, a, r) => listJournals(d, a, r.query)],
  ["get", "/fin/journals/:id", (d, a, r) => oneJournal(d, a, r.params.id)],
  [
    "get",
    "/fin/trace/:docType/:id",
    (d, a, r) => trace(d, a, r.params.docType, r.params.id),
  ],
  [
    "get",
    "/fin/doc-bar/:docType/:id",
    (d, a, r) => docBar(d, a, r.params.docType, r.params.id),
  ],
  ["get", "/fin/drill", (d, a, r) => drill(d, a, r.query)],
  ["get", "/fin/audit-trail", (d, a, r) => auditTrail(d, a, r.query)],
  ...partyRoutes,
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
// These answer a question and save nothing, so they need no request key.
const checks = [
  ["/fin/postings/check", checkPosting],
  ["/fin/accounts/import-check", checkImport],
  ["/fin/wbs-mapping/preview", previewMapping],
];
const chart = (deps, req, res) => {
  const file = chartFile(deps, req.actor);
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Disposition": 'attachment; filename="chart-of-accounts.csv"',
  });
  // The mark at the start keeps other scripts readable in a spreadsheet.
  return res.type("text/csv").send("\uFEFF" + file);
};
export const otherFinanceRoutes = [
  ...checks.map(([path, run]) => [
    "post",
    path,
    (deps, req, res) => {
      res.set("Cache-Control", "private, no-store");
      return res.json({ data: run(deps, req.actor, req.body) });
    },
  ]),
  ["get", "/fin/accounts/export", chart],
  // The try is written in the log and refused.
  ...["put", "patch", "delete"].map((method) => [
    method,
    "/fin/journals/:id",
    (deps, req) => refuseJournal(deps, req.actor, req.params.id, req.method),
  ]),
  ...partyPapers,
  ...[
    "/fin/accounts/:code",
    "/fin/accounts/:code/dimension-rules",
    "/fin/cost-codes/:code",
  ].flatMap((path) =>
    ["put", "patch", "delete"].map((method) => [method, path, noDirectChange]),
  ),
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
  for (const [method, path, run] of otherFinanceRoutes)
    api[method](path, (req, res) => run(deps, req, res));
}
