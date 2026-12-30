// What Drawings tells site work, quality, safety, planning and its own parts.
// Every event is emitted inside the save that it belongs to.
import { defineEvent } from "../../platform/events/index.js";
const drawing = ["projectId", "drawingId", "revisionId", "drawingNo", "revision"];
const events = {
  // Approved for construction. With the release by the Project Manager switched
  // on it is not visible at the site yet. supersedes: the revisions it replaces.
  "revision.issued": [...drawing, "issuedAt", "supersedes"],
  // constraintIds: the constraints of the look-ahead that waited for it.
  "revision.released": [
    ...drawing,
    "scope",
    "wbsCodes",
    "supersedes",
    "releasedAt",
    "constraintIds",
  ],
  "revision.superseded": [...drawing, "byRevisionId", "byRevision", "at"],
  // Nobody may use it from now on, and no other revision takes its place.
  "revision.withdrawn": [...drawing, "reason", "at"],
  "copy.acknowledged": [...drawing, "copyId", "holderId", "holderName", "at"],
  "drawing.used": [
    ...drawing,
    "useId",
    "sourceModule",
    "sourceType",
    "sourceId",
    "sourceNo",
  ],
  "drawing.use_refused": [
    ...drawing,
    "useId",
    "sourceModule",
    "sourceType",
    "sourceId",
    "sourceNo",
    "reason",
  ],
  // An open record names a revision that was just replaced.
  "drawing.use_superseded": [
    ...drawing,
    "byRevisionId",
    "byRevision",
    "useId",
    "sourceModule",
    "sourceType",
    "sourceId",
    "sourceNo",
  ],
  // changeRevisionId: the revision that carries the answer, or null when the
  // answer changes no drawing.
  "tq.closed": ["projectId", "docId", "docNo", "changeRevisionId"],
  "dsp.stage_changed": [
    "projectId",
    "docId",
    "docNo",
    "stage",
    "cycle",
    "on",
    "responseCode",
  ],
};
for (const [name, fields] of Object.entries(events))
  defineEvent("engg." + name, { module: "engg", fields });
// The part of a payload that names the drawing.
export const drawingFields = (d, r) => ({
  projectId: d.project_id,
  drawingId: d.id,
  revisionId: r.id,
  drawingNo: d.drawing_no,
  revision: r.revision,
});
