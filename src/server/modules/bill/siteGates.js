// What Quality and Safety know of a line of the client bill: the inspection of its
// place, an open NCR on it, and high-risk work that was stopped for want of a permit.
// It reads their own rules and keeps none of its own.
import { ncrStates, requestView } from "../../../shared/qa.js";
import { permitCodes } from "../../../shared/hse.js";
import { holdPointsAt } from "../qa/clearance.js";
import { requestLink } from "../qa/requests.js";
import { openNcrs, samePlace } from "../site/measureChecks.js";
import { registerGate } from "./gates.js";
import { entriesOfLine, sourcesOf } from "./lineGates.js";
import { may } from "./service.js";
// Where the work of a line stands: the rows of the site, or the entry itself, or the
// name of a stage that has no record yet ("Piles P8").
export function spotsOf(g, line) {
  const of = (r) => ({
      id: r.id,
      workItemId: r.work_item_id ?? null,
      wbsCode: r.wbs_code,
      activityId: r.activity_id ?? null,
      location: r.location,
      day: r.day,
      elements: JSON.parse(r.elements_json ?? "[]").map((e) => e.code ?? e.id),
      drawings: JSON.parse(r.drawing_refs_json ?? "[]"),
    }),
    entries = entriesOfLine(g, line),
    rows = [...(line.rows ?? []), ...sourcesOf(g, entries.map((e) => e.id))],
    without = entries.filter((e) => !rows.some((r) => r.entry_id === e.id));
  return [
    ...rows.map(of),
    ...without
      .filter((e) => e.place || e.wbs_code)
      .map((e) => of({ ...e, location: e.place ?? "", day: e.measured_on })),
    ...(line.stage && !entries.length
      ? [of({ id: line.stage.id, wbs_code: line.stage.wbs, location: line.stage.name })]
      : []),
  ];
}
const nothing = { word: "NOT_CHECKED", reason: "The entry names no place" };
registerGate("RFI", (g, line) => {
  const spots = spotsOf(g, line).filter((x) => x.wbsCode);
  if (!spots.length) return nothing;
  const points = [...holdPointsAt(g, spots).values()],
    link = (id) => (id && may(g, requestView) ? requestLink(id, g.projectId) : null),
    held = points.find((x) => x.open);
  if (held) {
    const { open: p, reason } = held;
    return {
      id: p.line?.id ?? p.id,
      no: p.line?.reference ?? null,
      reason: p.title + (p.element ? " · " + p.element : ""),
      state: reason,
      link: link(p.line?.id),
    };
  }
  const last = points.flatMap((x) => x.cleared).at(-1);
  return points.length
    ? { word: "ELIGIBLE", id: last?.id ?? null, no: last?.reference ?? null, link: link(last?.id) }
    : { word: "NOT_NEEDED", reason: "No inspection is planned at this place" };
});
registerGate("NCR", (g, line) => {
  const spots = spotsOf(g, line);
  if (!spots.length) return nothing;
  const find = openNcrs(g.s, [g.projectId]);
  for (const x of spots) {
    const [n] = x.wbsCode
      ? find({
          project_id: g.projectId,
          activity_id: x.activityId,
          wbs_code: x.wbsCode,
          location: x.location,
        })
      : byPlace(g, x.location);
    if (n)
      return {
        id: n.id,
        no: n.reference,
        reason: n.location,
        state: n.status === "OPEN" ? "Not closed yet" : (ncrStates[n.status] ?? n.status),
      };
  }
  return null;
});
// A stage without a WBS code has its name only: "Pier P6".
const byPlace = (g, place) =>
  g.s
    .all(
      "SELECT id,reference,location,status FROM qa_ncrs WHERE company_id=? AND project_id=? AND status NOT IN ('CLOSED','CONCESSION_APPROVED') AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
    )
    .filter((n) => samePlace(n.location, place));
// Work that the hard gate of Safety stopped, and that was measured on a day without
// that permit all the same. A permit that was closed after the work counts for its days.
registerGate("PERMIT", (g, line) => {
  const spots = spotsOf(g, line).filter((x) => x.workItemId && x.day);
  if (!spots.length) return { word: "NOT_NEEDED" };
  for (const x of spots) {
    const stop = g.s.one(
      `SELECT l.permit_type,l.day FROM hse_gate_log l WHERE l.company_id=? AND l.project_id=? AND l.gate='WORK' AND l.work_item_id=? AND l.permit_type IS NOT NULL AND l.day<=? AND l.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM hse_permits p WHERE p.company_id=l.company_id AND p.project_id=l.project_id AND p.type_code=l.permit_type AND p.state IN ('APPROVED','SUSPENDED','HANDED_BACK','CLOSED')
           AND (p.work_item_id=l.work_item_id OR p.location=l.location) AND date(p.valid_from,'+330 minutes')<=? AND date(p.valid_to,'+330 minutes')>=? AND p.deleted_at IS NULL) LIMIT 1`,
      g.s.c,
      g.projectId,
      x.workItemId,
      x.day,
      x.day,
      x.day,
    );
    if (stop)
      return {
        id: x.workItemId,
        no: null,
        reason: "Measured without a permit: " + (permitCodes[stop.permit_type] ?? stop.permit_type),
      };
  }
  return { word: "NOT_NEEDED" };
});
