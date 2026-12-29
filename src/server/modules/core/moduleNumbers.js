// The numbers of a module: PTW-0312. A series is made with its first number and
// counts across the company. `series` says which right makes each kind of record.
import { instant } from "../updates/store.js";
import { ensureSeries, issueNumber } from "./numbering/index.js";
/** @param {Record<string,string>} series */
export const numbersOf = (series) => (g, prefix, requestKey) => {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission: series[prefix],
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
};
