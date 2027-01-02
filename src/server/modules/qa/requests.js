// Requests for Inspection (RFI): how one is filled from the work, raised, and asked
// again after a rejection. The number and the date come from the server when the
// request is issued.
//   raiseRequest  the one door: the work desk, the RFI list and the phone's queue
//   saveDraft     what a person entered and has not sent. It has no number.
// The inspection and its decision are in inspections.js and inspect.js.
import {
  noRequestKinds,
  clearedStates,
  purposes,
  raiseFromDesk,
  requestApprove,
  requestCreate,
  requestFlag,
  requestStates,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { attachDrawingRefs, refStates, shownRefs } from "../engg/drawingRefs.js";
import { textOf } from "../engg/service.js";
import {
  activityOf,
  may,
  nameOf,
  offlineFacts,
  orderItemOf,
  personOf,
  photosOf,
  sameVersion,
  wbsOf,
} from "../site/service.js";
import { elementsOf as registered, linesOf as quantityLines } from "../site/needs.js";
import { openItem } from "../site/workItems.js";
import { atomic, instant } from "../updates/store.js";
import { randomUUID } from "node:crypto";
import { tell } from "./events.js";
import { elementsAt, freeElements, linesAt, partOf, standing } from "./coverage.js";
import { earlierHolds, inspectionPurposes, points, pointsAt } from "./itps.js";
import { rulesOf } from "./contractRules.js";
import { checklistFor } from "./lineSettings.js";
import { methodStop } from "./methodStatements.js";
import { optionOf } from "./options.js";
import { qaPaper, sendForApproval, waitingWith } from "./papers.js";
import {
  budgetLineOf,
  elementsOf,
  indiaDay,
  linkPhotos,
  momentOf,
  nextNumber,
  placeKey,
  qaProjects,
  qaRecord,
  qaScope,
} from "./service.js";
export const requests = "qa_inspection_requests",
  lines = "qa_request_lines",
  quantities = "qa_request_quantities";
// The day of the business. Every project of the company is in this zone.
export const zone = "Asia/Kolkata";
const minute = 60000,
  option = (g, key) => optionOf(g.s, g.projectId, "qa.opt." + key);
export const linesOf = (g, id) =>
  g.s.all(
    "SELECT * FROM qa_request_lines WHERE company_id=? AND request_id=? AND deleted_at IS NULL ORDER BY element",
    g.s.c,
    id,
  );
// ---------- what a request is about ----------
// A refusal that belongs to one field of the form.
const field = (name, ok, words) => {
  if (!ok)
    throw Object.assign(Error(words), { status: 422, fieldErrors: { [name]: words } });
};
// The work item, the failed request, or the place that the person named, and the
// planned point there. Of several purposes the person chooses; the server never
// picks one of two.
export function workOf(g, b) {
  const before = b.reinspectionOfId
      ? g.s.find(requests, String(b.reinspectionOfId))
      : null,
    itemId = b.workItemId ?? before?.work_item_id,
    { item } = itemId && (b.workItemId || seesItem(g, itemId)) ? openItem(g.deps, g.actor, itemId) : {};
  check(
    !b.reinspectionOfId || before?.project_id === g.projectId,
    422,
    "Choose a rejected request of this project",
  );
  check(!before || before.state === "REJECTED", 409, "This request was not rejected");
  check(!item || item.project_id === g.projectId, 404, "Record not found");
  check(
    !item || before || (may(g, raiseFromDesk) && option(g, "rfi_from_desk")),
    422,
    "RFIs from the work desk are switched off",
  );
  check(!b.purpose || Object.hasOwn(purposes, b.purpose), 422, "Choose the purpose");
  let point = null;
  if (before || b.pointId) {
    point = g.s.find(points, before?.point_id ?? String(b.pointId));
    check(
      point?.project_id === g.projectId && !noRequestKinds.includes(point.kind),
      422,
      "Choose a planned point of this project",
    );
    // A point has its own place. The work item may not be about another one.
    check(
      !b.workItemId || !item.location || placeKey(item.location) === point.location_key,
      422,
      "This point is at another place than the work",
    );
  }
  const place = {
      location: textOf(
        point?.location ?? b.location ?? item?.location,
        "Name the place",
      ),
      wbsCode: point?.wbs_code ?? wbsOf(g, b.wbsCode ?? item?.wbs_code),
      activityId:
        point?.activity_id ?? activityOf(g, b.activityId ?? item?.activity_id)?.id,
    },
    asked = elementsOf(b.elements),
    purposesThere = inspectionPurposes(
      g,
      { ...place, location: place.location ?? "" },
      asked,
    );
  if (!point && place.location) {
    const id = purposesThere.choices.find(
      (c) => c.purpose === (b.purpose ?? purposesThere.chosen),
    )?.next?.id;
    point = id ? g.s.find(points, id) : nextWithout(g, place, asked, b, purposesThere);
  }
  const orderItem = orderItemOf(
    g,
    b.workOrderItemId ??
      before?.work_order_item_id ??
      (b.workOrderItemId === null ? null : item?.work_order_item_id),
  );
  return { before, item, place, point, orderItem, asked, purposesThere };
}
// Boring and the cleaning of a bore have none of the three purposes. The first of such
// steps that is free, and that no earlier hold point stops, is the next one there.
function nextWithout(g, place, asked, b, { choices }) {
  if (b.purpose || choices.some((c) => c.canChoose)) return null;
  const steps = pointsAt(g, place).filter((p) => !p.purpose && !noRequestKinds.includes(p.kind)),
    lines = linesAt(g, steps.map((p) => p.id));
  return (
    steps.find((p) => {
      const free = freeElements(p, lines.get(p.id), asked);
      return free.length && !earlierHolds(g, p, free).length;
    }) ?? null
  );
}
// A re-inspection of work that this person has not on the own desk is still possible.
function seesItem(g, id) {
  try {
    return !!openItem(g.deps, g.actor, id);
  } catch (e) {
    if ([403, 404].includes(e.status)) return false;
    throw e;
  }
}
export function elementsFor(g, { before, point, asked }) {
  if (before) {
    const rejected = linesOf(g, before.id).filter((l) => l.state === "REJECTED"),
      all = rejected.map((l) => l.element).filter(Boolean),
      next = g.s.one(
        "SELECT reference FROM qa_inspection_requests WHERE company_id=? AND reinspection_of_id=? AND state<>'DRAFT' AND deleted_at IS NULL ORDER BY attempt DESC,issued_at DESC LIMIT 1",
        g.s.c,
        before.id,
      );
    // What was asked for again already is not asked for a third time.
    check(rejected.length, 409, "A request is open already: " + next?.reference);
    check(asked.every((e) => all.includes(e)), 422, "Choose elements of this point");
    return asked.length ? asked : all;
  }
  const named = elementsAt(point);
  check(
    !named.length || asked.every((e) => named.includes(e)),
    422,
    "Choose elements of this point",
  );
  if (asked.length) return asked;
  const free = freeElements(point, linesAt(g, [point.id]).get(point.id));
  return free.length && free[0] ? free : named;
}
// One request at work for each element, and none for what is cleared already. The
// rest of a place may still be asked for when some elements of it are done.
function mustBeFree(g, { point, before }, elements) {
  if (before) return;
  const lines = linesAt(g, [point.id]).get(point.id);
  for (const e of elements.length ? elements : [""]) {
    const { state, line } = standing(point, lines, e);
    check(state !== "OPEN", 409, "A request is open already: " + line?.reference);
    check(
      state !== "CLEARED",
      409,
      line ? "This is cleared already by " + line.reference : "This step is done already",
    );
    check(
      state !== "REJECTED",
      409,
      "Ask for the re-inspection of the rejected request",
    );
  }
}
// The drawings of the work item or of the failed request, each in the revision that
// is in force today. The drawings of the WBS code come to them when it is saved.
export function refsNow(g, { before, item }) {
  const refs = JSON.parse((before ?? item)?.drawing_refs_json ?? "[]"),
    states = refs.length ? refStates(g.s, g.projectId, refs) : new Map();
  return refs.map(({ drawingId, revisionId }) => ({
    drawingId,
    revisionId: states.get(revisionId)?.inForceId ?? revisionId,
  }));
}
// The elements as the drawings in use name them, and their approved quantities.
export function measuredOf(g, { item, place }, refs, elements) {
  if (!elements.length) return [];
  const work = item ?? { wbs_code: place.wbsCode, location: place.location },
    known = registered(g, work, refs.filter((d) => d.revisionId && !d.warning)).filter((e) =>
      elements.includes(e.code),
    );
  return known.length ? quantityLines(g, work, known) : [];
}
export const draftOf = (g, pointId) =>
  g.s.one(
    "SELECT * FROM qa_inspection_requests WHERE company_id=? AND point_id=? AND created_by=? AND state='DRAFT' AND deleted_at IS NULL",
    g.s.c,
    pointId,
    g.actor.userId,
  );
// The first time that the notice of the project allows, on a full half hour.
export const earliest = (g, from = instant(g.deps)) =>
  new Date(
    Math.ceil((Date.parse(from) + option(g, "rfi_notice_hours") * 60 * minute) / (30 * minute)) *
      30 * minute,
  ).toISOString();
// What the point, the work and the person say, for a draft and for a request.
const facts = (g, { point, item, before, orderItem }, b, list) => ({
  project_id: g.projectId,
  point_id: point.id,
  itp_id: point.itp_id,
  step_no: point.step_no,
  point_type: point.point_type,
  kind: point.kind,
  purpose: point.purpose,
  title: point.title,
  description: textOf(b.description, "The text is too long", { most: 1000 }),
  wbs_code: point.wbs_code,
  budget_line_id: item?.budget_line_id ?? budgetLineOf(g, point.wbs_code),
  activity_id: point.activity_id,
  location: point.location,
  work_item_id: item?.id ?? before?.work_item_id ?? null,
  subcontractor_id: orderItem?.order.subcontractor_id ?? null,
  work_order_item_id: orderItem?.item.id ?? null,
  checklist_id: list?.id ?? null,
  checklist_json: JSON.stringify(list?.lines ?? []),
  reinspection_of_id: before?.id ?? null,
  attempt: before ? before.attempt + 1 : 1,
});
const noPoint = (b, x) =>
  x.purposesThere.choices.filter((c) => c.canChoose).length > 1 && !b.purpose
    ? "Choose the purpose"
    : (x.purposesThere.choices.find((c) => c.purpose === b.purpose)?.why ??
      "No open planned point at this place");
// Keeps what was entered. One draft of a person for a point: the next save changes
// it. It asks nobody, takes no number, and holds no element back.
export function saveDraft(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, requestCreate, requestFlag);
  return atomic(deps.db, () => {
    const x = workOf(g, b);
    check(x.point, 422, noPoint(b, x));
    const old = draftOf(g, x.point.id),
      elements = elementsFor(g, x);
    if (old && b.version !== undefined)
      sameVersion(old, b, () => requestPage(g, old));
    const kept = old ? JSON.parse(old.photo_ids_json) : [],
      photos = photosOf(g, b.photoIds ?? kept, kept),
      id = g.s.save(
        requests,
        {
          ...facts(g, x, b, checklistFor(g, x.point)),
          elements_json: JSON.stringify(elements),
          requested_for: b.requestedFor
            ? momentOf(b.requestedFor, "Check the time of the inspection")
            : earliest(g),
          urgent_reason: textOf(b.urgentReason, "The reason is too long", { most: 300 }),
          photo_ids_json: JSON.stringify(photos),
          inspector_id: inspectorOf(g, b),
          state: "DRAFT",
        },
        old,
      );
    linkPhotos(g, requests, id, photos.filter((f) => !kept.includes(f)));
    return requestPage(g, g.s.find(requests, id));
  });
}
// The draft of this person, or nothing: a draft of another one does not exist here.
function ownDraft(deps, actor, id) {
  const { row, ...g } = qaRecord(deps, actor, requests, id, requestCreate, requestFlag);
  check(row.state !== "DRAFT" || row.created_by === actor.userId, 404, "Record not found");
  check(row.state === "DRAFT", 409, "This request is sent already");
  return { row, g };
}
export function dropDraft(deps, { actor, params }) {
  const { row, g } = ownDraft(deps, actor, params?.id);
  g.s.save(requests, { deleted_at: instant(deps) }, row);
  return { id: row.id };
}
export function submitRequest(deps, { actor, params, body: b = {} }, key) {
  const { row } = ownDraft(deps, actor, params?.id),
    // What the form sends goes over what the draft keeps.
    kept = {
      projectId: row.project_id,
      ...(row.reinspection_of_id
        ? { reinspectionOfId: row.reinspection_of_id }
        : { pointId: row.point_id, workItemId: row.work_item_id ?? undefined }),
      workOrderItemId: row.work_order_item_id ?? undefined,
      elements: JSON.parse(row.elements_json),
      requestedFor: row.requested_for,
      description: row.description ?? undefined,
      urgentReason: row.urgent_reason ?? undefined,
      photoIds: JSON.parse(row.photo_ids_json),
      inspectorId: row.inspector_id ?? undefined,
      version: row.version,
    },
    sent = Object.fromEntries(Object.entries(b ?? {}).filter(([, v]) => v !== undefined));
  return raiseRequest(deps, { actor, body: { ...kept, ...sent, projectId: row.project_id } }, key);
}
export const reinspect = (deps, { actor, params, body: b = {} }, key) => {
  const { row } = qaRecord(deps, actor, requests, params?.id, requestCreate, requestFlag);
  return raiseRequest(
    deps,
    { actor, body: { ...b, projectId: row.project_id, reinspectionOfId: row.id, pointId: undefined } },
    key,
  );
};
// The button of the work desk: everything comes from the work item.
export const raiseFromItem = (deps, { actor, params, body: b = {} }, key) => {
  qaProjects(deps, actor, null, raiseFromDesk, requestFlag);
  const { item } = openItem(deps, actor, params?.id);
  return raiseRequest(
    deps,
    { actor, body: { ...b, projectId: item.project_id, workItemId: item.id } },
    key,
  );
};
function inspectorOf(g, b) {
  const inspector = personOf(
    g,
    b.inspectorId,
    requestApprove,
    "Choose a Quality Engineer of this project",
  );
  check(inspector?.userId !== g.actor.userId, 422, "Another person must inspect it");
  return inspector?.userId ?? null;
}
export function raiseRequest(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, requestCreate, requestFlag);
  return atomic(deps.db, () => {
    const x = workOf(g, b),
      { point, before, item, asked } = x;
    check(point, 422, noPoint(b, x));
    // Work that goes on after a rejection started with its method statement.
    const stop = before ? null : methodStop(g, point);
    check(!stop, 422, stop);
    const elements = elementsFor(g, x);
    mustBeFree(g, x, elements);
    const [hold] = earlierHolds(g, point, elements),
      holdNo = hold?.request_id && g.s.find(requests, hold.request_id)?.reference;
    check(
      !hold,
      422,
      "An earlier hold point is not done: " + hold?.title + (holdNo ? " (" + holdNo + ")" : ""),
    );
    // An entry of the phone is judged by the time when it was made.
    const late = offlineFacts(g, b.offline),
      made = late.made_at ?? instant(deps),
      wanted = momentOf(b.requestedFor, "Check the time of the inspection"),
      hours = option(g, "rfi_notice_hours"),
      short = Date.parse(wanted) < Date.parse(made) + hours * 60 * minute,
      urgent = textOf(b.urgentReason, "The reason is too long", { most: 300 }),
      // What was entered before goes over into the request.
      draft = draftOf(g, point.id),
      kept = draft ? JSON.parse(draft.photo_ids_json) : [],
      photos = photosOf(g, b.photoIds, kept),
      needed = option(g, "rfi_min_photos").raise,
      id = draft?.id ?? randomUUID();
    if (draft && b.version !== undefined)
      sameVersion(draft, b, () => requestPage(g, draft));
    field("requestedFor", wanted >= made, "Check the time of the inspection");
    field(
      "urgentReason",
      !short || (urgent && urgent.length >= 5),
      `Give ${hours} hours of notice, or say why it is urgent`,
    );
    field("photoIds", photos.length >= needed, `Add at least ${needed} photos`);
    const inspectorId = inspectorOf(g, b),
      reference = nextNumber(g, "RFI", key),
      at = instant(deps),
      list = checklistFor(g, point),
      // The client signs where the ITP says so, and at every hold point where the
      // contract wants its signature before the work goes on.
      witness =
        option(g, "consultant_witness") &&
        (!!point.consultant || (point.point_type === "HOLD" && rulesOf(g).preActivity.needed)),
      refs = attachDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        work: {
          wbsCode: point.wbs_code,
          activityId: point.activity_id,
          locationId: point.location,
        },
        refs: b.drawingRefs ?? refsNow(g, x),
        removed: b.removedDrawings,
        source: {
          module: "qa",
          docType: requestType,
          docId: id,
          docNo: reference,
          fresh: true,
        },
      });
    // A name that neither the point nor its drawing knows is a slip of the pen.
    const work = item ?? { wbs_code: point.wbs_code, location: point.location },
      known = asked.length && !before && !elementsAt(point).length
        ? registered(g, work, refs)
        : null;
    check(
      !known || asked.every((e) => known.some((k) => k.code === e)),
      422,
      "Choose elements of this drawing",
    );
    if (before)
      for (const l of linesOf(g, before.id).filter(
        (l) =>
          l.state === "REJECTED" &&
          (!elements.length || elements.includes(l.element)),
      ))
        g.s.save(lines, { state: "RETAKEN" }, l);
    if (before)
      for (const person of new Set([before.created_by, before.decided_by]))
        g.s.finish(refusalTask(before.id, person));
    g.s.save(
      requests,
      {
        ...facts(g, x, b, list),
        reference,
        // The day of the business in India, from the clock of the server.
        issued_on: indiaDay(at),
        issued_at: at,
        issued_zone: zone,
        elements_json: JSON.stringify(elements),
        drawing_refs_json: JSON.stringify(refs),
        requested_for: wanted,
        urgent_reason: short ? urgent : null,
        photos_required: needed,
        photo_ids_json: JSON.stringify(photos),
        inspector_id: inspectorId,
        state: "SUBMITTED",
        consultant_state: witness ? "INVITED" : "NOT_NEEDED",
        ...(late.entered_offline && {
          raised_offline: 1,
          made_at: late.made_at,
        }),
      },
      draft ?? null,
      id,
    );
    linkPhotos(g, requests, id, photos.filter((f) => !kept.includes(f)));
    for (const element of elements.length ? elements : [""])
      g.s.save(lines, {
        project_id: g.projectId,
        request_id: id,
        point_id: point.id,
        element,
      });
    for (const l of measuredOf(g, x, refs, elements))
      g.s.save(quantities, {
        project_id: g.projectId,
        request_id: id,
        element: l.elementCode,
        element_id: l.elementId,
        wbs_code: l.wbsCode,
        allocation: l.key,
        kind: l.kind,
        item_id: l.itemId,
        material: l.material,
        grade: l.grade,
        unit: l.unit,
        quantity_milli: l.milli,
        sheet_id: l.sheetId,
        sheet_no: l.sheet,
        basis: l.basis,
        revision_id: l.revisionId,
        drawing: l.drawingNo + " Rev " + l.revision,
        gap: l.gaps.length ? l.gaps.join(". ") : null,
      });
    g.s.save(points, { state: "REQUESTED", request_id: id, done_at: null }, g.s.find(points, point.id));
    sendForApproval(
      g,
      { type: requestType, id, number: reference },
      key ? key + "-send" : "send-" + id,
    );
    const row = g.s.find(requests, id);
    tell(g, "rfi.raised", row, {
      pointType: row.point_type,
      requestedFor: row.requested_for,
      urgent: short,
    });
    if (short) tellManager(g, row);
    return requestPage(g, row);
  });
}
// The Construction Manager hears of a request with less notice than the rule.
export const urgentTask = (id) => "qa-urgent:" + id;
// The client's consultant was not satisfied: until the work is asked for again.
export const refusalTask = (id, person) => "qa-refused:" + person + ":" + id;
function tellManager(g, row) {
  const manager = g.s.role("CM", g.projectId, g.actor.userId);
  if (manager)
    g.s.assign(
      urgentTask(row.id),
      manager.id,
      g.projectId,
      "qa",
      `${row.reference}: urgent inspection`,
      `${row.title} · ${row.urgent_reason}`,
      indiaDay(row.requested_for),
      requestLink(row.id, g.projectId),
      requestView,
    );
}
export const requestLink = (id, projectId) =>
  "/qa/inspection-requests?id=" + id + "&project=" + projectId;
