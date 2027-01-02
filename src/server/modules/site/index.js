import {
  hindranceType,
  itemType,
  labourType,
  measureType,
} from "../../../shared/site.js";
import { mountRoutes } from "../core/mountRoutes.js";
import { hindranceFiles } from "./hindrancePages.js";
import { hindranceResolver } from "./hindrances.js";
import { labourResolver } from "./labour.js";
import { measureResolver } from "./measures.js";
import { dprType } from "../../../shared/siteDpr.js";
import { dprResolver } from "./dprs.js";
import { sheetFiles } from "./measurePages.js";
import { quantityType } from "../../../shared/siteDesk.js";
import { itemFiles } from "./desk.js";
import { quantityResolver } from "./quantities.js";
import { withHistory, withProtocol } from "./protocol.js";
import { siteRoutes } from "./routes.js";
import { itemResolver } from "./workItems.js";
import "./coverage.js";
import "./drawingUses.js";
import "./deskNotices.js";
import "./events.js";
import "./labourDue.js";
import "./dprPages.js";
import "./myDay.js";
// The papers of Site work in the approval engine.
export function withSite(deps) {
  const out = { ...deps };
  // The resolvers know each other: a paper that is sent again goes through its
  // own door and comes back to the engine.
  const papers = {
    [itemType]: itemResolver(out),
    [labourType]: labourResolver(out),
    [measureType]: measureResolver(out),
    [hindranceType]: hindranceResolver(out),
    [quantityType]: quantityResolver(out),
    [dprType]: dprResolver(out),
  };
  out.workflowResolvers = { ...deps.workflowResolvers };
  for (const [type, resolver] of Object.entries(papers))
    out.workflowResolvers[type] = withProtocol(out, type, resolver);
  // The photos of a work item open for everybody who sees the item.
  out.fileResolvers = {
    ...deps.fileResolvers,
    site_work_items: itemFiles(out),
    site_daily_measure_sheets: sheetFiles(out),
    site_hindrances: hindranceFiles(out),
  };
  withHistory(out);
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
    "hindrance_works",
    "hindrance_idle",
    "selections",
    "quantity_sheets",
    "quantity_lines",
    "dprs",
    "dpr_work",
    "dpr_labour",
    "dpr_materials",
    "dpr_equipment",
    "dpr_photos",
    "dpr_notes",
    "productivity_norms",
    "productivity_machines",
  ].map((t) => "site_" + t),
  mount: (api, deps) => mountRoutes(api, deps, siteRoutes),
};
