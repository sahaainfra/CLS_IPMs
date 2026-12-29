// The papers of Procurement in the chain of the money.
import { defineDocument } from "../fin/docLinks.js";
import { nameOf } from "../fin/docParts.js";
import {
  orderType,
  orderView,
  ordersPath,
} from "../../../shared/procurement.js";
defineDocument(orderType, {
  module: "proc",
  label: "Purchase order",
  table: "proc_orders",
  right: orderView,
  page: ordersPath,
  steps: { PURCHASE: "ORDER" },
  names: ["PROC_RELEASE", "PROC_OPENING"],
  day: (r) => r.ordered_on,
  party: (s, r) => nameOf(s, "mdm_catalog", r.vendor_id),
});
