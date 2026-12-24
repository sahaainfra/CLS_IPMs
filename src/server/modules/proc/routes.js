import { openingRight, orderView } from "../../../shared/procurement.js";
import { importOpening, listOpening } from "./openingOrders.js";
// Method, path, the right the service checks, and the answer. A POST that
// saves gets the request key, so a repeated request saves once.
export const procRoutes = [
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
];
