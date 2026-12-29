// The one door for every module whose records name drawings:
//   attachDrawingRefs   on create and on every change of a record that has a WBS
//                       code, an activity or a place: the drawings of that work
//                       come by themselves, then everything is checked
//   checkDrawingRefs    the check alone, for a record without a place in the work
//   defaultDrawingRefs  the drawings of a piece of work, before anything is saved
//   shownRefs           the references of a saved record with their state today
//   drawingRefsBlock    the same for a paper, with a code that opens each file
//   registerDrawingUseSource (uses.js)  says which records of a type are open
// The record keeps the answer of the first two in its own drawing_refs_json.
import { can } from "../../platform/authz/index.js";
import { drawingPick, drawingView, usesFlag } from "../../../shared/engg.js";
import { fullDate } from "../../../shared/longDate.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { releasedFor } from "./issue.js";
import { optionOf } from "./options.js";
import {
  defaultDrawingRefs,
  defaultList,
  openFile,
  pickList,
  refStates,
  stateList,
} from "./refLookup.js";
import {
  drawings,
  inUse,
  isReleased,
  listOf,
  revisions,
  textOf,
} from "./service.js";
import { finishTasks, logUse } from "./uses.js";
export { defaultDrawingRefs, refStates, shownRefs } from "./refLookup.js";
export { drawingRefsBlock } from "./refsPrint.js";
export { registerDrawingUseSource } from "./uses.js";
// With the flag off a module keeps the way it had before.
export const pickerOn = (deps, actor) =>
  isEnabled(deps.db, usesFlag, deps.config.mode, actor.companyId);
// Why a revision may not be used for the work of a project, or null. Only a
// released revision that is issued for construction may be used. With a WBS code
// it must be released for that work.
export function useCheck(s, projectId, drawing, revision, wbsCode = null) {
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
  if (inUse(revision))
    return !wbsCode || releasedFor({ s }, revision, [wbsCode])
      ? null
      : no("NOT_ISSUED", name + " is not released for " + wbsCode);
  return revision.status_code === "IFC" &&
    revision.state === "APPROVED" &&
    !isReleased(revision)
    ? no("NOT_ISSUED", name + " is not released to the site")
    : no("NOT_IFC", name + " is not issued for construction");
}
// refs: [{ drawingId, revisionId }]. source: { module, docType, docId, docNo } of
// the record, with fresh: true while it is being created. wbsCode: the work, so
// that a drawing released to other work only is refused.
// Answers the references as they are kept in the record of the other module. A refused one is written to the log and stops
// the save with 422; the log row must outlive that, so it is written again after
// the save of the caller is undone (see `refused` on the error).
export function checkDrawingRefs({
  deps,
  actor,
  projectId,
  refs,
  source,
  wbsCode = null,
}) {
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
    // The same revision twice is one reference.
    if (out.some((x) => x.revisionId === revision.id)) return;
    const stop = useCheck(s, projectId, drawing, revision, wbsCode);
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
  finishTasks(g, source, out.filter((x) => !x.warning).map((x) => x.drawingId));
  return out;
}
// ---------- the drawings of a record ----------
const removals = "engg_ref_removals";
const removed = (s, source) =>
  s.all(
    "SELECT * FROM engg_ref_removals WHERE company_id=? AND source_module=? AND source_type=? AND source_id=? AND source_part=? AND deleted_at IS NULL",
    s.c,
    source.module,
    source.docType,
    source.docId,
    source.part ?? "",
  );
// The drawings that a person took off a record, with the reason.
export const removedRefs = ({ deps, actor, source }) =>
  removed(store(deps, actor), source).map((x) => ({
    drawingId: x.drawing_id,
    reason: x.reason,
  }));
// Called inside the save of a record, after the record has its id.
//   work    { wbsCode, activityId, locationId } of the record
//   refs    what the person sent: [{ drawingId, revisionId }], or nothing
//   removed [{ drawingId, reason }]: drawings of the work that do not belong here
//   source  { module, docType, docId, docNo, fresh, part }: fresh is true while
//           the record is being created, part tells its lines apart
// A drawing of the work that is neither sent nor removed is attached. A removal
// stays until the person picks that drawing again.
export function attachDrawingRefs({
  deps,
  actor,
  projectId,
  work,
  refs,
  removed: taken,
  source,
}) {
  check(valid(source?.docId), 422, "Say which record names the drawing");
  const s = store(deps, actor),
    sent = listOf(refs ?? undefined, "Choose the drawings", 50),
    named = new Set(
      sent.map(
        (x) =>
          x?.drawingId ??
          (valid(x?.revisionId) && s.find(revisions, x.revisionId)?.drawing_id),
      ),
    ),
    old = removed(s, source);
  for (const x of listOf(taken ?? undefined, "Choose the drawings", 50)) {
    const drawing = valid(x?.drawingId) && s.find(drawings, x.drawingId);
    check(
      drawing?.project_id === projectId,
      422,
      "Choose a drawing from the register",
    );
    const reason = textOf(x.reason, "The reason is too long", { most: 300 }),
      before = old.find((o) => o.drawing_id === drawing.id);
    check(
      reason?.length >= 5,
      422,
      "Give a reason for removing " + drawing.drawing_no,
    );
    if (named.has(drawing.id) || before?.reason === reason) continue;
    const id = s.save(
      removals,
      before
        ? { reason }
        : {
            project_id: projectId,
            source_module: source.module,
            source_type: source.docType,
            source_id: source.docId,
            source_part: source.part ?? "",
            drawing_id: drawing.id,
            reason,
          },
      before,
    );
    if (!before) old.push(s.find(removals, id));
  }
  for (const x of old.filter((o) => named.has(o.drawing_id)))
    s.save(removals, { deleted_at: instant(deps) }, x);
  const gone = new Set(
    old.map((x) => x.drawing_id).filter((id) => !named.has(id)),
  );
  finishTasks({ s }, source, [...gone]);
  return checkDrawingRefs({
    deps,
    actor,
    projectId,
    wbsCode: work.wbsCode,
    source,
    refs: [
      ...sent,
      ...defaultDrawingRefs({ deps, actor, projectId, ...work }).filter(
        (x) => !named.has(x.drawingId) && !gone.has(x.drawingId),
      ),
    ],
  });
}
export const routes = [
  ["get", "/engg/drawing-refs", drawingPick, pickList],
  ["get", "/engg/drawing-refs/defaults", drawingPick, defaultList],
  ["get", "/engg/drawing-refs/state", drawingPick, stateList],
  ["get", "/engg/drawing-refs/:id/file", drawingView, openFile],
];
