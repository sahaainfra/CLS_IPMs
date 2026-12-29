// Measured work that may not count yet, because a check of it is still open. The
// module that knows the checks (Quality) gives its reader here when it loads; the
// daily measurement and the pool of the subcontractor bills ask. With no reader
// nothing waits.
let reader = null;
export function registerWorkHold(fn) {
  reader = fn;
  return () => (reader = null);
}
// rows: [{ id, wbsCode, activityId, location, unit }] of one project. Answers a Map by id:
// { word, reason, reference, requestId }. A row that is not in it counts.
export const workHolds = (g, rows) =>
  (rows.length && reader?.(g, rows)) || new Map();
