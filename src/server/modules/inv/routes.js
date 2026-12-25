import {
  ledgerView,
  openingRight,
  storesHome,
} from "../../../shared/stores.js";
import { importStock, listOpening } from "./openingStock.js";
import { listStores } from "./stores.js";
export const invRoutes = [
  [
    "get",
    "/inv/stores",
    storesHome,
    (deps, req) => listStores(deps, req.actor, req.query),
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
];
