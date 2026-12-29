// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as hindrances } from "./hindrances.js";
import { routes as labour } from "./labour.js";
import { routes as measures } from "./measures.js";
import { routes as settings } from "./options.js";
import { routes as selections } from "./selections.js";
import { routes as desk } from "./workItems.js";
export const siteRoutes = [
  ...settings,
  ...desk,
  ...selections,
  ...labour,
  ...measures,
  ...hindrances,
];
