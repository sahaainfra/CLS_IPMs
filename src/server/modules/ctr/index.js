import {resolver as materialResolver,materialFiles,submit as submitMaterial} from "./materialRecons.js";
import {noteFiles,noteResolver} from "./debitNotes.js";
import {mountAnswers,sendLetter} from "./balanceLetters.js";
import {sendNote} from "./debitAnswer.js";
import {sourceFiles} from "./debitSources.js";
import {sendShortfall} from "./labour.js";
import {complianceFiles} from "./compliance.js";
import {waiverResolver} from "./payCheck.js";
import {noDuesResolver,submitNoDues} from "./noDues.js";
import {closeOrder,closureResolver} from "./closure.js";
import {certificateResolver,submitCertificate} from "./certificates.js";
import {waiverType} from "../../../shared/labour.js";
import {safetyMakers,safetyRight} from "../hse/observations.js";
import {resolver as resolverOf,sad,rtr,submitPaper} from "./financePapers.js";
import {billResolver,invoiceFiles,submitBill} from "./subBills.js";
import { reviewResolver,notifyReduction } from "./jmsReview.js";
import {measurementFiles} from "./measurements.js";
import {sendCode} from "./jmsSignature.js";
import {changeResolver,owner} from "./amendments.js";
import {changeType} from "./changeLines.js";
import {orderFiles,dispatchOrder} from "./workIssue.js";
import {orderResolver} from "./workApproval.js";
import {workResolver} from "../proc/workComparisons.js";
import { sendPaper } from "../core/documentFormats.js";
import { replay } from "../../platform/http/idempotency.js";
import { fileRule, registrationResolver } from "./registration.js";
import {
  certificateType,
  closeType,
  debitNoteType,
  materialType,
  measurementType,
  noDuesType,
  openingType,
  releaseType,
  subBillType,
  subRegType,
  workComparisonType,
  workOrderType,
} from "../../../shared/subcontracts.js";
import { store } from "../updates/store.js";
import { noteOpened, withHistory } from "./history.js";
import { withProtocol } from "./protocol.js";
import { openingResolver } from "./openingOrders.js";
import { ctrRoutes } from "./routes.js";
import "./close.js";
import "./events.js";
import "./siteLabour.js";
import "./partnerForm.js";
import "./jmsActivity.js";
// How a paper that came back is checked and sent again.
const sends = {
  [subBillType]: submitBill,
  [sad.type]: submitPaper(sad),
  [rtr.type]: submitPaper(rtr),
  [materialType]: submitMaterial,
  [noDuesType]: submitNoDues,
  [certificateType]: submitCertificate,
  [closeType]: (deps, r, key) =>
    closeOrder(
      deps,
      {
        ...r,
        params: {
          id: store(deps, r.actor).find("ctr_closures", r.params.id)
            .work_order_id,
        },
      },
      key,
    ),
};
export function withCtr(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      ctr_debit_notes: noteFiles(deps),
      ctr_compliance: complianceFiles(deps),
      qa_ncrs: sourceFiles(deps, "NCR", "qa.ncr.view", ["SE", "QCE", "QCMGR", "LABTECH"]),
      hse_observations: sourceFiles(deps, "SAFETY", safetyRight, safetyMakers),
      ctr_material_accounts: materialFiles(deps),
      ctr_bills: invoiceFiles(deps),
      ctr_measurements: measurementFiles(deps),
      ctr_work_orders: orderFiles(deps),
      ctr_subcontractors: fileRule(deps, false),
      ctr_private_proof: fileRule(deps, true),
    },
    revisionResolvers: { ...deps.revisionResolvers, [changeType]: owner(deps) },
    workflowResolvers: { ...deps.workflowResolvers },
  };
  for (const [type, resolver] of Object.entries({
    [debitNoteType]: noteResolver(deps),
    [waiverType]: waiverResolver(deps),
    [noDuesType]: noDuesResolver(deps),
    [closeType]: closureResolver(deps),
    [certificateType]: certificateResolver(deps),
    [sad.type]: resolverOf(deps, sad),
    [rtr.type]: resolverOf(deps, rtr),
    [materialType]: materialResolver(deps),
    [subBillType]: billResolver(deps),
    [measurementType]: reviewResolver(deps),
    [changeType]: changeResolver(deps),
    [workOrderType]: orderResolver(deps, workOrderType),
    [releaseType]: orderResolver(deps, releaseType),
    [workComparisonType]: workResolver(deps),
    [subRegType]: registrationResolver(deps),
    [openingType]: openingResolver(deps),
  }))
    out.workflowResolvers[type] = withProtocol(out, type, resolver, sends[type]);
  withHistory(out);
  return out;
}
export const ctr = {
  code: "ctr",
  routePrefix: "/ctr",
  tables: [
    "subcontractors",
    "subcontractor_docs",
    "subcontractor_requests",
    "sub_ratings",
    "rating_inputs",
    "site_records",
    "rating_remarks",
    "work_orders","wo_revisions","pv_indices","pv_periods",
    "work_order_items",
    "wo_free_issue",
    "wo_chargeable",
    "measurements",
    "measurement_books", "jms_daily_links",
    "measurement_lines",
    "bills",
    "bill_lines",
    "bill_adjustments",
    "advances",
    "sub_guarantees","defect_parts",
    "retention_releases",
    "material_accounts",
    "material_account_lines",
    "material_links",
    "material_claims",
    "return_requests",
    "debit_notes","labour_commitments","labour_days","compliance","pay_waivers",
    "closures",
    "options",
    "tax_lines",
    "balance_confirmations",
  ].map((t) => "ctr_" + t),
  mount(api, deps) {
    mountAnswers(api, deps);
    for (const [method, path, , answer, created = 200] of ctrRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        if(path==="/ctr/balance-confirmations/:id/send")return sendLetter(deps,req,res);
        if(path==="/ctr/debit-notes/:id/send")return sendNote(deps,req,res);
        if(path.endsWith("/send-for-signature"))return sendCode(deps,req,res);
        if(path.endsWith("/issue")||path.endsWith("/code")) return dispatchOrder(deps,req,res,path.endsWith("/code"));
        if(path.endsWith("/schedules/:lineId"))return res.attachment("BBS.xlsx").send(answer(deps,req));
        if (path.endsWith("/print"))
          return answer(deps, req).then((paper) => {
            noteOpened(deps, req.actor, path, req.params, paper);
            return sendPaper(res, paper);
          });
        if (
          [
            "/ctr/budget-comparison","/ctr/client-compare","/ctr/measurement-abstract",
            "/ctr/subcontractors/:id/dashboard","/ctr/statements/:kind","/ctr/sub-reports/:key",
          ].includes(path) &&
          req.query.format && req.query.format !== "json"
        )
          return answer(deps, req).then((paper) => sendPaper(res, paper));
        // A read, and the check of a file, save nothing and need no key.
        if (
          method === "get" ||
          path === "/ctr/sub-bills/preview" || path === "/ctr/measurements/preview" ||
          (path === "/ctr/opening-work-orders/import" &&
            req.body?.dryRun === true)
        )
          return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        if(path==="/ctr/measurements/:id/check")return notifyReduction(deps,req,body.data).then(()=>res.status(status).json(body));
        if(method==="post"&&path==="/ctr/sub-labour")return sendShortfall(deps,req,body.data).then(()=>res.status(status).json(body));
        if(body.data?.wrongCode)return res.status(422).json({error:{code:"INVALID_CODE",message:"Check the code"}});
        return res.status(status).json(body);
      });
  },
};
