// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as inspect } from "./inspect.js";
import { routes as handovers } from "./handovers.js";
import { routes as portal } from "./portal.js";
import { routes as consultant } from "./consultant.js";
import { routes as inspections } from "./inspections.js";
import { routes as itps } from "./itps.js";
import { routes as actions } from "./capa.js";
import { routes as ncrCosts } from "./ncrCost.js";
import { routes as ncrList } from "./ncrs.js";
import { routes as ncrs } from "./ncrWork.js";
import { routes as settings } from "./options.js";
import { routes as holdPoints } from "./holdPoints.js";
import { routes as cards } from "./pourCards.js";
import { routes as cardPages } from "./pourPages.js";
import { routes as requestForm } from "./requestForm.js";
import { routes as requestList } from "./requestList.js";
import { routes as requestPage } from "./requestPage.js";
import { routes as requests } from "./requests.js";
import { routes as tests } from "./tests.js";
import { routes as equipment } from "./labEquipment.js";
import { routes as plans } from "./testPlans.js";
import { routes as checklists } from "./checklists.js";
import { routes as steps } from "./testSteps.js";
import { routes as tracker } from "./testTracker.js";
import { routes as labels } from "./cubeLabels.js";
import { routes as weather } from "./weather.js";
import { routes as curing } from "./curing.js";
import { routes as elementFiles } from "./elementFile.js";
import { routes as lookahead } from "./lookahead.js";
import { routes as audits } from "./audits.js";
import { routes as contractRules } from "./contractRules.js";
import { routes as witness } from "./witness.js";
import { routes as external } from "./externalSamples.js";
import { routes as tpqa } from "./tpqa.js";
import { routes as methods } from "./methodStatements.js";
import { routes as approvals } from "./approvals.js";
export const qaRoutes = [
  ...approvals,
  ...labels,
  ...weather,
  ...curing,
  ...elementFiles,
  ...lookahead,
  ...audits,
  ...settings,
  ...itps,
  ...requestList,
  ...requestForm,
  ...requestPage,
  ...requests,
  ...inspections,
  ...inspect,
  ...holdPoints,
  ...cardPages,
  ...portal,
  ...handovers,
  ...consultant,
  ...cards,
  ...ncrList,
  ...ncrs,
  ...ncrCosts,
  ...actions,
  ...tests,
  ...plans,
  ...equipment,
  ...tracker,
  ...steps,
  ...checklists,
  ...contractRules,
  ...witness,
  ...external,
  ...tpqa,
  ...methods,
];
