import { rateDraft, rateView } from "../../../shared/rateSchedules.js";
import { rateImpact } from "./basicImpact.js";
import { basicLookup, basicRight, bookItems } from "./basicRates.js";
import { copyPlace, postSheet, readSheet, releaseSheet } from "./basicSheets.js";
import { carriageItems, itemExtra, listLeadLift, postLeadLift, releaseLeadLift } from "./leadLift.js";
import { mountList } from "./sorRoutes.js";
// The basic rates by place, and lead and lift. The list itself, GET resource-rates with a
// place, stands beside the older register of the same path in routes.js.
const root = "/mdm/",
  key = (r) => r.get("Idempotency-Key");
const handlers = [
  ["get", "resource-rates/lookup", (d, r) => basicLookup(d, r.actor, r.query)],
  ["get", "resource-rates/impact", (d, r) => rateImpact(d, r.actor, r.query)],
  ["get", "resource-rates/book-items", (d, r) => bookItems(d, r.actor, r.query)],
  ["get", "resource-rates/sheets/:id", (d, r) => readSheet(d, r.actor, r.params.id)],
  ["post", "resource-rates/sheets", (d, r) => postSheet(d, r.actor, r.body, key(r)), rateDraft],
  ["post", "resource-rates/copy-place", (d, r) => copyPlace(d, r.actor, r.body), rateDraft],
  ["post", "resource-rates/sheets/:id/release", (d, r) => releaseSheet(d, r.actor, r.params.id, key(r)), rateDraft],
  ["get", "lead-lift", (d, r) => listLeadLift(d, r.actor, r.query)],
  ["get", "lead-lift/item", (d, r) => itemExtra(d, r.actor, r.query)],
  ["get", "lead-lift/carriage-items", (d, r) => carriageItems(d, r.actor, r.query)],
  ["post", "lead-lift", (d, r) => postLeadLift(d, r.actor, r.body, key(r)), rateDraft],
  ["post", "lead-lift/:id/release", (d, r) => releaseLeadLift(d, r.actor, r.params.id, key(r)), rateDraft],
];
export const basicRoutes = handlers.map(([method, path, , right]) => [method, root + path, right ?? rateView]);
export const mountBasic = (api, deps) => mountList(api, deps, root, handlers, basicRight);
