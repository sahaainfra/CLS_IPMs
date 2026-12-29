// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as comparison } from "./billingComparison.js";
import { routes as bills } from "./bills.js";
import { routes as certifications } from "./certifications.js";
import { routes as dashboard } from "./dashboard.js";
import { routes as measurements } from "./measurements.js";
import { routes as settings } from "./options.js";
import { routes as qs } from "./qsDashboard.js";
import { routes as receipts } from "./receipts.js";
import { routes as terms } from "./termTemplates.js";
export const billRoutes = [
  ...settings,
  ...terms,
  ...measurements,
  ...bills,
  ...certifications,
  ...receipts,
  ...comparison,
  ...dashboard,
  ...qs,
];
