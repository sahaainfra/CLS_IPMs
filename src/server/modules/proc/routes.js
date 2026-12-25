import {
  homeView,
  openingRight,
  orderView,
  indentCreate,
  planEdit,
  planView,
} from "../../../shared/procurement.js";
import { procHome } from "./home.js";
import {
  addLine,
  changeLine,
  generatePlan,
  indentFromLine,
  listPlans,
  onePlan,
  submitPlan,
} from "./plans.js";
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
      indentFromLine(deps, actor, params.id, params.lineId, key),
    201,
  ],
];
