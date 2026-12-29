// What a project had before this register: revisions that were issued on paper.
// The register import and the demo bring them in. They were approved outside, so
// no approval is made up for them.
import { drawingImport, registerFlag as flag } from "../../../shared/engg.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import {
  dayOf,
  drawings,
  recordScope,
  revisions,
  revisionsOf,
  textOf,
} from "./service.js";
// An earlier revision may have no date of issue on record. It then shows none.
export function recordEarlier(deps, actor, b) {
  const { row: drawing, ...g } = recordScope(
      deps,
      actor,
      drawings,
      b?.drawingId,
      drawingImport,
      flag,
    ),
    all = revisionsOf(g, drawing.id),
    revision = textOf(b.revision, "Check the revision", {
      needed: true,
      most: 10,
    }).toUpperCase(),
    day = dayOf(b.issuedOn, "Check the date", { latest: g.day }),
    at = day && day + "T06:30:00.000Z";
  check(!all.length, 409, "Earlier revisions come before the first one here");
  return atomic(deps.db, () => {
    const id = g.s.save(revisions, {
      project_id: g.projectId,
      drawing_id: drawing.id,
      revision,
      sequence: 0,
      status_code: "IFC",
      state: "APPROVED",
      source: "EARLIER",
      note: textOf(b.note, "The note is too long", { most: 500 }),
      issued_at: at,
      released_at: at,
    });
    g.s.save(drawings, { current_revision_id: id }, drawing);
    return id;
  });
}
