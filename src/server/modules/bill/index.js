import { replay } from "../../platform/http/idempotency.js";
import {
  advanceType,
  billType,
  certificationType,
  deductionType,
  measureType,
  overrideType,
  receiptType,
} from "../../../shared/bill.js";
import { billResolver, overrideResolver } from "./bills.js";
import { certificationResolver } from "./certifications.js";
import { measureResolver } from "./measurements.js";
import { receiptResolver } from "./receipts.js";
import { checklistResolver } from "./billPapers.js";
import { checklistType } from "../../../shared/billRa.js";
import { advanceResolver } from "./advances.js";
import { clientDeductionResolver } from "./clientDeductions.js";
import { typeChangeResolver } from "./partTypes.js";
import { typeChangeType } from "../../../shared/billTypes.js";
import "../../../shared/words/billTypes.js";
import { deviationAnswerResolver, deviationResolver } from "./deviations.js";
import { extraAnswerResolver, extraResolver } from "./extraItems.js";
import { deviationAnswerType, deviationType, extraAnswerType, extraType } from "../../../shared/billDeviation.js";
import "../../../shared/words/billDeviation.js";
import { requestResolver } from "./securityRequests.js";
import { requestType } from "../../../shared/billGuarantees.js";
import "../../../shared/words/billBoq.js";
import { stageChangeResolver } from "./stageMaster.js";
import { stageChangeType } from "../../../shared/billStages.js";
import "../../../shared/words/billStages.js";
import { termsResolver } from "./contractTerms.js";
import { termsType } from "../../../shared/billTerms.js";
import "../../../shared/words/billTerms.js";
import "../../../shared/words/billBook.js";
import "../../../shared/words/billRa.js";
import "../../../shared/words/billDeductions.js";
import "../../../shared/words/billPrice.js";
import "../../../shared/words/billCert.js";
import "../../../shared/words/billGuarantees.js";
import { invoiceType } from "../../../shared/billInvoice.js";
import "../../../shared/words/billInvoice.js";
import { invoiceResolver } from "./taxInvoices.js";
import { billRoutes } from "./routes.js";
import { sendPaper } from "../core/documentFormats.js";
import { online, paperFiles } from "./service.js";
import "./events.js";
import "./home.js";
import "./close.js";
import "../../../shared/words/billHome.js";
const resolvers = {
  [measureType]: measureResolver,
  [billType]: billResolver,
  [overrideType]: overrideResolver,
  [certificationType]: certificationResolver,
  [receiptType]: receiptResolver,
  [termsType]: termsResolver,
  [checklistType]: checklistResolver,
  [advanceType]: advanceResolver,
  [deductionType]: clientDeductionResolver,
  [typeChangeType]: typeChangeResolver,
  [extraType]: extraResolver,
  [extraAnswerType]: extraAnswerResolver,
  [deviationType]: deviationResolver,
  [deviationAnswerType]: deviationAnswerResolver,
  [requestType]: requestResolver,
  [invoiceType]: invoiceResolver,
  [stageChangeType]: stageChangeResolver,
};
// The papers of Client billing in the approval engine, and the client's papers.
// A decision that a phone kept while it was offline is refused here for all.
export function withBill(deps) {
  const out = {
    ...deps,
    fileResolvers: { ...deps.fileResolvers, ...paperFiles(deps) },
  };
  const papers = Object.entries(resolvers).map(([type, make]) => {
    const paper = make(out);
    return [
      type,
      {
        ...paper,
        beforeAction(actor, x, task, action, body) {
          online(body);
          paper.beforeAction(actor, x, task, action, body);
        },
      },
    ];
  });
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    ...Object.fromEntries(papers),
  };
  return out;
}
export const bill = {
  code: "bill",
  routePrefix: "/bill",
  tables: [
    "options",
    "contract_terms",
    "term_clauses",
    "client_formats",
    "client_instructions",
    "extra_items",
    "bills",
    "client_bill_items",
    "mb_entries",
    "mb_sources",
    "mb_checks",
    "certifications",
    "receipts",
    "receipt_allocations",
    "followups",
    "withheld",
    "client_deductions",
    "deviation_statements",
    "consumption_checks",
    "gate_log",
    "checklist_changes",
    "papers",
    "advance_receipts",
    "type_changes",
    "escalation_statements",
    "qty_forecasts",
    "deviation_alerts",
    "carried_lines",
    "disputes",
    "short_reasons",
    "reminders",
    "security_requests",
    "guarantee_charges",
    "tax_invoices",
    "invoice_counters",
    "stage_changes",
  ].map((t) => "bill_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of billRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        if (path.endsWith("/print")) return answer(deps, req).then((paper) => sendPaper(res, paper));
        // A read saves nothing and needs no key. The preview of a bill is one too.
        if (method === "get" || path.endsWith("/preview")) return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