// ---------- reading ----------
export const dueAt = (g, row) =>
  new Date(
    Date.parse(row.requested_for) + option(g, "rfi_due_minutes") * minute,
  ).toISOString();
export function requestRow(g, row) {
  const open = ["SUBMITTED", "INSPECTING"].includes(row.state);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    issuedOn: row.issued_on,
    issuedAt: row.issued_at,
    issuedZone: row.issued_zone,
    title: row.title,
    location: row.location,
    wbsCode: row.wbs_code,
    kind: row.kind,
    purpose: row.purpose,
    pointType: row.point_type,
    stepNo: row.step_no,
    requestedFor: row.requested_for,
    urgentReason: row.urgent_reason,
    state: row.state,
    stateWord: requestStates[row.state],
    result: row.result,
    decidedAt: row.decided_at,
    finalizedAt: row.finalized_at,
    raisedBy: nameOf(g.s, row.created_by),
    waitingWith: open ? waitingWith(g, requestType, row.id) : [],
    // Minutes after the time asked for: below 0 there is still time.
    minutesPast: open
      ? Math.floor((Date.parse(instant(g.deps)) - Date.parse(row.requested_for)) / minute)
      : null,
    late: open && instant(g.deps) > dueAt(g, row),
    consultantState: row.consultant_state,
    reinspectionOfId: row.reinspection_of_id,
    attempt: row.attempt,
    ncrId: row.ncr_id,
  };
}
export function requestPage(g, row) {
  const mine = linesOf(g, row.id);
  return {
    ...requestRow(g, row),
    description: row.description,
    activityId: row.activity_id,
    workItemId: row.work_item_id,
    subcontractorId: row.subcontractor_id,
    workOrderItemId: row.work_order_item_id,
    checklist: JSON.parse(row.checklist_json),
    elements: JSON.parse(row.elements_json),
    inspectorId: row.inspector_id,
    photoIds: JSON.parse(row.photo_ids_json),
    decisionPhotoIds: JSON.parse(row.decision_photo_ids_json),
    reasonCode: row.reason_code,
    remark: row.remark,
    correction: row.correction,
    decidedBy: nameOf(g.s, row.decided_by),
    distanceM: row.geo_distance_m,
    consultantBy: nameOf(g.s, row.consultant_by),
    consultantAt: row.consultant_at,
    consultantDesignation: row.consultant_designation,
    consultantOrganisation: row.consultant_organisation,
    consultantNote: row.consultant_note,
    consultantDistanceM: row.consultant_distance_m,
    escalatedAt: row.escalated_at,
    raisedOffline: !!row.raised_offline,
    madeAt: row.made_at,
    partial: partOf(mine, row.state),
    lines: mine.map((l) => ({
      element: l.element,
      state: l.state,
      decidedAt: l.decided_at,
      decisionId: l.decision_id,
    })),
    drawings: shownRefs({
      deps: g.deps,
      actor: g.actor,
      projectId: g.projectId,
      refs: JSON.parse(row.drawing_refs_json),
    }),
  };
}
export const requestResolver = (deps) => {
  const base = qaPaper(deps, {
    type: requestType,
    table: requests,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, requestView, requestFlag),
    right: requestView,
    flag: requestFlag,
    waiting: "SUBMITTED",
    link: (x) => requestLink(x.doc_id, x.project_id),
    approved: () => {},
    returned: () => {},
    send: () => check(false, 409, "Ask for a re-inspection"),
  });
  return {
    ...base,
    // The ITP says at which steps the Project Manager may inspect too.
    chain: ({ docId }) =>
      deps.db
        .prepare(
          "SELECT p.manager FROM qa_planned_points p JOIN qa_inspection_requests r ON r.point_id=p.id WHERE r.id=?",
        )
        .get(docId)?.manager
        ? requestType + "_PM"
        : requestType,
    // The inspector who was named, or else every Quality Engineer of the project.
    assignee: (d) =>
      deps.db
        .prepare("SELECT inspector_id FROM qa_inspection_requests WHERE id=?")
        .get(d.doc_id)?.inspector_id ?? null,
    enrich(actor, x, result) {
      result.canAct = result.canAct.filter((v) => v !== "return");
      result.canWithdraw = false;
    },
    // A decision needs the checklist, the photos and the place, so it is made on
    // the page of the request and never by a plain press in My approvals.
    beforeAction(actor, x, task, action) {
      const row = deps.db
        .prepare("SELECT * FROM qa_inspection_requests WHERE id=?")
        .get(x.doc_id);
      check(
        row?.decided_by === actor.userId &&
          ["SUBMITTED", "INSPECTING"].includes(row.state) &&
          action === (row.result === "REJECTED" ? "reject" : "approve"),
        409,
        "Decide this request on its own page",
      );
    },
    onDecision: () => {},
  };
};
export const isCleared = (row) => clearedStates.includes(row?.state);
export const routes = [
  ["post", "/site/desk/:id/rfi", raiseFromDesk, raiseFromItem, 201],
  ["post", "/qa/inspection-requests", requestCreate, raiseRequest, 201],
  ["post", "/qa/inspection-requests/drafts", requestCreate, saveDraft],
  ["post", "/qa/inspection-requests/:id/submit", requestCreate, submitRequest],
  ["post", "/qa/inspection-requests/:id/discard", requestCreate, dropDraft],
  ["post", "/qa/inspection-requests/:id/reinspect", requestCreate, reinspect, 201],
];
