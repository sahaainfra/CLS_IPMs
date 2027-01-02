// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as advances } from "./advances.js";
import { routes as comparison } from "./billingComparison.js";
import { routes as bills } from "./bills.js";
import { routes as billPreview } from "./billPreview.js";
import { routes as billView } from "./billView.js";
import { routes as billPapers } from "./billPapers.js";
import { routes as certifications } from "./certifications.js";
import { routes as clientDeductions } from "./clientDeductions.js";
import { routes as consumption } from "./consumption.js";
import { routes as dashboard } from "./dashboard.js";
import { routes as deductions } from "./deductionPages.js";
import { routes as guarantees } from "./guarantees.js";
import { routes as moneyWithClient } from "./moneyWithClient.js";
import { routes as securityRequests } from "./securityRequests.js";
import { routes as measurements } from "./measurements.js";
import { routes as siteBook } from "./siteBook.js";
import { routes as clientChecks } from "./clientChecks.js";
import { routes as bookPages } from "./bookPages.js";
import "./siteGates.js";
import { routes as priceVariation } from "./priceVariation.js";
import { routes as settings } from "./options.js";
import { routes as partTypes } from "./partTypes.js";
import { routes as qs } from "./qsDashboard.js";
import { routes as receipts } from "./receipts.js";
import { routes as terms } from "./termTemplates.js";
import { routes as withheld } from "./withheld.js";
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
  ...deductions,
  ...advances,
  ...withheld,
  ...clientDeductions,
  ...receipts,
  ...priceVariation,
  ...consumption,
  ...guarantees,
  ...securityRequests,
  ...moneyWithClient,
  ...comparison,
  ...dashboard,
  ...qs,
  ...partTypes,
];
