import {assign} from "../ctr/materialIssues.js";
import { approvalRules, listApprovals } from "./approvals.js";
import {
  changeReconciliation,
  createReconciliation,
  listReconciliations,
  oneReconciliation,
  refreshReconciliation,
  submitReconciliation,
} from "./reconciliations.js";
import { printReconciliation } from "./reconPrint.js";
import { storesReportFile } from "./reportFiles.js";
import { listStoresReports, storesReportData } from "./reports.js";
import { printAdjustment } from "./adjustPrint.js";
import { myStoresDay } from "./myDay.js";
import {
  grnCreate,
  grnLink,
  grnView,
  holdEdit,
  issueCreate,
  ledgerView,
  openingRight,
  reqAllocate,
  reqCreate,
  returnCreate,
  storesHome,
  gatepassCreate,
  transferCreate,
  reorderEdit,
  countCreate,
  ageingView,
  reconCreate,
  reconView,
  storesReport,
  storeEdit,
  testEdit,
} from "../../../shared/stores.js";
import { ageingRules, listAgeing, seeAgeing } from "./ageing.js";
import { listReductions, oneReduction, reviseReduction } from "./reductions.js";
import { oneAdjustment, writeOffStock } from "./adjustments.js";
import {
  changeCount,
  countLine,
  createCount,
  listCounts,
  oneCount,
  submitCount,
} from "./counts.js";
import { listScraps, recordScrap, seeScrap } from "./scraps.js";
import { itemCard, itemCardFile } from "./itemCard.js";
import { printLabels } from "./labels.js";
import {
  dismissReorder,
  listReorder,
  proposeLevel,
  suggestReorder,
} from "./reorder.js";
import { listStock } from "./stock.js";
import {
  createGatePass,
  listGatePasses,
  onePass,
  passStart,
  returnGatePass,
} from "./gatePasses.js";
import { findStock, stockBySite } from "./stockBySite.js";
import { transferCheck, transferStart } from "./transferForm.js";
import { settleTransfer } from "./transferLoss.js";
import { printChallan, printPass } from "./transferPrint.js";
import { listTransfers, oneTransfer } from "./transferRead.js";
import {
  addTransferCosts,
  checkTransfer,
  createTransfer,
  dispatchTransfer,
  receiveTransfer,
} from "./transfers.js";
import { importStock, listOpening } from "./openingStock.js";
import { acknowledgeIssue, createIssue, handOver, newCode } from "./issues.js";
import { issueCheck, issueStart, issueWorks } from "./issueForm.js";
import { printIssue, printReturn } from "./issuePrint.js";
import {
  issueDocuments,
  listReturns,
  oneIssue,
  oneReturn,
  returnDocuments,
} from "./issueRead.js";
import { acknowledgeReturn, createReturn, newReturnCode } from "./returns.js";
import { invHome } from "./home.js";
import {
  changeBin,
  changeStore,
  createBin,
  createStore,
  listStores,
} from "./stores.js";
import {
  acceptVendor,
  addPhoto,
  askForOrder,
  changeGrn,
  checkGrn,
  createGrn,
  expected,
  listGrns,
  noOrderStart,
  oneGrn,
  postGrn,
} from "./grns.js";
import { changeHold, listHolds, releaseLine } from "./holds.js";
import { changeNeedsTest } from "./needsTest.js";
import {
  billState,
  candidates,
  closeGrn,
  giveFacts,
  missingFacts,
  linkOrder,
  listNoPo,
  returnGrn,
  reverseLink,
  stopUse,
  useAgain,
} from "./noPo.js";
import { printGrn } from "./grnPrint.js";
import { vendorRecord } from "./vendorRecord.js";
import {
  allocate,
  askProcurement,
  cancelRequisition,
  createRequisition,
  listRequisitions,
  oneRequisition,
  releaseReserved,
  requisitionStock,
  searchRequisition,
} from "./requisitions.js";
export const invRoutes = [
  ["post","/inv/issues/:id/assign-subcontractor",storesHome,assign],
  [
    "get",
    "/inv/home",
    storesHome,
    (deps, req) => invHome(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/stores",
    storesHome,
    (deps, req) => listStores(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/stores",
    storeEdit,
    (deps, req) => createStore(deps, req.actor, req.body),
    201,
  ],
  [
    "patch",
    "/inv/stores/:id",
    storeEdit,
    (deps, req) => changeStore(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/stores/:id/bins",
    storeEdit,
    (deps, req) => createBin(deps, req.actor, req.params.id, req.body),
    201,
  ],
  [
    "patch",
    "/inv/bins/:id",
    storeEdit,
    (deps, req) => changeBin(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/inv/opening-stock",
    ledgerView,
    (deps, req) => listOpening(deps, req.actor, req.query.projectId),
  ],
  [
    "post",
    "/inv/opening-stock/import",
    openingRight,
    (deps, req, key) => importStock(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/grn/expected",
    grnView,
    (deps, req) => expected(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/grn/start",
    grnCreate,
    (deps, req) => noOrderStart(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/grns",
    grnView,
    (deps, req) => listGrns(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/grns",
    grnCreate,
    (deps, req, key) => createGrn(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/grns/:id",
    grnView,
    (deps, req) => oneGrn(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/inv/grns/:id",
    grnCreate,
    (deps, req) => changeGrn(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/grns/:id/files",
    grnCreate,
    (deps, req, key) => addPhoto(deps, req.actor, req.params.id, req.body, key),
    201,
  ],
  [
    "post",
    "/inv/grns/:id/post",
    grnCreate,
    (deps, req, key) => postGrn(deps, req.actor, req.params.id, key),
  ],
  [
    "post",
    "/inv/grns/:id/check",
    grnView,
    (deps, req, key) => checkGrn(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/grns/:id/needs-po",
    grnView,
    (deps, req, key) =>
      askForOrder(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/grns/:id/vendor-ok",
    grnView,
    (deps, req) => acceptVendor(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/grns/:id/lines/:lineId/release",
    grnView,
    (deps, req) =>
      releaseLine(deps, req.actor, req.params.id, req.params.lineId, req.body),
  ],
  [
    "get",
    "/inv/grns/:id/print",
    grnView,
    (deps, req) => printGrn(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/vendor-record",
    grnView,
    (deps, req) => vendorRecord(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/no-po",
    grnView,
    (deps, req) => listNoPo(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/grns/:id/missing",
    grnView,
    (deps, req) => missingFacts(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/inv/grns/:id/no-po",
    grnView,
    (deps, req) => giveFacts(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/grns/:id/no-po/stop-use",
    grnView,
    (deps, req) => stopUse(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/grns/:id/no-po/use-again",
    grnView,
    (deps, req) => useAgain(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/grns/:id/no-po/close",
    grnLink,
    (deps, req, key) => closeGrn(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/grns/:id/return",
    "inv.gatepass.create",
    (deps, req, key) =>
      returnGrn(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "get",
    "/inv/grns/:id/order-candidates",
    grnView,
    (deps, req) => candidates(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/grns/:id/link-order",
    grnLink,
    (deps, req) => linkOrder(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/grn-links/:id/reverse",
    grnLink,
    (deps, req) => reverseLink(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/inv/grns/:id/bill-state",
    grnView,
    (deps, req) => billState(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/quality-hold",
    grnView,
    (deps, req) =>
      listHolds(deps, req.actor, req.query.projectId, req.query.item),
  ],
  [
    "put",
    "/inv/needs-test",
    testEdit,
    (deps, req) => changeNeedsTest(deps, req.actor, req.body),
  ],
  [
    "put",
    "/inv/quality-hold",
    holdEdit,
    (deps, req) => changeHold(deps, req.actor, req.body),
  ],
  [
    "get",
    "/inv/requisitions",
    storesHome,
    (deps, req) => listRequisitions(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/requisitions",
    reqCreate,
    (deps, req, key) => createRequisition(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/requisitions/search",
    reqCreate,
    (deps, req) => searchRequisition(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/requisitions/stock",
    reqCreate,
    (deps, req) => requisitionStock(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/requisitions/:id",
    storesHome,
    (deps, req) => oneRequisition(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/requisitions/:id/allocate",
    reqAllocate,
    (deps, req) => allocate(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/requisitions/:id/cancel",
    storesHome,
    (deps, req, key) => cancelRequisition(deps, req.actor, req.params.id, key),
  ],
  [
    "post",
    "/inv/requisitions/:id/lines/:lineId/release",
    reqAllocate,
    (deps, req) =>
      releaseReserved(deps, req.actor, req.params.id, req.params.lineId),
  ],
  [
    "post",
    "/inv/requisitions/:id/lines/:lineId/ask-procurement",
    storesHome,
    (deps, req, key) =>
      askProcurement(deps, req.actor, req.params.id, req.params.lineId, key),
    201,
  ],
  [
    "get",
    "/inv/issues/start",
    issueCreate,
    (deps, req) => issueStart(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/issues/works",
    issueCreate,
    (deps, req) => issueWorks(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/issues/check",
    issueCreate,
    (deps, req) => issueCheck(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/issues",
    issueCreate,
    (deps, req, key) => createIssue(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/issues/:id",
    storesHome,
    (deps, req) => oneIssue(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/issues/:id/hand-over",
    issueCreate,
    (deps, req, key) => handOver(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/issues/:id/acknowledge",
    storesHome,
    (deps, req, key) =>
      acknowledgeIssue(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/issues/:id/code",
    issueCreate,
    (deps, req) => newCode(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/inv/issues/:id/documents",
    storesHome,
    (deps, req) => issueDocuments(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/issues/:id/print",
    storesHome,
    (deps, req) => printIssue(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/returns",
    storesHome,
    (deps, req) => listReturns(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/returns",
    returnCreate,
    (deps, req, key) => createReturn(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/returns/:id",
    storesHome,
    (deps, req) => oneReturn(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/returns/:id/acknowledge",
    storesHome,
    (deps, req, key) =>
      acknowledgeReturn(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/returns/:id/code",
    issueCreate,
    (deps, req) => newReturnCode(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/inv/returns/:id/documents",
    storesHome,
    (deps, req) => returnDocuments(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/returns/:id/print",
    storesHome,
    (deps, req) => printReturn(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/transfers",
    storesHome,
    (deps, req) => listTransfers(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/transfers/start",
    transferCreate,
    (deps, req) => transferStart(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/transfers/check",
    transferCreate,
    (deps, req) => transferCheck(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/transfers",
    transferCreate,
    (deps, req, key) => createTransfer(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/transfers/:id",
    storesHome,
    (deps, req) => oneTransfer(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/transfers/:id/dispatch",
    transferCreate,
    (deps, req, key) =>
      dispatchTransfer(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/transfers/:id/receive",
    transferCreate,
    (deps, req, key) =>
      receiveTransfer(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/transfers/:id/check",
    storesHome,
    (deps, req) => checkTransfer(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/transfers/:id/costs",
    transferCreate,
    (deps, req) => addTransferCosts(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/inv/transfers/:id/settle",
    storesHome,
    (deps, req, key) =>
      settleTransfer(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "get",
    "/inv/transfers/:id/challan",
    storesHome,
    (deps, req) => printChallan(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/stock/by-site",
    storesHome,
    (deps, req) => stockBySite(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/stock/find",
    storesHome,
    (deps, req) => findStock(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/gate-passes",
    storesHome,
    (deps, req) => listGatePasses(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/gate-passes/start",
    gatepassCreate,
    (deps, req) => passStart(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/gate-passes",
    gatepassCreate,
    (deps, req, key) => createGatePass(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/gate-passes/:id",
    storesHome,
    (deps, req) => onePass(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/gate-passes/:id/return",
    gatepassCreate,
    (deps, req) => returnGatePass(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/inv/gate-passes/:id/print",
    storesHome,
    (deps, req) => printPass(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/stock",
    ledgerView,
    (deps, req) => listStock(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/ledger",
    ledgerView,
    (deps, req) =>
      (req.query.format ? itemCardFile : itemCard)(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/reorder",
    ledgerView,
    (deps, req) => listReorder(deps, req.actor, req.query),
  ],
  [
    "put",
    "/inv/reorder-levels/:storeId/:itemId",
    reorderEdit,
    (deps, { actor, params, body }, key) =>
      proposeLevel(deps, actor, params.storeId, params.itemId, body, key),
  ],
  [
    "post",
    "/inv/reorder/:storeId/:itemId/suggest",
    reorderEdit,
    (deps, { actor, params }, key) =>
      suggestReorder(deps, actor, params.storeId, params.itemId, key),
  ],
  [
    "post",
    "/inv/reorder/:storeId/:itemId/dismiss",
    ledgerView,
    (deps, { actor, params }) =>
      dismissReorder(deps, actor, params.storeId, params.itemId),
  ],
  [
    "get",
    "/inv/labels",
    ledgerView,
    (deps, req) => printLabels(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/counts",
    storesHome,
    (deps, req) => listCounts(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/counts",
    countCreate,
    (deps, req, key) => createCount(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/counts/:id",
    storesHome,
    (deps, req) => oneCount(deps, req.actor, req.params.id),
  ],
  [
    "put",
    "/inv/counts/:id",
    storesHome,
    (deps, req) => changeCount(deps, req.actor, req.params.id, req.body),
  ],
  [
    "put",
    "/inv/counts/:id/lines/:lineId",
    countCreate,
    (deps, { actor, params, body }, key) =>
      countLine(deps, actor, params.id, params.lineId, body, key),
  ],
  [
    "post",
    "/inv/counts/:id/submit",
    countCreate,
    (deps, req, key) =>
      submitCount(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/adjustments",
    countCreate,
    (deps, req, key) => writeOffStock(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/adjustments/:id",
    storesHome,
    (deps, req) => oneAdjustment(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/scrap",
    storesHome,
    (deps, req) => listScraps(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/scrap",
    countCreate,
    (deps, req, key) => recordScrap(deps, req.actor, req.body, key),
    201,
  ],
  [
    "post",
    "/inv/scrap/:id/seen",
    storesHome,
    (deps, req) => seeScrap(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/ageing",
    ageingView,
    (deps, req) => listAgeing(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/ageing/settings",
    ageingView,
    (deps, req) => ageingRules(deps, req.actor),
  ],
  [
    "post",
    "/inv/ageing/notes/:id/seen",
    ageingView,
    (deps, req) => seeAgeing(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/inv/value-reductions",
    ageingView,
    (deps, req) => listReductions(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/value-reductions/:id",
    ageingView,
    (deps, req) => oneReduction(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/value-reductions/:id/again",
    ageingView,
    (deps, req, key) => reviseReduction(deps, req.actor, req.params.id, key),
  ],
  [
    "get",
    "/inv/approvals",
    storesHome,
    (deps, req) => listApprovals(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/approval-rules",
    storesHome,
    (deps, req) => approvalRules(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/my-day",
    storesHome,
    (deps, req) => myStoresDay(deps, req.actor, req.query),
  ],
  [
    "get",
    "/inv/adjustments/:id/print",
    storesHome,
    (deps, req) => printAdjustment(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/inv/reports",
    storesReport,
    (deps, req) => listStoresReports(deps, req.actor),
  ],
  [
    "get",
    "/inv/reports/:key",
    storesReport,
    (deps, { actor, params, query }) =>
      (query.format ? storesReportFile : storesReportData)(
        deps,
        actor,
        params.key,
        query,
      ),
  ],
  [
    "get",
    "/inv/reconciliations",
    reconView,
    (deps, req) => listReconciliations(deps, req.actor, req.query),
  ],
  [
    "post",
    "/inv/reconciliations",
    reconCreate,
    (deps, req, key) => createReconciliation(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/inv/reconciliations/:id",
    reconView,
    (deps, req) => oneReconciliation(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/inv/reconciliations/:id",
    reconCreate,
    (deps, req, key) =>
      changeReconciliation(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/inv/reconciliations/:id/refresh",
    reconCreate,
    (deps, req) => refreshReconciliation(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/inv/reconciliations/:id/submit",
    reconCreate,
    (deps, req, key) =>
      submitReconciliation(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "get",
    "/inv/reconciliations/:id/print",
    reconView,
    (deps, req) =>
      printReconciliation(deps, req.actor, req.params.id, req.query),
  ],
];
