import { routes as awards } from "./awards.js";
import { routes as credentials } from "./credentials.js";
import { routes as deposits } from "./deposits.js";
import { routes as leads } from "./leads.js";
import { routes as ohp } from "./ohp.js";
import { routes as options } from "./options.js";
import { routes as results } from "./results.js";
import { routes as submissions } from "./submissions.js";
import { routes as tenders } from "./tenders.js";
// Every area keeps its own routes: method, path, right, answer, status.
export const bdRoutes = [
  ...options,
  ...leads,
  ...tenders,
  ...submissions,
  ...awards,
  ...credentials,
  ...ohp,
  ...deposits,
  ...results,
];
