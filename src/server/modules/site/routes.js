// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as approvals } from "./approvals.js";
import { routes as dprs } from "./dprPages.js";
import { routes as hindrances } from "./hindrancePages.js";
import { routes as labour } from "./labourBook.js";
import { routes as measures } from "./measurePages.js";
import { routes as settings } from "./options.js";
import { routes as selections } from "./selections.js";
import { routes as desk } from "./desk.js";
import { routes as needs } from "./needs.js";
import { routes as productivity } from "./productivityPages.js";
import { routes as planning } from "./planning.js";
import { routes as quantities } from "./quantities.js";
import { routes as requisitions } from "./requisitions.js";
export const siteRoutes = [
  ...settings,
  ...desk,
  ...selections,
  ...labour,
  ...measures,
  ...hindrances,
  ...planning,
  ...needs,
  ...quantities,
  ...dprs,
  ...requisitions,
  ...approvals,
  ...productivity,
];
