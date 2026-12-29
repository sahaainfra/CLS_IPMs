import {
  hindranceType,
  labourType,
  measureType,
} from "../../../shared/site.js";
import { mountRoutes } from "../core/mountRoutes.js";
import { hindranceResolver } from "./hindrances.js";
import { labourResolver } from "./labour.js";
import { measureResolver } from "./measures.js";
import { siteRoutes } from "./routes.js";
import "./drawingUses.js";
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
  };
  return out;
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
  ].map((t) => "site_" + t),
  mount: (api, deps) => mountRoutes(api, deps, siteRoutes),
};
