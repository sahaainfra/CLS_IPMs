import { replay } from "../../platform/http/idempotency.js";
import {
  hindranceType,
  labourType,
  measureType,
} from "../../../shared/site.js";
import { check } from "../eng/validators.js";
import { hindranceResolver } from "./hindrances.js";
import { labourResolver } from "./labour.js";
import { measureResolver } from "./measures.js";
import { quantityType } from "../../../shared/siteDesk.js";
import { itemFiles } from "./desk.js";
import { quantityResolver } from "./quantities.js";
import { siteRoutes } from "./routes.js";
import "./deskNotices.js";
import "./events.js";
import "./myDay.js";
// The papers of Site work in the approval engine.
export function withSite(deps) {
  const out = { ...deps };
  // The resolvers know each other: a paper that is sent again goes through its
  // own door and comes back to the engine.
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    [labourType]: labourResolver(out),
    [measureType]: measureResolver(out),
    [hindranceType]: hindranceResolver(out),
    [quantityType]: quantityResolver(out),
  };
  // The photos of a work item open for everybody who sees the item.
  out.fileResolvers = {
    ...deps.fileResolvers,
    site_work_items: itemFiles(out),
  };
  return out;
}
// The phone sends what it kept without signal in the name of the person who made
// it. Another person who signed in on the same phone must not send it.
function ownEntry(req) {
  const owner = req.get("X-Upload-Owner");
  check(
    !owner ||
      owner ===
        encodeURIComponent(
          JSON.stringify([req.actor?.companyId, req.actor?.userId]),
        ),
    403,
    "Entry belongs to another session",
  );
}
export const site = {
  code: "site",
  routePrefix: "/site",
  tables: [
    "options",
    "work_items",
    "work_item_events",
    "daily_labour",
    "daily_labour_lines",
    "daily_measure_sheets",
    "daily_measures",
    "hindrances",
    "selections",
    "quantity_sheets",
    "quantity_lines",
  ].map((t) => "site_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of siteRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        // A read saves nothing and needs no key.
        if (method === "get") return res.json({ data: answer(deps, req) });
        ownEntry(req);
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
