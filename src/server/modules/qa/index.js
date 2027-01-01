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
  testEnter,
  testView,
  itpView,
} from "../../../shared/qa.js";
import {
  contractRulesEdit,
  contractRulesType,
  externalPath,
  externalType,
  externalView,
  methodType,
  tpqaRecord,
} from "../../../shared/qaContract.js";
import { lotApprove } from "../../../shared/qaTests.js";
import { changeType } from "../../../shared/qaChecklists.js";
import { qaPageBuilt } from "../../../shared/qaPages.js";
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
import { testFiles, paperFiles } from "./testFiles.js";
import { kinds, testResolvers } from "./testSteps.js";
import { samples } from "./tests.js";
import "./clearance.js";
import { copies, rulesResolver } from "./contractRules.js";
import { external, externalResolver } from "./externalSamples.js";
import { methodResolver, methods } from "./methodStatements.js";
import { findings } from "./tpqa.js";
import { witnesses } from "./witness.js";
import "./beforeCovering.js";
import "./events.js";
import "./pourPlant.js";
import "./today.js";
const pageOf = (path) => (row) =>
  qaPageBuilt(path) ? path + "?id=" + row.id + "&project=" + row.project_id : null;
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
    [contractRulesType]: rulesResolver(out),
    [methodType]: methodResolver(out),
    [externalType]: externalResolver(out),
  };
  out.fileResolvers = {
    ...deps.fileResolvers,
    [requests]: photoRule(out, requests, requestView, [requestCreate, inspectCreate], pageOf("/qa/inspection-requests")),
    [inspections]: photoRule(out, inspections, requestView, [inspectCreate]),
    [cards]: photoRule(out, cards, cardView, [cardCheck], pageOf("/qa/pour-cards")),
    [actions]: photoRule(out, actions, ncrView, [ncrView]),
    [samples]: photoRule(out, samples, testView, [sampleCreate], (row, s) => {
      // The cube set opens its next test.
      const next = s.one(
        "SELECT id FROM qa_cube_tests WHERE company_id=? AND sample_id=? AND deleted_at IS NULL ORDER BY state<>'PLANNED',due_on LIMIT 1",
        s.c,
        row.id,
      );
      return next && pageOf("/qa/test-tracker")({ ...row, id: "cube_" + next.id });
    }),
    // ERP-109: samples of an outside laboratory, and the signed pages of the client.
    [external]: paperFiles(out, external, externalView, [testEnter], pageOf(externalPath)),
    [findings]: paperFiles(out, findings, externalView, [tpqaRecord]),
    [witnesses]: paperFiles(out, witnesses, externalView, [testEnter]),
    [copies]: paperFiles(out, copies, externalView, [contractRulesEdit]),
    [methods]: paperFiles(out, methods, itpView, [lotApprove]),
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
    "handovers",
    "day_orders",
    "ncr_costs",
    "capa_actions",
    "ncr_comments",
    "contract_rules",
    "register_copies",
    "witness_notices",
    "witnesses",
    "external_samples",
    "external_tests",
    "tpqa_visits",
    "tpqa_findings",
    "method_statements",
  ].map((t) => "qa_" + t),
  mount: (api, deps) => mountRoutes(api, deps, qaRoutes),
};
