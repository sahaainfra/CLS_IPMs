// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file. The register of the NCRs and their older
// routes stay with Subcontracts until ERP-107.
import { routes as inspect } from "./inspect.js";
import { routes as handovers } from "./handovers.js";
import { routes as portal } from "./portal.js";
import { routes as consultant } from "./consultant.js";
import { routes as inspections } from "./inspections.js";
import { routes as itps } from "./itps.js";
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
export const qaRoutes = [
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
  ...ncrs,
  ...tests,
  ...plans,
  ...equipment,
  ...tracker,
  ...steps,
  ...checklists,
];
