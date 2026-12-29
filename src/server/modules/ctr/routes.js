import * as smr from "./materialRecons.js";
import {view as matView,make as matMake,materialScope,issueRows,askReturn} from "./materialIssues.js";
import {materialPrint} from "./materialReport.js";
import {createPaper,getPaper,submitPaper,sad,rtr} from "./financePapers.js";
import {register,advance,retention} from "./financeLedger.js";
import {receive,guaranteeAction,recordPart} from "./guarantees.js";
import {evidence as billEvidence} from "./billSources.js";
import {clientFile} from "./dashboardReport.js";
import {billPrint} from "./subBillPrint.js";
import * as bills from "./subBills.js";
import {reviewedSheet,checkSheet,testSheet} from "./jmsReview.js";
import {pool,exportAbstract} from "./jmsPool.js";
import {listNcrs,writeNcr,listBackcharges} from "../qa/ncrs.js";
import {listObservations,raiseObservation,safetyRight} from "../hse/observations.js";
import {debitView,debitMake} from "../../../shared/debitNotes.js";
import * as sdn from "./debitNotes.js";
import * as lab from "./labour.js";
import * as pc from "./payCheck.js";
import {saveMonth,verifyMonth} from "./compliance.js";
import {labourView} from "../../../shared/labour.js";
import {closureMake,closureView} from "../../../shared/closure.js";
import {closeOrder,getClosure,listClosures,startClosure} from "./closure.js";
import {createNoDues,getNoDues,listNoDues,submitNoDues} from "./noDues.js";
import {printNoDues} from "./noDuesPrint.js";
import {createCertificate,getCertificate,listCertificates,printCertificate,submitCertificate} from "./certificates.js";
import {sendNote,acknowledge,dispute} from "./debitAnswer.js";
import {notePrint} from "./debitPrint.js";
import {measurementSheet,barSchedule} from "./jmsPrint.js";
import * as jms from "./measurements.js";
import {sendCode,sign} from "./jmsSignature.js";
import {variation,saveIndex} from "./variation.js";
import {acceptOrder,orderPaper} from "./workIssue.js";
import {startRevision} from "./workRevision.js";
import { dashboardFile } from "./dashboardReport.js";
import { remark, remarkRight } from "./ratings.js";
import { ratings, runRatings, runRight, saveAssessment } from "./ratings.js";
import { dashboard, compare } from "./dashboard.js";
import { check } from "../eng/validators.js";
import { reportPaper } from "../core/reportPaper.js";
import {
  openingRight,
  optionsManage,
  subHomeView,
  subcontractorView,
  taxManage,
  workOrderView,
} from "../../../shared/subcontracts.js";
import { budgetComparison, comparisonReport } from "./budgetComparison.js";
import { subHome } from "./home.js";
import { importOpening, listOpening } from "./openingOrders.js";
import { changeOption, listOptions } from "./options.js";
import { listPostings } from "./postingQueue.js";
import { listSubcontractors } from "./subcontractors.js";
import { addTaxLine, changeTaxLine, listTaxLines } from "./taxLines.js";
// Method, path, right, answer and the status of a new record.
import { registerRight } from "../../../shared/registration.js";
import { start, edit, submit, detail, checkDuplicate } from "./registration.js";
import { selection } from "./registrationLife.js";
import {createOrderRight} from "../../../shared/workOrders.js";
import {choices,readOrder,listOrders,saveOrder,copyOrder} from "./workOrders.js";
import {submitChange,amend,revisionList,compareChange,changeBudget,measureCheck} from "./amendments.js";
import {amendRight,closeRight} from "./changeLines.js";
import { listSubApprovals, subApprovalRules } from "./approvals.js";
import { subMyDay } from "./myDay.js";
import { confirmSend, statementView } from "../../../shared/subStatements.js";
import { statement, statementFile } from "./statements.js";
import { closeNote, getLetter, listLetters, makeLetter, printLetter, sendLetter } from "./balanceLetters.js";
import { printAdvance, printRelease } from "./financePrint.js";
import { subApprovalView } from "../../../shared/subApprovals.js";
import { subReport } from "../../../shared/subReports.js";
import { listSubReports, subReportData } from "./subReports.js";
import { subReportFile } from "./subReportFiles.js";
export const ctrRoutes = [
  ["get", "/ctr/sub-reports", subReport, (d, r) => listSubReports(d, r.actor)],
  [
    "get",
    "/ctr/sub-reports/:key",
    subReport,
    (d, r) =>
      r.query.format
        ? subReportFile(d, r.actor, r.params.key, r.query)
        : subReportData(d, r.actor, r.params.key, r.query),
  ],
  ["get", "/ctr/sub-approvals", subApprovalView, listSubApprovals],
  ["get", "/ctr/approval-rules", subApprovalView, subApprovalRules],
  ["get", "/ctr/my-day", subHomeView, subMyDay],
  [
    "get",
    "/ctr/statements/:kind",
    statementView,
    (d, r) => (r.query.format && r.query.format !== "json" ? statementFile(d, r) : statement(d, r)),
  ],
  ["get", "/ctr/balance-confirmations", statementView, listLetters],
  ["post", "/ctr/balance-confirmations", confirmSend, makeLetter, 201],
  ["get", "/ctr/balance-confirmations/:id", statementView, getLetter],
  ["get", "/ctr/balance-confirmations/:id/print", statementView, printLetter],
  ["post", "/ctr/balance-confirmations/:id/send", confirmSend, sendLetter],
  ["post", "/ctr/balance-confirmations/:id/close", statementView, closeNote],
 ["get","/ctr/closures",closureView,listClosures],
 ["get","/ctr/work-orders/:id/closure",closureView,getClosure],
 ["post","/ctr/work-orders/:id/closure",closureMake,startClosure],
 ["post","/ctr/work-orders/:id/close",closureMake,closeOrder],
 ["get","/ctr/no-dues",closureView,listNoDues],
 ["post","/ctr/no-dues",closureMake,createNoDues,201],
 ["get","/ctr/no-dues/:id",closureView,getNoDues],
 ["post","/ctr/no-dues/:id/submit",closureMake,submitNoDues],
 ["get","/ctr/no-dues/:id/print",closureView,printNoDues],
 ["get","/ctr/completion-certificates",closureView,listCertificates],
 ["post","/ctr/completion-certificates",closureMake,createCertificate,201],
 ["get","/ctr/completion-certificates/:id",closureView,getCertificate],
 ["post","/ctr/completion-certificates/:id/submit",closureMake,submitCertificate],
 ["get","/ctr/completion-certificates/:id/print",closureView,printCertificate],
 ["get","/ctr/sub-labour",labourView,lab.subLabour],
 ["post","/ctr/sub-labour",labourView,lab.recordDay,201],
 ["get","/ctr/sub-manpower",labourView,lab.subManpower],
 ["post","/ctr/sub-manpower",labourView,lab.addManpower,201],
 ["patch","/ctr/sub-manpower/:id",labourView,lab.changeManpower],
 ["get","/ctr/sub-compliance",labourView,pc.subCompliance],
 ["post","/ctr/sub-compliance",labourView,saveMonth,201],
 ["post","/ctr/sub-compliance/:id/verify",labourView,verifyMonth],
 ["get","/ctr/payment-check",labourView,pc.paymentCheckOf],
 ["post","/ctr/sub-waivers",labourView,pc.askWaiver,201],
 ["patch","/ctr/sub-waivers/:id",labourView,pc.changeWaiver],
 ["get","/ctr/debit-notes",debitView,sdn.listNotes],
 ["post","/ctr/debit-notes",debitMake,sdn.create,201],
 ["get","/ctr/debit-notes/choices",debitMake,sdn.choices],
 ["get","/ctr/debit-notes/machine-log",debitMake,sdn.machineLog],
 ["get","/ctr/debit-notes/:id",debitView,sdn.get],
 ["patch","/ctr/debit-notes/:id",debitMake,sdn.update],
 ["post","/ctr/debit-notes/:id/send",debitMake,sendNote],
 ["post","/ctr/debit-notes/:id/acknowledge",debitMake,acknowledge],
 ["post","/ctr/debit-notes/:id/dispute",debitMake,dispute],
 ["post","/ctr/debit-notes/:id/submit",debitMake,sdn.submit],
 ["get","/ctr/debit-notes/:id/print",debitView,notePrint],
 ["get","/qa/ncrs/backcharges","ui.quality.view",listBackcharges],
 ["get","/hse/observations",safetyRight,listObservations],
 ["post","/hse/observations",safetyRight,raiseObservation,201],
 ["get","/ctr/work-orders/:id/material-account",matView,smr.live],
 ["get","/ctr/work-orders/:id/material-issues",matView,(d,r)=>({rows:issueRows(materialScope(d,r.actor,r.params.id),r.query)})],
 ["post","/ctr/work-orders/:id/ask-return",matView,askReturn],
 ["get","/ctr/material-recons",matView,smr.register],
 ["post","/ctr/material-recons",matMake,smr.create,201],
 ["get","/ctr/material-recons/:id",matView,smr.get],
 ["get","/ctr/material-recons/:id/print",matView,materialPrint],
 ["patch","/ctr/material-recons/:id",matView,smr.update],
 ["post","/ctr/material-recons/:id/refresh",matMake,(d,r,key)=>smr.update(d,r,key,true)],
 ["post","/ctr/material-recons/:id/submit",matMake,smr.submit],
 ["get","/ctr/advances",advance,(d,r)=>register(d,r,"advances")],
 ["post","/ctr/advances",sad.make,createPaper(sad),201],
 ["get","/ctr/advances/:id",advance,getPaper(sad)],
 ["get","/ctr/advances/:id/print",advance,printAdvance],
 ["post","/ctr/advances/:id/submit",sad.make,submitPaper(sad)],
 ["get","/ctr/retention",retention,(d,r)=>register(d,r,"retention")],
 ["post","/ctr/retention-releases",rtr.make,createPaper(rtr),201],
 ["get","/ctr/retention-releases/:id",retention,getPaper(rtr)],
 ["get","/ctr/retention-releases/:id/print",retention,printRelease],
 ["post","/ctr/retention-releases/:id/submit",rtr.make,submitPaper(rtr)],
 ["get","/ctr/sub-guarantees",advance,(d,r)=>register(d,r,"sub-guarantees")],
 ["post","/ctr/sub-guarantees",advance,receive,201],
 ["post","/ctr/sub-guarantees/:id/actions",advance,guaranteeAction],
 ["get","/ctr/defect-liability",retention,(d,r)=>register(d,r,"defect-liability")],
 ["post","/ctr/defect-liability",retention,recordPart],

 ["get","/ctr/sub-bills","ctr.subbill.view",bills.listBills],
 ["get","/ctr/client-compare","ctr.subbill.view",clientFile],
 ["post","/ctr/sub-bills/preview","ctr.subbill.create",(d,r)=>bills.entry(d,r,null,true)],
 ["post","/ctr/sub-bills","ctr.subbill.create",bills.entry,201],
 ["get","/ctr/sub-bills/:id","ctr.subbill.view",(d,r)=>bills.detail(bills.scope(d,r.actor,r.params.id))],
 ["patch","/ctr/sub-bills/:id","ctr.subbill.create",bills.entry],
 ["post","/ctr/sub-bills/:id/submit","ctr.subbill.create",bills.submitBill],
 ["get","/ctr/sub-bills/:id/sources/:source","ctr.subbill.view",billEvidence],
 ["get","/ctr/sub-bills/:id/print","ctr.subbill.view",billPrint],
 ["get","/ctr/sub-bills/:id/payment-check","ctr.subbill.view",(d,r)=>bills.paymentCheck(bills.scope(d,r.actor,r.params.id))],
 ["get","/qa/ncrs","ui.quality.view",listNcrs],
 ["post","/qa/ncrs","ui.quality.view",writeNcr,201],
 ["post","/qa/ncrs/:id","ui.quality.view",writeNcr],
 ["post","/ctr/measurements/:id/check","ctr.jms.check",checkSheet],
 ["post","/ctr/measurements/:id/test-check","ctr.jms.view",testSheet],
 ["get","/ctr/measurement-abstract","ctr.jms.view",exportAbstract],
 ["get","/ctr/ready-to-bill","ctr.jms.view",(d,r)=>pool(d,r.actor,r.query)],
 ["get","/ctr/ncr-holds","ctr.jms.view",(d,r)=>pool(d,r.actor,r.query,true)],
 ["post","/ctr/measurements/preview","ctr.jms.create",(d,r)=>jms.preview(d,r.actor,r.body)],
 ["get","/ctr/measurements/:id/schedules/:lineId","ctr.jms.view",barSchedule],
 ["get","/ctr/measurements/:id/print","ctr.jms.view",measurementSheet],
 ["get","/ctr/measurement-books","ctr.jms.view",(d,r)=>jms.register(d,r.actor,r.query,true)],
 ["get","/ctr/measurements","ctr.jms.view",(d,r)=>jms.register(d,r.actor,r.query)],
 ["post","/ctr/measurements","ctr.jms.create",(d,r,k)=>jms.saveMeasurement(d,r.actor,r.body,k),201],
 ["get","/ctr/measurements/:id","ctr.jms.view",(d,r)=>reviewedSheet(d,r.actor,r.params.id)],
 ["patch","/ctr/measurements/:id","ctr.jms.create",(d,r,k)=>jms.saveMeasurement(d,r.actor,r.body,k,r.params.id)],
 ["get","/ctr/measurements/:id/daily-match","ctr.jms.view",(d,r)=>reviewedSheet(d,r.actor,r.params.id).lines.map(l=>({id:l.id,...l.daily}))],
 ["post","/ctr/measurements/:id/fill-from-daily","ctr.jms.create",(d,r,k)=>jms.fillDaily(jms.context(d,r.actor,r.params.id,jms.create),k)],
 ["post","/ctr/measurements/:id/send-for-signature","ctr.jms.create",sendCode],
 ["post","/ctr/measurements/:id/sign","ctr.jms.create",(d,r,k)=>sign(jms.context(d,r.actor,r.params.id,jms.create),r.body,k)],
 ["get","/ctr/work-orders/:id/revisions/:rev/print",workOrderView,(d,r)=>orderPaper(d,r.actor,r.params.id,r.query,compareChange(d,r.actor,r.params.id,r.params.rev))],
 ["get","/ctr/price-variation/back-to-back","ctr.subbill.view",(d,r)=>variation(d,r.actor,r.query)],
 ["post","/ctr/work-orders/:id/price-variation","ctr.subbill.create",(d,r)=>variation(d,r.actor,{...r.body,workOrderId:r.params.id},true)],
 ["post","/ctr/work-orders/:id/indices","ctr.subbill.create",(d,r)=>saveIndex(d,r.actor,r.params.id,{...r.body,indexId:null})],
 ["post","/ctr/work-orders/:id/indices/:indexId/check","ctr.subsettings.edit",(d,r)=>saveIndex(d,r.actor,r.params.id,{indexId:r.params.indexId})],
 ["post","/ctr/work-orders/:id/amend",amendRight,(d,r,k)=>amend(d,r.actor,r.params.id,r.body,k),201],
 ["patch","/ctr/work-orders/:id/revisions/:rev",amendRight,(d,r,k)=>amend(d,r.actor,r.params.id,r.body,k,"AMEND",r.params.rev)],
 ["get","/ctr/work-orders/:id/revisions",workOrderView,(d,r)=>revisionList(d,r.actor,r.params.id)],
 ["get","/ctr/work-orders/:id/revisions/:rev/compare",workOrderView,(d,r)=>compareChange(d,r.actor,r.params.id,r.params.rev)],
 ["post","/ctr/work-orders/:id/revisions/:rev/budget","bud.budget.amend",(d,r)=>changeBudget(d,r.actor,r.params.id,r.params.rev,r.body),201],
 ["post","/ctr/work-orders/:id/short-close",closeRight,(d,r,k)=>amend(d,r.actor,r.params.id,r.body,k,"SHORT_CLOSE"),201],
 ["post","/ctr/work-orders/:id/cancel",closeRight,(d,r,k)=>amend(d,r.actor,r.params.id,r.body,k,"CANCEL"),201],
 ["post","/ctr/work-orders/:id/measurement-check","ctr.jms.view",(d,r)=>measureCheck(d,r.actor,r.params.id,r.body)],
 ["post","/ctr/work-orders/:id/copy",createOrderRight,(d,r,k)=>copyOrder(d,r.actor,r.params.id,k),201],
 ["get","/ctr/work-orders/:id/print",workOrderView,(d,r)=>orderPaper(d,r.actor,r.params.id,r.query)],
 ["post","/ctr/work-orders/:id/issue",createOrderRight],
 ["post","/ctr/work-orders/:id/code",createOrderRight],
 ["post","/ctr/work-orders/:id/accept",createOrderRight,(d,r,k)=>acceptOrder(d,r.actor,r.params.id,r.body,k)],
 ["post","/ctr/work-orders/:id/revision","bud.budget.amend",(d,r)=>startRevision(d,r.actor,r.params.id,r.body),201],
 ["get","/ctr/work-orders",workOrderView,(d,r)=>listOrders(d,r.actor,r.query)],
 ["get","/ctr/work-orders/new",createOrderRight,(d,r)=>choices(d,r.actor,r.query.projectId)],
 ["post","/ctr/work-orders",createOrderRight,(d,r,k)=>saveOrder(d,r.actor,r.body,k),201],
 ["post","/ctr/work-orders/from-comparison/:csId",createOrderRight,(d,r,k)=>saveOrder(d,r.actor,r.body,k,r.params.csId),201],
 ["get","/ctr/work-orders/:id",workOrderView,(d,r)=>readOrder(d,r.actor,r.params.id)],
 ["get","/ctr/work-orders/:id/gate",workOrderView,(d,r)=>readOrder(d,r.actor,r.params.id).items.map(l=>({id:l.id,description:l.description,...l.gate}))],
 ["get","/ctr/work-orders/:id/mapping",workOrderView,(d,r)=>readOrder(d,r.actor,r.params.id).items],
 ["patch","/ctr/work-orders/:id",createOrderRight,(d,r,k)=>saveOrder(d,r.actor,r.body,k,null,r.params.id)],
 ["post","/ctr/work-orders/:id/submit",createOrderRight,(d,r,k)=>submitChange(d,r.actor,r.params.id,k)],
  [
    "post",
    "/ctr/sub-ratings/assessments",
    runRight,
    (d, r) => saveAssessment(d, r.actor, r.body),
  ],
  [
    "post",
    "/ctr/sub-ratings/:id/remarks",
    remarkRight,
    (d, r) => remark(d, r.actor, r.params.id, r.body),
    201,
  ],
  [
    "get",
    "/ctr/sub-ratings",
    subcontractorView,
    (d, r) => ratings(d, r.actor, r.query),
  ],
  [
    "post",
    "/ctr/sub-ratings/run",
    runRight,
    (d, r) => runRatings(d, r.actor, r.body),
    201,
  ],
  [
    "get",
    "/ctr/subcontractors/compare",
    subcontractorView,
    (d, r) => compare(d, r.actor, r.query),
  ],
  [
    "get",
    "/ctr/subcontractors/:id/dashboard",
    subcontractorView,
    (d, r) =>
      r.query.format
        ? dashboardFile(d, r.actor, r.params.id, r.query)
        : dashboard(d, r.actor, r.params.id, r.query),
  ],
  [
    "post",
    "/ctr/subcontractors",
    registerRight,
    (d, r, k) => start(d, r.actor, r.body, k),
    201,
  ],
  [
    "post",
    "/ctr/subcontractors/check",
    registerRight,
    (d, r) => checkDuplicate(d, r.actor, r.body),
  ],
  [
    "get",
    "/ctr/subcontractors/:id",
    subcontractorView,
    (d, r) => detail(d, r.actor, r.params.id, r.query.projectId),
  ],
  [
    "get",
    "/ctr/subcontractors/:id/eligibility",
    subcontractorView,
    (d, r) => selection(d, r.actor, r.params.id, r.query),
  ],
  [
    "patch",
    "/ctr/subcontractors/:id",
    registerRight,
    (d, r) => edit(d, r.actor, r.params.id, r.body),
  ],
  [
    "post",
    "/ctr/subcontractors/:id/changes",
    registerRight,
    (d, r) => edit(d, r.actor, r.params.id, r.body, true),
    201,
  ],
  [
    "post",
    "/ctr/subcontractors/:id/submit",
    registerRight,
    (d, r, k) => submit(d, r.actor, r.params.id, k),
  ],
  [
    "get",
    "/ctr/sub/home",
    subHomeView,
    (d, r) => subHome(d, r.actor, r.query.projectId),
  ],
  [
    "get",
    "/ctr/budget-comparison",
    subHomeView,
    (d, r) =>
      r.query.format
        ? comparisonFile(d, r.actor, r.query)
        : budgetComparison(d, r.actor, r.query),
  ],
  [
    "get",
    "/ctr/subcontractors",
    subcontractorView,
    (d, r) => listSubcontractors(d, r.actor, r.query),
  ],
  [
    "get",
    "/ctr/opening-work-orders",
    workOrderView,
    (d, r) => listOpening(d, r.actor, r.query.projectId),
  ],
  [
    "post",
    "/ctr/opening-work-orders/import",
    openingRight,
    (d, r, key) => importOpening(d, r.actor, r.body, key),
    201,
  ],
  [
    "get",
    "/ctr/options",
    subHomeView,
    (d, r) => listOptions(d, r.actor, r.query.projectId),
  ],
  // A switch needs this right, a setting the one of Finance.
  [
    "patch",
    "/ctr/options",
    optionsManage,
    (d, r) => changeOption(d, r.actor, r.body),
  ],
  [
    "get",
    "/ctr/tax-lines",
    subHomeView,
    (d, r) => listTaxLines(d, r.actor, r.query),
  ],
  [
    "post",
    "/ctr/tax-lines",
    taxManage,
    (d, r) => addTaxLine(d, r.actor, r.body),
    201,
  ],
  [
    "patch",
    "/ctr/tax-lines/:id",
    taxManage,
    (d, r) => changeTaxLine(d, r.actor, r.params.id, r.body),
  ],
  [
    "get",
    "/ctr/posting-queue",
    taxManage,
    (d, r) => listPostings(d, r.actor, r.query),
  ],
];
// The comparison as an Excel file or a paper with its sign-off.
async function comparisonFile(deps, actor, q) {
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, actor, comparisonReport(deps, actor, q), q);
}
