// What a person picked on the drawing of a work item, for one day and shift. The
// drawing in use comes first in every answer. The planning, the measurement, the
// material request and the inspection read the same record, so nobody picks twice.
// A pick says from which version of the work and of the drawing it was made: when
// either has moved it is out of date, and the next step must ask again.
import { deskView } from "../../../shared/site.js";
import { elementList, siteKey } from "../../../shared/siteKeys.js";
import { drawingView } from "../../../shared/engg.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, drawings, inUse, revisions } from "../engg/service.js";
import { atomic, offset } from "../updates/store.js";
import { may, offlineFacts, sameVersion } from "./service.js";
import { openItem } from "./workItems.js";
const table = "site_selections";
// The list of the elements of a drawing, with their WBS code, count and measured
// lines, comes from the module that has it (ERP-092, 377, 464). Until one is
// there an element is only a name, and the answer says so.
let source = null;
export function registerElementSource(fn) {
  check(typeof fn === "function" && !source, 409, "One source of elements");
  source = fn;
  return () => (source = null);
}
// The drawings of a work item, each with the revision the site must use now. A
// drawing that this person may not open is named and has no file.
function drawingsOf(g, item) {
  return JSON.parse(item.drawing_refs_json).map((ref) => {
    if (!may(g, drawingView))
      return { drawingId: ref.drawingId, restricted: true };
    const drawing = g.s.find(drawings, ref.drawingId),
      used = g.s.find(revisions, ref.revisionId),
      now =
        used && inUse(used)
          ? used
          : g.s
              .all(
                "SELECT * FROM engg_drawing_revisions WHERE company_id=? AND drawing_id=? AND deleted_at IS NULL ORDER BY sequence DESC",
                g.s.c,
                ref.drawingId,
              )
              .find(inUse);
    return {
      drawingId: ref.drawingId,
      drawingNo: drawing?.drawing_no ?? ref.drawingNo,
      title: drawing?.title ?? ref.title,
      plannedRevision: ref.revision,
      revisionId: now?.id ?? null,
      revision: now?.revision ?? null,
      status: now ? "In use" : "No drawing in use",
      // The revision that the work was given with is not the one in use.
      changed: now?.id !== ref.revisionId,
      fileId: now?.file_id ?? null,
    };
  });
}
const usedNow = (list) =>
  list.filter((d) => !d.restricted).map((d) => d.revisionId);
const find = (g, itemId, day, shift) =>
  g.s.one(
    "SELECT * FROM site_selections WHERE company_id=? AND user_id=? AND work_item_id=? AND day=? AND shift=? AND deleted_at IS NULL",
    g.s.c,
    g.actor.userId,
    itemId,
    day,
    shift,
  );
function answer(g, item, day, shift) {
  const row = find(g, item.id, day, shift),
    list = drawingsOf(g, item),
    picked = row ? JSON.parse(row.elements_json) : [],
    known =
      source?.(g, { item, drawings: list, day, elements: picked }) ?? null,
    missing = [],
    stale = [];
  if (!list.length) missing.push("This work has no drawing");
  if (list.some((d) => !d.restricted && !d.revisionId))
    missing.push("No revision of the drawing is in use");
  if (list.some((d) => d.restricted))
    missing.push("You may not open the drawing of this work");
  if (!known) missing.push("The elements of this drawing are not listed yet");
  if (row) {
    if (row.item_version !== item.version) stale.push("The work item changed");
    if (row.drawings_json !== JSON.stringify(usedNow(list)))
      stale.push("The drawing changed");
  }
  return {
    key: siteKey({
      companyId: g.s.c,
      userId: g.actor.userId,
      projectId: g.projectId,
      workItemId: item.id,
      day,
      shift,
      activityId: item.activity_id,
      elements: picked,
    }),
    id: row?.id ?? null,
    version: row?.version ?? 0,
    projectId: g.projectId,
    workItemId: item.id,
    itemVersion: item.version,
    reference: item.reference,
    title: item.title,
    activityId: item.activity_id,
    wbsCode: item.wbs_code,
    location: item.location,
    day,
    shift,
    drawings: list,
    elements: picked.map((id) => ({
      id,
      ...(known?.find((e) => e.id === id) ?? { mapped: false }),
    })),
    // An answer with something missing or stale may be shown, and may not be sent
    // on to a request, a measurement or an inspection.
    missing,
    stale,
    ready: !!picked.length && !missing.length && !stale.length,
  };
}
// The day and shift that a call speaks of: the day of the work item, or today.
function place(g, item, q) {
  const day = dayOf(q?.day, "Check the date") ?? item.day ?? g.day,
    shift = q?.shift ?? "DAY";
  check(["DAY", "NIGHT"].includes(shift), 422, "Choose the shift");
  check(day <= offset(g.day, 366), 422, "Check the date");
  return [day, shift];
}
export function getSelection(deps, { actor, query }) {
  const { item, ...g } = openItem(deps, actor, query?.workItemId);
  return answer(g, item, ...place(g, item, query));
}
// Saves the picks. An empty list clears them. A repeated element counts once.
export function putSelection(deps, { actor, body: b }) {
  const { item, ...g } = openItem(deps, actor, b?.workItemId),
    [day, shift] = place(g, item, b),
    given = listOf(b.elements, "Check the elements", 500);
  check(
    given.every((e) =>
      /^[\p{L}\p{N}][\p{L}\p{N} ._/:-]{0,63}$/u.test(
        String((typeof e === "object" && e ? e.id : e) ?? ""),
      ),
    ),
    422,
    "Check the elements",
  );
  check(!b.projectId || b.projectId === g.projectId, 404, "Record not found");
  const elements = elementList(given),
    row = find(g, item.id, day, shift),
    list = drawingsOf(g, item);
  sameVersion({ version: row?.version ?? 0 }, b, () =>
    answer(g, item, day, shift),
  );
  // Picked on a drawing that is not in use any more: the person must see the new
  // one first. A clearing needs no drawing.
  check(
    !elements.length || !b.revisionId || usedNow(list).includes(b.revisionId),
    409,
    "The drawing changed. Open the new revision and pick again.",
  );
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        ...(!row && {
          project_id: g.projectId,
          user_id: actor.userId,
          work_item_id: item.id,
          day,
          shift,
        }),
        activity_id: item.activity_id,
        elements_json: JSON.stringify(elements),
        item_version: item.version,
        drawings_json: JSON.stringify(usedNow(list)),
        ...offlineFacts(g, b.offline),
      },
      row,
    );
    return answer(g, item, day, shift);
  });
}
export const routes = [
  ["get", "/site/selection", deskView, getSelection],
  ["put", "/site/selection", deskView, putSelection],
];
