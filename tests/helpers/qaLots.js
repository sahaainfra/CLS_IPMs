import { listLots } from "../../src/server/modules/qa/lots.js";
// The rows of the list of lots as one person sees them.
export const getLotsForTest = (d, who, query = {}) =>
  listLots(d.deps, { actor: d.who(who), query: { projectId: "all", ...query } }).rows;
