// What the inspections say to the other modules.
//   Planning: whether the concrete of an element is cleared for the pour. Every step
//     that the ITP puts before the pour must be cleared at this element, for the
//     drawing revision in use. No step, or anything unclear, means not cleared. The
//     pour card and its release come on top of this (ERP-105).
//   Measurement: work of a place whose hold points are open does not count yet, when
//     the project has switched that on.
import {
  cardKinds,
  pointKinds,
  purposes,
  requestFlag,
  requestStates,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { isEnabled } from "../core/flags.js";
import { registerWorkHold } from "../core/workHolds.js";
import { registerClearanceSource } from "../site/needs.js";
import { may } from "../site/service.js";
import { elementsAt, linesAt, standing } from "./coverage.js";
import { pointsAt } from "./itps.js";
import { optionOf } from "./options.js";
import { waitingWith } from "./papers.js";
import { requestLink } from "./requests.js";
import { placeKey } from "./service.js";
const on = (g) =>
  isEnabled(g.deps.db, requestFlag, g.deps.config.mode, g.actor.companyId);
export function elementClearance(g, { item, lines }) {
  if (!lines.length || !on(g)) return new Map();
  const steps = pointsAt(g, {
      location: item.location,
      wbsCode: item.wbs_code,
      activityId: item.activity_id,
    }).filter((p) => p.clears_pour && !cardKinds.includes(p.kind)),
    asked = linesAt(g, steps.map((p) => p.id)),
    sees = may(g, requestView);
  return new Map(
    lines.map((l) => {
      const no = (reason, line = null, more = {}) => [
        l.key,
        {
          cleared: false,
          word: "Not cleared",
          reason,
          responsible: null,
          link: line && sees ? requestLink(line.id, g.projectId) : null,
          ...more,
        },
      ];
      if (!steps.length) return no("No approved ITP step at this place");
      for (const p of steps) {
        const { state, line } = standing(p, asked.get(p.id), l.elementCode),
          name = p.purpose ? purposes[p.purpose] : pointKinds[p.kind];
        if (state === "CLEARED" && line) {
          const seen = JSON.parse(line.drawing_refs_json);
          if (!seen.some((d) => d.revisionId === l.revisionId))
            return no("Inspected on another revision of the drawing", line, { step: name });
        } else if (state !== "CLEARED")
          return no(line ? requestStates[line.request_state] : "Not asked yet", line, {
            step: name,
            reference: line?.reference ?? null,
            // A rejected element waits for its NCR, the others of the request do not.
            ...(line?.ncr && { ncr: line.ncr }),
            responsible: line
              ? line.ncr || waitingWith(g, requestType, line.id).join(", ") || null
              : null,
          });
      }
      return [
        l.key,
        { cleared: true, word: "Cleared", reason: "Every step before the pour is cleared", responsible: null, link: null },
      ];
    }),
  );
}
export const dropClearance = registerClearanceSource(elementClearance);
const word = "Waiting for RFI",
  poured = "Waiting for the pour";
const cubic = (unit) => /^(m3|m³|cum|cu\.?m)$/i.test(unit ?? "");
// "Lakeview · Tower B, slab 14": a sheet may put the site before the place.
const isHere = (r, x) => {
  const key = placeKey(r.location ?? "");
  return (
    x.wbs_code === r.wbsCode &&
    (key === x.location_key || key.endsWith(" " + x.location_key)) &&
    (!x.activity_id || !r.activityId || x.activity_id === r.activityId)
  );
};
// The hold points at the WBS code and the place of each row, and where they stand.
// rows: [{ id, wbsCode, activityId, location, elements, drawings }]. elements are codes
// that were measured: then only their own clearance counts. drawings are references
// { drawingId, revisionId }: an inspection of another revision clears nothing.
// Answers a Map by id: { open, reason, cleared }. A row without a hold point is not in
// it. A row does not say which step it is about, so nothing is guessed in its favour.
export function holdPointsAt(g, rows) {
  const out = new Map(),
    points = g.s.all(
      `SELECT p.*,r.reference FROM qa_planned_points p LEFT JOIN qa_inspection_requests r ON r.id=p.request_id
       WHERE p.company_id=? AND p.project_id=? AND p.point_type='HOLD' AND p.kind NOT IN (SELECT value FROM json_each(?))
         AND p.wbs_code IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY p.sequence`,
      g.s.c,
      g.projectId,
      JSON.stringify(cardKinds),
      JSON.stringify([...new Set(rows.map((r) => r.wbsCode).filter(Boolean))]),
    );
  if (!points.length) return out;
  const asked = linesAt(g, points.map((p) => p.id));
  for (const r of rows) {
    const mine = points.filter(
        (x) =>
          isHere(r, x) &&
          (!r.elements?.length ||
            !elementsAt(x).length ||
            elementsAt(x).some((e) => r.elements.includes(e))),
      ),
      cleared = [];
    let open = null,
      reason = null;
    for (const p of mine) {
      const named = elementsAt(p),
        all = (r.elements ?? []).filter((e) => !named.length || named.includes(e));
      for (const e of all.length ? all : [""]) {
        const { state, line } = standing(p, asked.get(p.id), e),
          seen = line ? JSON.parse(line.drawing_refs_json) : [],
          other = (r.drawings ?? []).some((d) => {
            const same = seen.filter((x) => x.drawingId === d.drawingId);
            return same.length && !same.some((x) => x.revisionId === d.revisionId);
          });
        if (state === "CLEARED" && !other) {
          if (line && !cleared.some((c) => c.id === line.id))
            cleared.push({ id: line.id, reference: line.reference });
        } else if (!open) {
          open = { ...p, line, element: e };
          reason =
            state === "CLEARED"
              ? "Inspected on another revision of the drawing"
              : line
                ? requestStates[line.request_state]
                : "Not asked yet";
        }
      }
    }
    if (mine.length) out.set(r.id, { open, reason, cleared });
  }
  return out;
}
// A row waits for every hold point of its WBS code and place that is not cleared.
registerWorkHold((g, rows) => {
  if (!on(g) || !optionOf(g.s, g.projectId, "qa.opt.measure_needs_rfi")) return new Map();
  const at = holdPointsAt(g, rows),
    // The concrete of a place counts once its pour card says that it is poured.
    pours = g.s
      .all(
        "SELECT id,reference,location,wbs_code,activity_id FROM qa_pour_cards WHERE company_id=? AND project_id=? AND state<>'POURED' AND wbs_code IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY planned_at",
        g.s.c,
        g.projectId,
        JSON.stringify([...new Set(rows.map((r) => r.wbsCode))]),
      )
      .map((c) => ({ ...c, location_key: placeKey(c.location) })),
    out = new Map();
  for (const r of rows) {
    const p = at.get(r.id)?.open,
      card = !p && cubic(r.unit) && pours.find((c) => isHere(r, c));
    if (p)
      out.set(r.id, {
        word,
        reason: p.title,
        reference: p.state === "REQUESTED" ? p.reference : null,
        requestId: p.state === "REQUESTED" ? p.request_id : null,
      });
    else if (card)
      out.set(r.id, { word: poured, reason: card.reference, reference: null, requestId: null });
  }
  return out;
});
