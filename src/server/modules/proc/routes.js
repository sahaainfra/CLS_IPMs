import {
  comparisonCreate,
  comparisonView,
  homeView,
  openingRight,
  orderView,
  indentCreate,
  planEdit,
  planView,
  indentView,
  quoteEnter,
  rfqCreate,
  rfqView,
  vendorListEdit,
} from "../../../shared/procurement.js";
import { procHome } from "./home.js";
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
import { saveVendorList, vendorList } from "./vendors.js";
import { importOpening, listOpening } from "./openingOrders.js";
// Method, path, the right the service checks, and the answer. A POST that
// saves gets the request key, so a repeated request saves once.
export const procRoutes = [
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
    (deps, req) => rfqStart(deps, req.actor, req.query.projectId),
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
];
