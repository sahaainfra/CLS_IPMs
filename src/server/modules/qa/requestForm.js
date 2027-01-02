// The form of a request, filled from the work. Opening it, or another purpose of it,
// saves nothing. What is not known stays empty and says why.
//   requestDraft   the form for a work item with its picked elements, for a planned
//                  point, for a rejected request, or for a draft of this person
//   elementStates  where each picked element is, for each of the three purposes
import {
  noRequestKinds,
  purposes,
  requestApprove,
  requestCreate,
  requestFlag,
  requestStates,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { defaultDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { getSelection } from "../site/selections.js";
import { may, nameOf } from "../site/service.js";
import { openItem } from "../site/workItems.js";
import { instant, store } from "../updates/store.js";
import { elementsAt, freeElements, linesAt, standing } from "./coverage.js";
import { earlierHolds, pointsAt, pointView } from "./itps.js";
import { checklistFor } from "./lineSettings.js";
import { optionOf } from "./options.js";
import { waitingWith } from "./papers.js";
import {
  draftOf,
  earliest,
  elementsFor,
  measuredOf,
  refsNow,
  requestPage,
  requests,
  workOf,
} from "./requests.js";
import { qaProjects, qaRecord, qaScope } from "./service.js";
const list = (value) =>
  Array.isArray(value)
    ? value
    : String(value ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
// The elements that this person picked on the drawing of the work, for its day.
function picksOf(deps, actor, q) {
  if (!q.workItemId || !q.day) return null;
  const x = getSelection(deps, { actor, query: q });
  // An element of other work has only its id there. Its name says which one it is.
  const s = store(deps, actor);
  return {
    ...x,
    elements: x.elements.map((e) => {
      const row = !e.mapped && s.find("engg_elements", e.id);
      return row
        ? { ...e, code: row.code, wbsCode: row.wbs_code, location: row.location }
        : e;
    }),
  };
}
const byName = (a, b) => a.localeCompare(b, "en", { numeric: true });
// An element of another WBS code has its own points and its own request.
const outside = (wbs, e) =>
  !!e.wbsCode && !!wbs && e.wbsCode !== wbs && !e.wbsCode.startsWith(wbs + ".");
const named = (s, table, column, value, projectId) =>
  value &&
  s.one(
    `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND ${column}=? AND deleted_at IS NULL`,
    s.c,
    projectId,
    value,
  );
// Whose work it is, as the work item or its work order says.
export const whoseWork = (g, { item, orderItem }) => ({
  own: !orderItem?.order,
  subcontractorId: orderItem?.order.subcontractor_id ?? null,
  subcontractor: orderItem
    ? (g.s.one(
        "SELECT p.name FROM ctr_subcontractors c JOIN mdm_catalog p ON p.id=c.partner_id WHERE c.company_id=? AND c.id=?",
        g.s.c,
        orderItem.order.subcontractor_id,
      )?.name ?? null)
    : null,
  workOrder: orderItem?.order.reference ?? null,
  foreman: item?.foreman_name ?? null,
  supervisor: nameOf(g.s, item?.supervisor_id),
});
// The points that a person of the site may ask for now, for a form that is opened
// without a piece of work.
export function openPoints(g) {
  const rows = g.s.all(
      `SELECT * FROM qa_planned_points WHERE company_id=? AND project_id=? AND state<>'WAIVED' AND state<>'DONE' AND kind NOT IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL
       ORDER BY planned_on IS NULL,planned_on,location,sequence`,
      g.s.c,
      g.projectId,
      JSON.stringify(noRequestKinds),
    ),
    lines = linesAt(g, rows.map((p) => p.id));
  return rows.flatMap((p) => {
    const free = freeElements(p, lines.get(p.id));
    return free.length && !earlierHolds(g, p, free).length
      ? [{ id: p.id, title: p.title, location: p.location, purpose: p.purpose, plannedOn: p.planned_on }]
      : [];
  });
}
export function requestDraft(deps, { actor, query: q = {} }) {
  let g, saved = null;
  if (q.id) {
    const found = qaRecord(deps, actor, requests, q.id, requestCreate, requestFlag);
    check(
      found.row.state === "DRAFT" && found.row.created_by === actor.userId,
      404,
      "Record not found",
    );
    saved = found.row;
    g = found;
  } else g = qaScope(deps, actor, q.projectId, requestView, requestFlag);
  const b = saved
      ? {
          ...(saved.reinspection_of_id
            ? { reinspectionOfId: saved.reinspection_of_id }
            : { pointId: saved.point_id, workItemId: saved.work_item_id ?? undefined }),
          elements: JSON.parse(saved.elements_json),
        }
      : q,
    picks = saved ? null : picksOf(deps, actor, q),
    chosen = list(b.elements ?? picks?.elements.map((e) => e.code ?? e.id)).sort(byName),
    // The code of the work decides which of the picked elements belong together.
    codes = picks?.wbsCode ?? null,
    out = (picks?.elements ?? []).filter((e) => outside(codes, e)),
    x = workOf(g, { ...b, elements: chosen.filter((e) => !out.some((o) => o.code === e)) }),
    { point, item, place, before, asked } = x,
    lines = point ? linesAt(g, [point.id]).get(point.id) : [],
    codesOfPoint = point ? elementsAt(point) : [],
    // An element with a request of its own, or that the point does not know, stays
    // out of this form and says why.
    leftOut = [
      ...out.map((e) => ({
        code: e.code,
        reason: "This element has another WBS code",
        request: null,
        // Its own form, where the ITP has a step for it.
        place:
          e.location && pointsAt(g, { location: e.location, wbsCode: e.wbsCode }).length
            ? { location: e.location, wbsCode: e.wbsCode, elements: e.code }
            : null,
      })),
      ...(before || !point
        ? []
        : asked.flatMap((code) => {
            const at = standing(point, lines, code);
            if (codesOfPoint.length && !codesOfPoint.includes(code))
              return [{ code, reason: "This element is not on the planned point", request: null }];
            return at.state === "FREE"
              ? []
              : [
                  {
                    code,
                    reason: { OPEN: "A request is open", REJECTED: "Rejected", CLEARED: "Cleared" }[at.state],
                    request: at.line && { id: at.line.id, reference: at.line.reference },
                  },
                ];
          })),
    ],
    left = asked.filter((e) => !leftOut.some((l) => l.code === e)),
    // Everything that was picked has its request: there is nothing to ask for here.
    taken = chosen.length > 0 && !before && !left.length,
    elements = point && !taken ? elementsFor(g, { ...x, asked: left }) : [],
    work = {
      projectId: g.projectId,
      wbsCode: place.wbsCode,
      activityId: place.activityId,
      locationId: place.location,
    },
    own = refsNow(g, x),
    drawings = !point
      ? []
      : shownRefs({
          ...g,
          refs: [
            ...own.map((r) => refOf(g, r)).filter(Boolean),
            ...defaultDrawingRefs({ deps, actor, ...work }).filter(
              (d) => !own.some((o) => o.drawingId === d.drawingId),
            ),
          ],
        }),
    draft = saved ?? (point && may(g, requestCreate) ? draftOf(g, point.id) : null),
    activity = named(g.s, "plan_activities", "id", place.activityId, g.projectId),
    missing = [];
  if (!place.location) missing.push("Name the place");
  if (!point) missing.push("No open planned point at this place");
  if (!place.wbsCode && !point) missing.push("The work has no WBS code");
  if (point && taken) missing.push("None of the picked elements can be asked for here");
  if (point && !point.checklist_id) missing.push("This step has no checklist");
  if (point && !drawings.length) missing.push("No drawing in use for this work");
  return {
    projectId: g.projectId,
    canRaise: may(g, requestCreate) && !!point && !taken,
    workItem: item ? { id: item.id, reference: item.reference, title: item.title } : null,
    day: picks?.day ?? null,
    ...place,
    wbsName: named(g.s, "proj_wbs", "code", place.wbsCode, g.projectId)?.name ?? null,
    activity: activity ? { id: activity.id, code: activity.code, title: activity.title } : null,
    whose: whoseWork(g, x),
    purposes: x.purposesThere,
    point: point ? pointView(g, point) : null,
    elements,
    leftOut,
    picked: chosen,
    checklist: point ? checklistFor(g, point) : null,
    drawings,
    quantities: point ? measuredOf(g, x, drawings, elements) : [],
    subcontractorId: x.orderItem?.order.subcontractor_id ?? null,
    workOrder: x.orderItem?.order.reference ?? null,
    // The number and the date come from the server when the request is sent.
    number: null,
    noticeHours: optionOf(g.s, g.projectId, "qa.opt.rfi_notice_hours"),
    photos: optionOf(g.s, g.projectId, "qa.opt.rfi_min_photos").raise,
    now: instant(deps),
    earliest: earliest(g),
    requester: { id: actor.userId, name: actor.name },
    inspectors: g.s
      .all(
        "SELECT DISTINCT u.id FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.id<>? AND u.deleted_at IS NULL ORDER BY u.name",
        g.projectId,
        g.s.c,
        actor.userId,
      )
      .map(({ id }) => g.s.person(id))
      .filter((p) => p && can(p, requestApprove, { projectId: g.projectId }))
      .map((p) => ({ id: p.userId, name: p.name })),
    before: before
      ? { id: before.id, reference: before.reference, remark: before.remark, reasonCode: before.reason_code }
      : null,
    draft: draft ? requestPage(g, draft) : null,
    // Without a piece of work the person chooses one of these.
    places: point || item || before ? [] : openPoints(g),
    missing,
  };
}
// A reference by its revision, in the form that a record keeps.
function refOf(g, { revisionId }) {
  const r = g.s.one(
    "SELECT r.id,r.revision,d.id drawing_id,d.drawing_no,d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND r.id=?",
    g.s.c,
    revisionId,
  );
  return (
    r && {
      drawingId: r.drawing_id,
      revisionId: r.id,
      drawingNo: r.drawing_no,
      revision: r.revision,
      title: r.title,
    }
  );
}
// ---------- the state of each element ----------
const words = {
  CLEARED: "Cleared",
  OPEN: "Waiting for inspection",
  REJECTED: "Rejected",
  HELD: "Waits for an earlier hold point",
  FREE: "Not asked yet",
  LATER: "Later",
  NONE: "No step in the ITP",
};
// The steps that a pour waits for, and the ones that come after it, stand apart: a
// later test holds no pour back.
function purposeState(g, all, lines, purpose, code) {
  const mine = all.filter((p) => p.purpose === purpose),
    before = mine.filter((p) => p.clears_pour),
    rows = (before.length ? before : mine).map((p) => ({ p, ...standing(p, lines.get(p.id), code) })),
    now = rows.find((r) => r.state !== "CLEARED") ?? rows.at(-1);
  if (!now) return { state: "NONE", word: words.NONE, point: null, request: null, with: [] };
  const later = !before.length,
    held =
      now.state === "FREE" && earlierHolds(g, now.p, code ? [code] : []).length > 0,
    state =
      now.state === "FREE" ? (later ? "LATER" : held ? "HELD" : "FREE") : now.state;
  return {
    state,
    word: words[state],
    title: now.p.title,
    point: now.p.id,
    clearsPour: !!now.p.clears_pour,
    request: now.line
      ? {
          id: now.line.id,
          reference: now.line.reference,
          stateWord: requestStates[now.line.request_state],
        }
      : null,
    with: now.state === "OPEN" ? waitingWith(g, requestType, now.line.id) : [],
  };
}
export function elementStates(deps, { actor, query: q = {} }) {
  qaProjects(deps, actor, null, requestView, requestFlag);
  const { item, ...work } = openItem(deps, actor, q.workItemId),
    g = qaScope(deps, actor, work.projectId, requestView, requestFlag),
    picks = getSelection(deps, { actor, query: q }),
    all = pointsAt(g, {
      location: item.location,
      wbsCode: item.wbs_code,
      activityId: item.activity_id,
    }).filter((p) => !noRequestKinds.includes(p.kind)),
    lines = linesAt(g, all.map((p) => p.id)),
    codes = picks.elements.map((e) => e.code ?? e.id).sort(byName);
  return {
    projectId: g.projectId,
    workItemId: item.id,
    reference: item.reference,
    day: picks.day,
    elements: codes,
    canRaise: may(g, requestCreate),
    // Without picks one column speaks for the whole place.
    purposes: Object.entries(purposes).map(([purpose, label]) => ({
      purpose,
      label,
      states: (codes.length ? codes : [""]).map((code) => ({
        code,
        ...purposeState(g, all, lines, purpose, code),
      })),
    })),
  };
}
export const routes = [
  ["get", "/qa/inspection-requests/draft", requestView, requestDraft],
  ["get", "/qa/inspection-requests/elements", requestView, elementStates],
];
