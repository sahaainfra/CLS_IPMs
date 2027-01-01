import { offset } from "../updates/store.js";
import { ctrOption } from "./values.js";
import { check } from "../eng/validators.js";
import { hindrancesOf } from "./hindranceDays.js";

// Older records only contain references. Keep the absence of a severity explicit.
const text = (v) => typeof v === "string" && v.trim().length > 0;
export function groupNcrs(items) {
  return Array.from(
    Map.groupBy(items, (item) => item.severity ?? null),
    ([severity, group]) => ({
      severity,
      references: group.map((item) => item.reference ?? item),
      ...(group.some((item) => item.days !== undefined) && {
        days: group.map((item) => item.days),
      }),
    }),
  );
}

// The open NCRs of a subcontractor on a day from the register of Quality, the longest open
// first, with their severity and the days that they are open. The person who gives the
// quality score of the month reads them here.
function openInRegister(s, projectId, id, day) {
  return s.all(
    `SELECT n.reference,upper(n.severity) severity,CAST(julianday(?4)-julianday(coalesce(n.found_on,date(n.created_at,'+330 minutes'))) AS INTEGER) days
     FROM qa_ncrs n JOIN ctr_subcontractors f ON f.id=?3 AND f.partner_id=n.responsible_id
     WHERE n.company_id=?1 AND n.project_id=?2 AND n.responsible_type='SUBCONTRACTOR' AND n.deleted_at IS NULL AND coalesce(n.found_on,date(n.created_at,'+330 minutes'))<=?4
       AND (n.status NOT IN ('CLOSED','CONCESSION_APPROVED') OR date(n.closed_at,'+330 minutes')>?4) ORDER BY days DESC,n.reference`,
    s.c,
    projectId,
    id,
    day,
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
// The days that the site diary has by trade go before the older day totals.
function labourDays(s, projectId, id, day) {
  const from = offset(day, -13),
    rows = s.all(
      `SELECT d.day,sum(d.workers) actual,
         (SELECT coalesce(sum(m.workers),0) FROM ctr_labour_commitments m WHERE m.subcontractor_id=d.subcontractor_id AND m.project_id=d.project_id AND m.from_on<=d.day AND m.to_on>=d.day AND m.deleted_at IS NULL) committed
       FROM ctr_labour_days d WHERE d.company_id=? AND d.project_id=? AND d.subcontractor_id=? AND d.day BETWEEN ? AND ? AND d.deleted_at IS NULL GROUP BY d.day ORDER BY d.day DESC`,
      s.c,
      projectId,
      id,
      from,
      day,
    );
  return rows.length
    ? rows.map((r) => ({ ...r, shortfall: r.actual < r.committed }))
    : null;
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
  // The register of Quality goes before the older day totals.
  const open = openInRegister(s, projectId, id, day),
    ncrs = open.length ? open : last ? JSON.parse(last.open_ncrs) : null;
  // The register of the site goes before the older day totals.
  const show = ctrOption(s, projectId, "ctr.opt.hindrance_days"),
    register = show ? hindrancesOf(s, projectId, id, day) : null;
  return {
    asOf: last?.day,
    stale: !last || last.day < offset(day, -1),
    openNcrs: ncrs?.map((item) => item.reference ?? item) ?? null,
    ncrsBySeverity: ncrs ? groupNcrs(ncrs) : [],
    safety: observations.length
      ? observations.reduce((n, x) => n + x.safety_observations, 0)
      : null,
    showHindrance: show,
    hindranceDays: register?.rows.some((h) => !h.caused)
      ? register.otherMilli / 1000
      : show
        ? last?.hindrance_days
        : null,
    hindrances: register,
    labour: labourDays(s, projectId, id, day) ?? records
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
