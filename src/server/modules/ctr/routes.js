import {
  openingRight,
  optionsManage,
  subHomeView,
  subcontractorView,
  taxManage,
  workOrderView,
} from "../../../shared/subcontracts.js";
import { importOpening, listOpening } from "./openingOrders.js";
import { changeOption, listOptions } from "./options.js";
import { listPostings } from "./postingQueue.js";
import { listSubcontractors } from "./subcontractors.js";
import { addTaxLine, changeTaxLine, listTaxLines } from "./taxLines.js";
// Method, path, right, answer and the status of a new record.
export const ctrRoutes = [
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
