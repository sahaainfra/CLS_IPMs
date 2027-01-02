import { replay } from "../../platform/http/idempotency.js";
import {
  rateDraft,
  rateEdit,
  rateView,
} from "../../../shared/rateSchedules.js";
import { check } from "../eng/validators.js";
import { submitBook } from "./books.js";
import { postSlip, releaseSlip } from "./corrections.js";
import {
  listCostIndexes,
  postCostIndex,
  releaseCostIndex,
} from "./costIndexes.js";
import {
  bookRecord,
  chapters,
  library,
  libraryRight,
  pick,
  search,
} from "./sorLibrary.js";
import { itemRate, lookupIndex } from "./sorRate.js";
// The library of the schedules. `right` is what a write needs before anything
// else is looked at, also when a request is repeated.
const root = "/mdm/sor/",
  key = (r) => r.get("Idempotency-Key");
const handlers = [
  ["get", "library", (d, r) => library(d, r.actor)],
  ["get", "pick", (d, r) => pick(d, r.actor, r.query)],
  ["get", "search", (d, r) => search(d, r.actor, r.query)],
  ["get", "books/:id", (d, r) => bookRecord(d, r.actor, r.params.id)],
  ["get", "books/:id/chapters", (d, r) => chapters(d, r.actor, r.params.id)],
  [
    "post",
    "books/:id/release",
    (d, r) => ({ status: submitBook(d, r.actor, r.params.id, key(r)).status }),
    rateEdit,
  ],
  [
    "get",
    "items/:id/rate",
    (d, r) => itemRate(d, r.actor, r.params.id, r.query),
  ],
  ["get", "cost-index", (d, r) => listCostIndexes(d, r.actor, r.query)],
  ["get", "cost-index/lookup", (d, r) => lookupIndex(d, r.actor, r.query)],
  [
    "post",
    "cost-index",
    (d, r) => postCostIndex(d, r.actor, r.body, key(r)),
    rateDraft,
  ],
  [
    "post",
    "cost-index/:id/release",
    (d, r) => releaseCostIndex(d, r.actor, r.params.id, key(r)),
    rateDraft,
  ],
  [
    "post",
    "corrections",
    (d, r) => postSlip(d, r.actor, r.body, key(r)),
    rateDraft,
  ],
  [
    "post",
    "corrections/:id/release",
    (d, r) => releaseSlip(d, r.actor, r.params.id, key(r)),
    rateDraft,
  ],
];
export const libraryRoutes = handlers.map(([method, path, , right]) => [
  method,
  root + path,
  right ?? rateView,
]);
// Puts a list of handlers under a path. `gate` asks for the right of a write first.
export function mountList(api, deps, root, handlers, gate) {
  for (const [method, path, run, right] of handlers)
    api[method](root + path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req) });
      gate(deps, req.actor, right);
      check(
        req.is("application/json") &&
          req.body &&
          req.get("sec-fetch-site") !== "cross-site",
      );
      const result = replay(deps, req, () => ({
        status: 201,
        body: { data: run(deps, req) },
      }));
      res.status(result.status).json(result.body);
    });
}
export const mountLibrary = (api, deps) =>
  mountList(api, deps, root, handlers, libraryRight);
