import { offset } from "../updates/store.js";
import { ctrOption } from "./values.js";
import { check } from "../eng/validators.js";

// Older records only contain references. Keep the absence of a severity explicit.
const text = (v) => typeof v === "string" && v.trim().length > 0;
export function groupNcrs(items) {
  return Array.from(
    Map.groupBy(items, (item) => item.severity ?? null),
    ([severity, group]) => ({
      severity,
      references: group.map((item) => item.reference ?? item),
    }),
  );
}

export function recordSiteDay(s, projectId, id, day, observation) {
  const {
    actual,
    committed,
    openNcrs,
    safetyObservations = null,
    hindranceDays = null,
  } = observation;
  check(
    [actual, committed, safetyObservations, hindranceDays].every(
      (v) => v === null || (Number.isSafeInteger(v) && v >= 0),
    ) &&
      Array.isArray(openNcrs) &&
      openNcrs.every(
        (item) => text(item) || (text(item?.reference) && text(item.severity)),
      ),
    422,
    "Check site observations",
  );
  check(
    s.one(
      "SELECT 1 FROM ctr_subcontractors r WHERE company_id=? AND id=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(r.projects) WHERE value=?)",
      s.c,
      id,
      projectId,
    ),
    404,
    "Subcontractor unavailable",
  );
  if (
    s.one(
      "SELECT id FROM ctr_site_records WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day=?",
      s.c,
      projectId,
      id,
      day,
    )
  )
    return;
  s.save("ctr_site_records", {
    project_id: projectId,
    subcontractor_id: id,
    day,
    actual,
    committed,
    open_ncrs: JSON.stringify(openNcrs),
    safety_observations: safetyObservations,
    hindrance_days: hindranceDays,
  });
}
export function siteRecords(s, projectId, id, day) {
  const records = s.all(
    "SELECT * FROM ctr_site_records WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day<=? AND deleted_at IS NULL ORDER BY day DESC",
    s.c,
    projectId,
    id,
    day,
  );
  const last = records[0];
  const observations = records.filter(
    (x) =>
      x.day.slice(0, 7) === day.slice(0, 7) && x.safety_observations !== null,
  );
  const ncrs = last ? JSON.parse(last.open_ncrs) : null;
  return {
    asOf: last?.day,
    stale: !last || last.day < offset(day, -1),
    openNcrs: ncrs?.map((item) => item.reference ?? item) ?? null,
    ncrsBySeverity: ncrs ? groupNcrs(ncrs) : [],
    safety: observations.length
      ? observations.reduce((n, x) => n + x.safety_observations, 0)
      : null,
    showHindrance: ctrOption(s, projectId, "ctr.opt.hindrance_days"),
    hindranceDays: ctrOption(s, projectId, "ctr.opt.hindrance_days")
      ? last?.hindrance_days
      : null,
    labour: records
      .filter(
        (x) =>
          x.day >= offset(day, -13) &&
          x.actual !== null &&
          x.committed !== null,
      )
      .map(({ day, actual, committed }) => ({
        day,
        actual,
        committed,
        shortfall: actual < committed,
      })),
  };
}
