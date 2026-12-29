// The one check of a drawing that a record names. Every module that keeps
// drawing references calls checkDrawingRefs inside its own save.
import { can } from "../../platform/authz/index.js";
import { drawingView } from "../../../shared/engg.js";
import { fullDate } from "../../../shared/longDate.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { optionOf } from "./options.js";
import { drawings, inUse, isReleased, revisions } from "./service.js";
import { logUse } from "./uses.js";
// Why a revision may not be used for the work of a project, or null. Only a
// released revision that is issued for construction may be used.
export function useCheck(s, projectId, drawing, revision) {
  const name = drawing.drawing_no + " Rev " + revision.revision,
    no = (reason, words) => ({ reason, words });
  if (drawing.project_id !== projectId)
    return no("OTHER_PROJECT", name + " is a drawing of another project");
  if (revision.state === "WITHDRAWN")
    return no(
      "WITHDRAWN",
      name + " was withdrawn on " + fullDate(revision.withdrawn_at),
    );
  if (revision.superseded_at) {
    const next = s.find(revisions, revision.superseded_by_id);
    return no(
      "SUPERSEDED",
      `${name} is superseded by Rev ${next?.revision ?? "—"} (${fullDate(revision.superseded_at)})`,
    );
  }
  if (inUse(revision)) return null;
  return revision.status_code === "IFC" &&
    revision.state === "APPROVED" &&
    !isReleased(revision)
    ? no("NOT_ISSUED", name + " is not released to the site")
    : no("NOT_IFC", name + " is not issued for construction");
}
// refs: [{ drawingId, revisionId }]. Answers the references as they are kept in
// the record of the other module. A refused one is written to the log and stops
// the save with 422; the log row must outlive that, so it is written again after
// the save of the caller is undone (see `refused` on the error).
export function checkDrawingRefs({ deps, actor, projectId, refs, source }) {
  check(Array.isArray(refs) && refs.length <= 50, 422, "Choose the drawings");
  const s = store(deps, actor),
    g = { deps, actor, s, projectId },
    block = optionOf(s, projectId, "engg.opt.block_superseded"),
    out = [],
    refused = [];
  refs.forEach((ref, n) => {
    const revision = valid(ref?.revisionId) && s.find(revisions, ref.revisionId),
      drawing = revision && s.find(drawings, revision.drawing_id);
    check(
      drawing && (!ref.drawingId || ref.drawingId === drawing.id),
      422,
      "Choose a drawing from the register",
    );
    // A drawing of a project that this person may not open does not exist here.
    check(
      drawing.project_id === projectId ||
        can(actor, drawingView, { projectId: drawing.project_id }),
      422,
      "Choose a drawing from the register",
    );
    const stop = useCheck(s, projectId, drawing, revision);
    if (stop && block) refused.push({ n, drawing, revision, ...stop });
    out.push({
      drawingId: drawing.id,
      revisionId: revision.id,
      drawingNo: drawing.drawing_no,
      revision: revision.revision,
      title: drawing.title,
      ...(stop && !block && { warning: stop.words }),
    });
    if (!refused.length)
      logUse(g, source, drawing, revision, stop && { ...stop, refused: false });
  });
  if (refused.length)
    throw Object.assign(Error(refused[0].words), {
      status: 422,
      fieldErrors: Object.fromEntries(
        refused.map((x) => ["drawingRefs." + x.n, x.words]),
      ),
      // Called outside the transaction that this error rolls back.
      afterRollback: () =>
        refused.map((x) =>
          logUse(g, source, x.drawing, x.revision, { ...x, refused: true }),
        ),
    });
  return out;
}
// ERP-084 adds the pick list, the drawings of a WBS code and their block on the
// papers here.
export const routes = [];
