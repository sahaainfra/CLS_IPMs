import {
  cardCheck,
  cardType,
  cardView,
  ncrView,
  inspectCreate,
  itpType,
  requestCreate,
  requestType,
  requestView,
  sampleCreate,
  testView,
} from "../../../shared/qa.js";
import { changeType } from "../../../shared/qaChecklists.js";
import { mountRoutes } from "../core/mountRoutes.js";
import { changeResolver } from "./checklists.js";
import { inspections } from "./inspections.js";
import { itpResolver } from "./itps.js";
import { actions } from "./capa.js";
import { ncrResolvers } from "./ncrWork.js";
import { cardResolver, cards } from "./pourCards.js";
import { requestResolver, requests } from "./requests.js";
import { qaRoutes } from "./routes.js";
import { photoRule } from "./service.js";
import { lots } from "./lots.js";
import { testFiles } from "./testFiles.js";
import { kinds, testResolvers } from "./testSteps.js";
import { samples } from "./tests.js";
import "./clearance.js";
import "./events.js";
import "./pourPlant.js";
import "./today.js";
// The papers of Quality in the approval engine, and the photos of its records.
export function withQa(deps) {
  const out = { ...deps };
  // A paper that is sent again goes through its own door and back to the engine.
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    [itpType]: itpResolver(out),
    [requestType]: requestResolver(out),
    [cardType]: cardResolver(out),
    ...ncrResolvers(out),
    ...testResolvers(out),
    [changeType]: changeResolver(out),
  };
  out.fileResolvers = {
    ...deps.fileResolvers,
    [requests]: photoRule(out, requests, requestView, [requestCreate, inspectCreate]),
    [inspections]: photoRule(out, inspections, requestView, [inspectCreate]),
    [cards]: photoRule(out, cards, cardView, [cardCheck]),
    [actions]: photoRule(out, actions, ncrView, [ncrView]),
    [samples]: photoRule(out, samples, testView, [sampleCreate]),
    ...Object.fromEntries(
      [lots, kinds.cube.table, kinds.material.table].map((t) => [t, testFiles(out, t)]),
    ),
  };
  return out;
}
export const qa = {
  code: "qa",
  routePrefix: "/qa",
  tables: [
    "options",
    "checklists",
    "itps",
    "planned_points",
    "inspection_requests",
    "request_lines",
    "inspections",
    "inspection_answers",
    "pour_cards",
    "pour_card_points",
    "cube_samples",
    "cube_tests",
    "test_requests",
    "request_quantities",
    "request_comments",
    "request_decisions",
    "test_plans",
    "material_lots",
    "tests",
    "lab_equipment",
    "line_settings",
    "ncr_costs",
    "capa_actions",
    "ncr_comments",
  ].map((t) => "qa_" + t),
  mount: (api, deps) => mountRoutes(api, deps, qaRoutes),
};
