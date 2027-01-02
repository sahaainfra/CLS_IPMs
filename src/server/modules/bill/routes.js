// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as comparison } from "./billingComparison.js";
import { routes as bills } from "./bills.js";
import { routes as billPreview } from "./billPreview.js";
import { routes as billView } from "./billView.js";
import { routes as billPapers } from "./billPapers.js";
import { routes as certifications } from "./certifications.js";
import { routes as dashboard } from "./dashboard.js";
import { routes as measurements } from "./measurements.js";
import { routes as siteBook } from "./siteBook.js";
import { routes as clientChecks } from "./clientChecks.js";
import { routes as bookPages } from "./bookPages.js";
import "./siteGates.js";
import { routes as settings } from "./options.js";
import { routes as partTypes } from "./partTypes.js";
import { routes as boqPages } from "./boqPages.js";
import { routes as stageMaster } from "./stageMaster.js";
import { routes as instructions } from "./instructions.js";
import { routes as extraItems } from "./extraItems.js";
import { routes as deviations } from "./deviations.js";
import { routes as qs } from "./qsDashboard.js";
import { routes as receipts } from "./receipts.js";
import { routes as terms } from "./termTemplates.js";
export const billRoutes = [
  ...settings,
  ...terms,
  ...measurements,
  ...siteBook,
  ...clientChecks,
  ...bookPages,
  ...billPreview,
  ...billView,
  ...billPapers,
  ...bills,
  ...certifications,
  ...receipts,
  ...comparison,
  ...dashboard,
  ...qs,
  ...partTypes,
  ...boqPages,
  ...stageMaster,
  ...instructions,
  ...extraItems,
  ...deviations,
];
