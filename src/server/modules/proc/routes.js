import { workStart } from "./workRfqs.js";
import {
  comparisonCreate,
  comparisonView,
  homeView,
  openingRight,
  orderAmend,
  orderClose,
  orderCreate,
  orderView,
  indentCreate,
  planEdit,
  planView,
  indentView,
  quoteEnter,
  rfqCreate,
  rfqView,
  followUpEdit,
  ratesView,
  vendorListEdit,
} from "../../../shared/procurement.js";
import { reportView } from "../../../shared/procurementReports.js";
import { procHome } from "./home.js";
import {
  listFollowUps,
  logFollowUp,
  receivable,
  threeWay,
} from "./followUps.js";
import { purchaseRates, rateSuggestions, sendSuggestion } from "./rates.js";
import {
  addLine,
  changeLine,
  generatePlan,
  listPlans,
  onePlan,
  submitPlan,
} from "./plans.js";
import {
  changeIndent,
  createIndent,
  listIndents,
  oneIndent,
  searchIndent,
  splitIndent,
  submitIndent,
} from "./indents.js";
import {
  addQuote,
  changeQuote,
  closeRfq,
  createRfq,
  listRfqs,
  oneRfq,
  rfqPdf,
  rfqStart,
  sendRfq,
} from "./rfqs.js";
import {
  chooseVendors,
  comparisonPdf,
  createComparison,
  listComparisons,
  oneComparison,
  submitComparison,
} from "./comparisons.js";
import {
  changeOrder,
  checkWork,
  createOrder,
  issueOrder,
  listOrders,
  oneOrder,
  orderGate,
  orderPdf,
  ordersFromComparison,
  orderStart,
  saveTerms,
  submitOrder,
} from "./orders.js";
import {
  amendOrder,
  compareOrder,
  dropRevision,
  endOrder,
  orderEnding,
  orderRevisions,
} from "./orderRevisions.js";
import {
  orderTermsEdit,
  termsEdit,
  termsView,
} from "../../../shared/orderTerms.js";
import {
  listClauses,
  listTemplates,
  listVersions,
  newVersion,
  oneVersion,
} from "./terms.js";
import { changeTerms, orderDeviations, orderTerms } from "./orderTerms.js";
import { listReports, procReport } from "./reports.js";
import { reportFile } from "./reportFiles.js";
import { saveVendorList, vendorList } from "./vendors.js";
import { importOpening, listOpening } from "./openingOrders.js";
// Method, path, the right the service checks, and the answer. A POST that
// saves gets the request key, so a repeated request saves once.
export const procRoutes = [
  [
    "get",
    "/proc/reports",
    reportView,
    (deps, req) => listReports(deps, req.actor),
  ],
  [
    "get",
    "/proc/reports/:key",
    reportView,
    (deps, req) =>
      req.query.format
        ? reportFile(deps, req.actor, req.params.key, req.query)
        : procReport(deps, req.actor, req.params.key, req.query),
  ],
  [
    "get",
    "/proc/home",
    homeView,
    (deps, req) => procHome(deps, req.actor, req.query.projectId),
  ],
  [
    "get",
    "/proc/opening-orders",
    orderView,
    (deps, req) => listOpening(deps, req.actor, req.query.projectId),
  ],
  [
    "post",
    "/proc/opening-orders/import",
    openingRight,
    (deps, req, key) => importOpening(deps, req.actor, req.body, key),
    202,
  ],
  [
    "get",
    "/proc/purchase-plans",
    planView,
    (deps, req) => listPlans(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/purchase-plans/generate",
    planEdit,
    (deps, req, key) => generatePlan(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/proc/purchase-plans/:id",
    planView,
    (deps, req) => onePlan(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/purchase-plans/:id/lines",
    planEdit,
    (deps, req) => addLine(deps, req.actor, req.params.id, req.body),
    201,
  ],
  [
    "patch",
    "/proc/purchase-plans/:id/lines/:lineId",
    planEdit,
    (deps, { actor, params, body }) =>
      changeLine(deps, actor, params.id, params.lineId, body),
  ],
  [
    "post",
    "/proc/purchase-plans/:id/submit",
    planEdit,
    (deps, req, key) => submitPlan(deps, req.actor, req.params.id, key),
    202,
  ],
  [
    "post",
    "/proc/purchase-plans/:id/lines/:lineId/indent",
    indentCreate,
    (deps, { actor, params }, key) =>
      createIndent(deps, actor, { planLineId: params.lineId }, key),
    201,
  ],
  [
    "get",
    "/proc/indents",
    indentView,
    (deps, req) => listIndents(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/indents",
    indentCreate,
    (deps, req, key) => createIndent(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/proc/indents/search",
    indentCreate,
    (deps, req) => searchIndent(deps, req.actor, req.query),
  ],
  [
    "get",
    "/proc/indents/:id",
    indentView,
    (deps, req) => oneIndent(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/proc/indents/:id",
    indentCreate,
    (deps, req) => changeIndent(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/proc/indents/:id/submit",
    indentCreate,
    (deps, req, key) => submitIndent(deps, req.actor, req.params.id, key),
    202,
  ],
  [
    "post",
    "/proc/indents/:id/split",
    indentCreate,
    (deps, req, key) =>
      splitIndent(deps, req.actor, req.params.id, req.body, key),
    201,
  ],
  [
    "get",
    "/proc/vendor-list",
    rfqView,
    (deps, req) => vendorList(deps, req.actor, req.query.categoryId),
  ],
  [
    "put",
    "/proc/vendor-list/:categoryId",
    vendorListEdit,
    (deps, req) =>
      saveVendorList(deps, req.actor, req.params.categoryId, req.body),
  ],
  [
    "get",
    "/proc/rfqs",
    rfqView,
    (deps, req) => listRfqs(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/rfqs",
    rfqCreate,
    (deps, req, key) => createRfq(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/proc/rfqs/start",
    rfqCreate,
    (deps, req) =>
      (req.query.kind === "WORK" ? workStart : rfqStart)(
        deps,
        req.actor,
        req.query.projectId,
      ),
  ],
  [
    "get",
    "/proc/rfqs/:id",
    rfqView,
    (deps, req) => oneRfq(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/rfqs/:id/vendors/:vendorId/pdf",
    rfqView,
    async (deps, req) =>
      rfqPdf(deps, req.actor, req.params.id, req.params.vendorId, req.query),
  ],
  [
    "post",
    "/proc/rfqs/:id/send",
    rfqCreate,
    (deps, req) => sendRfq(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/rfqs/:id/quotes",
    quoteEnter,
    (deps, req) => addQuote(deps, req.actor, req.params.id, req.body),
    201,
  ],
  [
    "put",
    "/proc/quotes/:id",
    quoteEnter,
    (deps, req) => changeQuote(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/proc/rfqs/:id/close",
    rfqCreate,
    (deps, req) => closeRfq(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/rfqs/:id/comparison",
    comparisonCreate,
    (deps, req, key) => createComparison(deps, req.actor, req.params.id, key),
    201,
  ],
  [
    "get",
    "/proc/comparisons",
    comparisonView,
    (deps, req) => listComparisons(deps, req.actor, req.query),
  ],
  [
    "get",
    "/proc/comparisons/:id",
    comparisonView,
    (deps, req) => oneComparison(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/proc/comparisons/:id",
    comparisonCreate,
    (deps, req) => chooseVendors(deps, req.actor, req.params.id, req.body),
  ],
  [
    "post",
    "/proc/comparisons/:id/submit",
    comparisonCreate,
    (deps, req, key) => submitComparison(deps, req.actor, req.params.id, key),
    202,
  ],
  [
    "get",
    "/proc/comparisons/:id/pdf",
    comparisonView,
    async (deps, req) =>
      comparisonPdf(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/proc/orders",
    orderView,
    (deps, req) => listOrders(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/orders",
    orderCreate,
    (deps, req, key) => createOrder(deps, req.actor, req.body, key),
    201,
  ],
  [
    "get",
    "/proc/orders/start",
    orderCreate,
    (deps, req) =>
      orderStart(deps, req.actor, req.query.projectId, req.query.type),
  ],
  [
    "post",
    "/proc/orders/check",
    orderCreate,
    (deps, req) => checkWork(deps, req.actor, req.body),
  ],
  [
    "put",
    "/proc/orders/terms",
    vendorListEdit,
    (deps, req) => saveTerms(deps, req.actor, req.body),
  ],
  [
    "post",
    "/proc/orders/from-comparison/:csId",
    orderCreate,
    (deps, req, key) =>
      ordersFromComparison(deps, req.actor, req.params.csId, key),
    201,
  ],
  [
    "get",
    "/proc/orders/:id",
    orderView,
    (deps, req) => oneOrder(deps, req.actor, req.params.id),
  ],
  [
    "patch",
    "/proc/orders/:id",
    orderCreate,
    (deps, req, key) =>
      changeOrder(deps, req.actor, req.params.id, req.body, key),
  ],
  [
    "post",
    "/proc/orders/:id/submit",
    orderCreate,
    (deps, req, key) => submitOrder(deps, req.actor, req.params.id, key),
    202,
  ],
  [
    "get",
    "/proc/orders/:id/terms",
    orderView,
    (deps, req) => orderTerms(deps, req.actor, req.params.id, req.query),
  ],
  [
    "put",
    "/proc/orders/:id/terms",
    orderTermsEdit,
    (deps, req) => changeTerms(deps, req.actor, req.params.id, req.body),
  ],
  [
    "get",
    "/proc/orders/:id/terms/deviations",
    orderView,
    (deps, req) => orderDeviations(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/terms/clauses",
    termsView,
    (deps, req) => listClauses(deps, req.actor, req.query),
  ],
  [
    "get",
    "/proc/terms/templates",
    termsView,
    (deps, req) => listTemplates(deps, req.actor, req.query),
  ],
  [
    "get",
    "/proc/terms/versions",
    termsView,
    (deps, req) => listVersions(deps, req.actor),
  ],
  [
    "get",
    "/proc/terms/versions/:id",
    termsView,
    (deps, req) => oneVersion(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/terms/clauses/versions",
    termsEdit,
    (deps, req, key) => newVersion(deps, req.actor, req.body, key),
    202,
  ],
  [
    "get",
    "/proc/orders/:id/gate",
    orderView,
    (deps, req) => orderGate(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/orders/:id/amend",
    orderAmend,
    (deps, req, key) =>
      amendOrder(deps, req.actor, req.params.id, req.body, key),
    201,
  ],
  [
    "post",
    "/proc/orders/:id/withdraw-revision",
    orderView,
    (deps, req, key) => dropRevision(deps, req.actor, req.params.id, key),
  ],
  [
    "get",
    "/proc/orders/:id/revisions",
    orderView,
    (deps, req) => orderRevisions(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/orders/:id/compare",
    orderView,
    (deps, req) => compareOrder(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/proc/orders/:id/ending",
    orderView,
    (deps, req) => orderEnding(deps, req.actor, req.params.id),
  ],
  [
    "post",
    "/proc/orders/:id/short-close",
    orderClose,
    (deps, req, key) =>
      endOrder(deps, req.actor, req.params.id, "CLOSE", req.body, key),
    202,
  ],
  [
    "post",
    "/proc/orders/:id/cancel",
    orderClose,
    (deps, req, key) =>
      endOrder(deps, req.actor, req.params.id, "CANCEL", req.body, key),
    202,
  ],
  [
    "post",
    "/proc/orders/:id/issue",
    orderCreate,
    (deps, req) => issueOrder(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/orders/:id/pdf",
    orderView,
    async (deps, req) => orderPdf(deps, req.actor, req.params.id, req.query),
  ],
  [
    "get",
    "/proc/follow-up",
    orderView,
    (deps, req) => listFollowUps(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/orders/:id/follow-ups",
    followUpEdit,
    (deps, req) => logFollowUp(deps, req.actor, req.params.id, req.body),
    201,
  ],
  [
    "get",
    "/proc/orders/:id/receivable",
    orderView,
    (deps, req) => receivable(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/orders/:id/match",
    orderView,
    (deps, req) => threeWay(deps, req.actor, req.params.id),
  ],
  [
    "get",
    "/proc/last-rates",
    ratesView,
    (deps, req) => purchaseRates(deps, req.actor, req.query),
  ],
  [
    "get",
    "/proc/rate-suggestions",
    ratesView,
    (deps, req) => rateSuggestions(deps, req.actor, req.query),
  ],
  [
    "post",
    "/proc/rate-suggestions/:id/send",
    ratesView,
    (deps, req, key) => sendSuggestion(deps, req.actor, req.params.id, key),
    202,
  ],
];
