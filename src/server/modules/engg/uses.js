// The use log: every time a record of the ERP named a drawing, and what the
// check of the drawing said.
import { emit } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { drawingFields } from "./events.js";
export const uses = "engg_drawing_uses";
// source: { module, docType, docId, docNo }. A new record that is refused has no
// id and no number yet.
export function logUse(g, source, drawing, revision, refusal) {
  check(
    valid(source?.module) && valid(source.docType),
    422,
    "Say which record names the drawing",
  );
  const id = g.s.save(uses, {
    project_id: g.projectId,
    source_module: source.module,
    source_type: source.docType,
    source_id: source.docId ?? null,
    source_no: source.docNo ?? null,
    drawing_id: drawing.id,
    revision_id: revision.id,
    drawing_no: drawing.drawing_no,
    revision: revision.revision,
    used_at: instant(g.deps),
    used_by: g.actor.userId,
    result: refusal?.refused ? "REFUSED" : "OK",
    reason: refusal?.reason ?? null,
    words: refusal?.words ?? null,
  });
  emit(
    g.deps,
    g.actor,
    refusal?.refused ? "engg.drawing.use_refused" : "engg.drawing.used",
    {
      ...drawingFields(drawing, revision),
      projectId: g.projectId,
      useId: id,
      sourceModule: source.module,
      sourceType: source.docType,
      sourceId: source.docId ?? null,
      sourceNo: source.docNo ?? null,
      ...(refusal?.refused && { reason: refusal.reason }),
    },
  );
  return id;
}
export const refusedIn = (g, from, to) =>
  g.s.one(
    "SELECT count(*) n FROM engg_drawing_uses WHERE company_id=? AND project_id=? AND result='REFUSED' AND used_at>=? AND used_at<? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    from,
    to,
  ).n;
// ERP-084 adds the log page and the marks of a later revision here.
export const routes = [];
