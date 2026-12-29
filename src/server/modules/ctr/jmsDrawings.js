// The drawings of a measurement sheet: each line keeps its own.
import {
  attachDrawingRefs,
  pickerOn,
  registerDrawingUseSource,
  removedRefs,
  shownRefs,
} from "../engg/drawingRefs.js";
import { inUseSql } from "../engg/service.js";
export { pickerOn };
const sheet = { module: "ctr", docType: "CTR_JMS" };
// Until it is approved a sheet can still be put right.
export const openSheet = (m) => !["APPROVED", "BILLED"].includes(m.state);
export const refsOf = (lines) =>
  lines.flatMap((l) => JSON.parse(l.drawing_refs_json ?? "[]"));
registerDrawingUseSource(
  sheet.module,
  sheet.docType,
  ({ s, docId }) => {
    const m = s.find("ctr_measurements", docId);
    return (
      !!m &&
      openSheet(m) && {
        makerId: m.created_by,
        revisionIds: refsOf(
          s.all(
            "SELECT drawing_refs_json FROM ctr_measurement_lines WHERE company_id=? AND measurement_id=? AND deleted_at IS NULL",
            s.c,
            docId,
          ),
        ).map((x) => x.revisionId),
      }
    );
  },
  {
    name: "Measurement sheet",
    link: ({ docId, projectId }) =>
      "/ctr/measurements?id=" + docId + "&project=" + projectId,
  },
);
// The drawings in one line of words, each once: "LVR-STR-TB-112 Rev C".
export const drawingWords = (refs) =>
  [...new Set(refs.map((x) => x.drawingNo + " Rev " + x.revision))].join(", ");
// "Lakeview · Tower B · Slab 13" without the site, which is no place in the work.
const insideSite = (location) => location.split(" · ").slice(1).join(" · ");
// The drawings of a line come by themselves from its WBS code, activity and
// place. The person may take one off with a reason, or add another.
export const attachToLine = ({ deps, actor, m, line, input = {}, fresh = false }) =>
  attachDrawingRefs({
    deps,
    actor,
    projectId: m.project_id,
    work: {
      wbsCode: line.wbs_code,
      activityId: line.activity_id,
      locationId: insideSite(line.location),
    },
    refs: input.drawingRefs,
    removed: input.drawingsRemoved,
    source: {
      ...sheet,
      docId: m.id,
      docNo: m.reference,
      fresh,
      part: line.work_order_item_id,
    },
  });
// A line for its page: the drawings with their state, and while the sheet is
// being written also those that were taken off.
export function lineDrawings(g, l, writing) {
  const common = { deps: g.deps, actor: g.actor };
  return {
    drawingRefs: shownRefs({
      ...common,
      projectId: g.projectId,
      refs: refsOf([l]),
    }),
    ...(writing && {
      drawingsRemoved: removedRefs({
        ...common,
        source: { ...sheet, docId: l.measurement_id, part: l.work_order_item_id },
      }),
    }),
  };
}
// A sheet needs a drawing as soon as the project has one that may be used.
export const needsDrawing = (g) =>
  !!g.s.one(
    `SELECT 1 FROM engg_drawing_revisions r WHERE r.company_id=? AND r.project_id=? AND ${inUseSql} LIMIT 1`,
    g.s.c,
    g.projectId,
  );
