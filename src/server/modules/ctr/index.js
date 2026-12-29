import {resolver as materialResolver,materialFiles} from "./materialRecons.js";
import {noteFiles,noteResolver} from "./debitNotes.js";
import {sendNote} from "./debitAnswer.js";
import {sourceFiles} from "./debitSources.js";
import {sendShortfall} from "./labour.js";
import {complianceFiles} from "./compliance.js";
import {waiverResolver} from "./payCheck.js";
import {noDuesResolver} from "./noDues.js";
import {closureResolver} from "./closure.js";
import {certificateResolver} from "./certificates.js";
import {noDuesType,closeType,certificateType} from "../../../shared/subcontracts.js";
import {waiverType} from "../../../shared/labour.js";
import {safetyMakers,safetyRight} from "../hse/observations.js";
import {debitNoteType} from "../../../shared/subcontracts.js";
import {resolver,sad,rtr} from "./financePapers.js";
import {billResolver,invoiceFiles} from "./subBills.js";
import { reviewResolver,notifyReduction } from "./jmsReview.js";
import {measurementFiles} from "./measurements.js";
import {sendCode} from "./jmsSignature.js";
import {changeResolver,owner} from "./amendments.js";
import {changeType} from "./changeLines.js";
import {orderFiles,dispatchOrder} from "./workIssue.js";
import {orderResolver} from "./workApproval.js";
import {workOrderType,releaseType} from "../../../shared/subcontracts.js";
import {workResolver} from "../proc/workComparisons.js";
import {workComparisonType} from "../../../shared/subcontracts.js";
import { sendPaper } from "../core/documentFormats.js";
import { replay } from "../../platform/http/idempotency.js";
import { fileRule, registrationResolver } from "./registration.js";
import { openingType, subRegType } from "../../../shared/subcontracts.js";
import { openingResolver } from "./openingOrders.js";
import { ctrRoutes } from "./routes.js";
import "./close.js";
import "./events.js";
import "./jmsActivity.js";
export const withCtr = (deps) => ({
  ...deps,
  fileResolvers: {
    ...deps.fileResolvers,
    ctr_debit_notes:noteFiles(deps),
    ctr_compliance:complianceFiles(deps),
    qa_ncrs:sourceFiles(deps,"NCR","ui.quality.view",["SE","QCE","QCMGR"]),
    hse_observations:sourceFiles(deps,"SAFETY",safetyRight,safetyMakers),
    ctr_material_accounts:materialFiles(deps),
    ctr_bills:invoiceFiles(deps),
    ctr_measurements:measurementFiles(deps),
    ctr_work_orders: orderFiles(deps),
    ctr_subcontractors: fileRule(deps, false),
    ctr_private_proof: fileRule(deps, true),
  },
  revisionResolvers:{...deps.revisionResolvers,[changeType]:owner(deps)},
  workflowResolvers: {
    [debitNoteType]:noteResolver(deps),
    [waiverType]:waiverResolver(deps),
    [noDuesType]:noDuesResolver(deps),
    [closeType]:closureResolver(deps),
    [certificateType]:certificateResolver(deps),
    [sad.type]:resolver(deps,sad),
    [rtr.type]:resolver(deps,rtr),
    CTR_MAT_RECON:materialResolver(deps),
    CTR_SUB_BILL:billResolver(deps),
    CTR_JMS:reviewResolver(deps),
    [changeType]:changeResolver(deps),
    ...deps.workflowResolvers,
    [workOrderType]: orderResolver(deps,workOrderType),
    [releaseType]: orderResolver(deps,releaseType),
    [workComparisonType]: workResolver(deps),
    [subRegType]: registrationResolver(deps),
    [openingType]: openingResolver(deps),
  },
});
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
  ].map((t) => "ctr_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of ctrRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        if(path==="/ctr/debit-notes/:id/send")return sendNote(deps,req,res);
        if(path.endsWith("/send-for-signature"))return sendCode(deps,req,res);
        if(path.endsWith("/issue")||path.endsWith("/code")) return dispatchOrder(deps,req,res,path.endsWith("/code"));
        if(path.endsWith("/schedules/:lineId"))return res.attachment("BBS.xlsx").send(answer(deps,req));
        if(path.endsWith("/print")) return answer(deps,req).then(p=>sendPaper(res,p));
        if (
          [
            "/ctr/budget-comparison","/ctr/client-compare","/ctr/measurement-abstract",
            "/ctr/subcontractors/:id/dashboard",
          ].includes(path) &&
          req.query.format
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
