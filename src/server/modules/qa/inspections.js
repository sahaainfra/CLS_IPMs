// What the inspector finds at the element, line by line. The answers, values and
// photos may be saved without signal; the decision is made online (inspect.js).
import {
  inspectCreate,
  inspectFlag,
  requestApprove,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { may, offlineFacts, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { holds } from "./handovers.js";
import { instanceOf } from "./papers.js";
import { distanceOf, elementsOf, linkPhotos, qaRecord } from "./service.js";
export const inspections = "qa_inspections";
const answers = "qa_inspection_answers",
  requests = "qa_inspection_requests",
  openStates = ["SUBMITTED", "INSPECTING"];
// Who inspects: a Quality Engineer, and the Project Manager at a step where the ITP
// lets them. Nobody inspects the own request.
export const managerMay = (g, row) =>
  !!g.s.find("qa_planned_points", row.point_id)?.manager;
export const mayInspect = (g, row) =>
  row.created_by !== g.actor.userId &&
  (may(g, requestApprove) || (may(g, inspectCreate) && managerMay(g, row)));
export function inspectorOnly(g, row) {
  check(row.created_by !== g.actor.userId, 403, "The maker cannot decide the own request");
  check(mayInspect(g, row), 403, "The ITP asks for a Quality Engineer at this step");
}
// The elements of a request that nobody decided yet: [""] for the whole place.
export const openLines = (g, requestId) =>
  g.s.all(
    "SELECT * FROM qa_request_lines WHERE company_id=? AND request_id=? AND state='OPEN' AND decision_id IS NULL AND deleted_at IS NULL ORDER BY length(element),element",
    g.s.c,
    requestId,
  );
// The elements that a look or a decision names. Nothing named means all that wait.
export function chosenOf(open, asked) {
  const list = elementsOf(asked);
  check(
    list.every((e) => open.some((l) => l.element === e)),
    409,
    "These elements are decided already, or are not of this request",
  );
  return list.length ? open.filter((l) => list.includes(l.element)) : open;
}
export const inspectionOf = (g, requestId) =>
  g.s.one(
    "SELECT * FROM qa_inspections WHERE company_id=? AND request_id=? AND deleted_at IS NULL",
    g.s.c,
    requestId,
  );
export const answersOf = (g, id) =>
  g.s.all(
    "SELECT * FROM qa_inspection_answers WHERE company_id=? AND inspection_id=? AND deleted_at IS NULL ORDER BY line_key",
    g.s.c,
    id,
  );
// The lines of a checklist without an answer. A line of a value needs the value.
export const unanswered = (list, given) =>
  list.filter((l) => {
    const a = given.find((x) => x.line_key === l.key);
    return !a || (l.kind === "VALUE" && a.answer !== "NA" && a.value_milli === null);
  });
// With answers in the body the look starts and keeps them in one step: that is how a
// phone without signal sends it.
export function startInspection(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(
    deps,
    actor,
    requests,
    params?.id,
    inspectCreate,
    inspectFlag,
  );
  inspectorOnly(g, row);
  check(
    holds(g, row.inspector_id),
    403,
    "This request is with another Quality Engineer",
  );
  return atomic(deps.db, () => {
    const before = inspectionOf(g, row.id);
    // Two Quality Engineers may press at the same moment: the first one has it.
    check(
      holds(g, before?.inspector_id),
      409,
      "This request is with another Quality Engineer",
    );
    check(before || openStates.includes(row.state), 409, "This request is decided already");
    // Handed over for these days: from now on it is with the one who starts it.
    const taken = openStates.includes(row.state) && (before?.inspector_id ?? row.inspector_id ?? actor.userId) !== actor.userId;
    if (taken) giveTo(g, row, before, actor.userId);
    const old = before && inspectionOf(g, row.id);
    let now = old;
    if (!old) {
      const late = offlineFacts(g, b.offline),
        began = b.offline && b.startedAt
          ? offlineFacts(g, { madeAt: b.startedAt }).made_at
          : (late.made_at ?? instant(deps)),
        id = g.s.save(inspections, {
          project_id: g.projectId,
          request_id: row.id,
          inspector_id: actor.userId,
          drawing_refs_json: row.drawing_refs_json,
          started_at: began,
          look_at: began,
          geo_distance_m: distanceOf(g, b.place),
          ...late,
        });
      if (row.state === "SUBMITTED")
        g.s.save(requests, { state: "INSPECTING" }, g.s.find(requests, row.id));
      now = g.s.find(inspections, id);
    }
    return b.answers || b.rows || b.photoIds
      ? keepAnswers(g, now, old ? b : { ...b, version: now.version })
      : inspectionPage(g, now);
  });
}
// The server marks a value against the limits of the line.
function answerOf(g, list, x) {
  const line = list.find((l) => l.key === x?.key);
  check(line, 422, "Check the check line");
  check(["OK", "NOT_OK", "NA"].includes(x.answer ?? "OK"), 422, "Choose OK, Not OK or Not applicable");
  const value = x.valueMilli ?? null,
    skipped = x.answer === "NA";
  check(
    value === null || (Number.isSafeInteger(value) && line.kind === "VALUE"),
    422,
    "Check the value",
  );
  check(
    skipped || line.kind !== "VALUE" || value !== null,
    422,
    "Enter the value of: " + line.text,
  );
  // A hold line is there because the work needs it.
  check(!skipped || !line.hold, 422, "This line must be checked: " + line.text);
  const outside =
      value !== null &&
      ((line.least !== null && value < line.least) ||
        (line.most !== null && value > line.most)),
    answer = skipped ? "NA" : outside ? "NOT_OK" : (x.answer ?? "OK"),
    note = textOf(x.note, "The text is too long", { most: 500 });
  return { key: line.key, answer, value: skipped ? null : value, note, photo: line.photo };
}
export function saveAnswers(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(
    deps,
    actor,
    inspections,
    params?.id,
    inspectCreate,
    inspectFlag,
  );
  check(row.inspector_id === actor.userId, 403, "This request is with another Quality Engineer");
  return atomic(deps.db, () => keepAnswers(g, row, b));
}
// rows are answers whose photos came from the queue of the phone.
function keepAnswers(g, row, b) {
  check(row.state === "OPEN", 409, "This request is decided already");
  sameVersion(row, b, () => inspectionPage(g, g.s.find(inspections, row.id)));
  const request = g.s.find(requests, row.request_id),
    list = JSON.parse(request.checklist_json),
    given = listOf(b.answers ?? b.rows, "Check the answers", 60).map((x) => ({
      ...answerOf(g, list, x),
      photoIds: x.photoIds,
    })),
    // A line that was cleared for the next elements comes back in its own row.
    old = g.s.all(
      "SELECT * FROM qa_inspection_answers WHERE company_id=? AND inspection_id=?",
      g.s.c,
      row.id,
    ),
    strip = JSON.parse(row.photo_ids_json),
    photos = photosOf(g, b.photoIds ?? strip, strip),
    chosen = b.elements === undefined
      ? JSON.parse(row.elements_json)
      : chosenOf(openLines(g, request.id), b.elements).map((l) => l.element).filter(Boolean);
  check(
    (given.length || b.photoIds || b.elements || b.remark !== undefined) &&
      new Set(given.map((x) => x.key)).size === given.length,
    422,
    "Check the answers",
  );
  for (const x of given) {
    const before = old.find((a) => a.line_key === x.key),
      kept = before ? JSON.parse(before.photo_ids_json) : [],
      mine = photosOf(g, x.photoIds ?? kept, kept);
    check(
      mine.length || !(x.answer === "NOT_OK" || (x.photo && x.answer !== "NA")),
      422,
      "Add a photo to: " + list.find((l) => l.key === x.key).text,
    );
    linkPhotos(g, inspections, row.id, mine.filter((f) => !kept.includes(f)));
    // What the phone sends again unchanged is no new entry in the history.
    const next = {
        answer: x.answer,
        value_milli: x.value,
        note: x.note,
        photo_ids_json: JSON.stringify(mine),
      },
      same = before && !before.deleted_at && Object.entries(next).every(([k, v]) => before[k] === v);
    if (!same)
      g.s.save(
        answers,
        { project_id: g.projectId, inspection_id: row.id, line_key: x.key, deleted_at: null, ...next },
        before,
      );
  }
  linkPhotos(g, inspections, row.id, photos.filter((f) => !strip.includes(f)));
  const late = offlineFacts(g, b.offline);
  g.s.save(
    inspections,
    {
      ...late,
      // Once a part of it came from a phone without signal it stays such an entry.
      entered_offline: Math.max(row.entered_offline, late.entered_offline ?? 0),
      photo_ids_json: JSON.stringify(photos),
      elements_json: JSON.stringify(chosen),
      look_at: row.look_at ?? late.made_at ?? instant(g.deps),
      ...(b.remark !== undefined && {
        remark: textOf(b.remark || undefined, "The remark is too long", { most: 1000 }),
      }),
    },
    row,
  );
  return inspectionPage(g, g.s.find(inspections, row.id));
}
// The next look starts with an empty checklist: an answer about one element says
// nothing about another one. What was answered stays in the history and, after a
// decision, on that decision.
export function clearLook(g, row, more = {}) {
  const at = instant(g.deps);
  for (const a of answersOf(g, row.id))
    g.s.save(answers, { deleted_at: at, photo_ids_json: "[]" }, a);
  g.s.save(
    inspections,
    { photo_ids_json: "[]", remark: null, elements_json: "[]", look_at: null, ...more },
    g.s.find(inspections, row.id),
  );
}
// The request goes to another inspector, with its step in the approval engine.
export function giveTo(g, row, inspection, userId) {
  g.s.save(requests, { inspector_id: userId }, row);
  if (inspection) clearLook(g, inspection, { inspector_id: userId });
  const task = g.s.one(
    "SELECT * FROM wf_tasks WHERE company_id=? AND instance_id=? AND action IS NULL AND deleted_at IS NULL",
    g.s.c,
    instanceOf(g, requestType, row.id).id,
  );
  g.s.save("wf_tasks", { assignee: userId }, task);
}
// The lines of a checklist with what was found.
export const foundLines = (list, given) =>
  list.map((l) => {
    const a = given.find((x) => x.key === l.key);
    return {
      ...l,
      answer: a?.answer ?? null,
      valueMilli: a?.valueMilli ?? null,
      note: a?.note ?? null,
      photoIds: a?.photoIds ?? [],
    };
  });
export const snapshot = (given) =>
  given.map((a) => ({
    key: a.line_key,
    answer: a.answer,
    valueMilli: a.value_milli,
    note: a.note,
    photoIds: JSON.parse(a.photo_ids_json),
  }));
export function inspectionPage(g, row) {
  const request = g.s.find(requests, row.request_id),
    list = JSON.parse(request.checklist_json),
    given = answersOf(g, row.id);
  return {
    id: row.id,
    version: row.version,
    state: row.state,
    requestId: request.id,
    requestVersion: request.version,
    reference: request.reference,
    startedAt: row.started_at,
    distanceM: row.geo_distance_m,
    enteredOffline: !!row.entered_offline,
    elements: JSON.parse(row.elements_json),
    photoIds: JSON.parse(row.photo_ids_json),
    remark: row.remark,
    lines: foundLines(list, snapshot(given)),
    left: unanswered(list, given).length,
  };
}
export function getInspection(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, inspections, params?.id, requestView, inspectFlag);
  return inspectionPage(g, row);
}
export const routes = [
  ["post", "/qa/inspection-requests/:id/inspect", inspectCreate, startInspection, 201],
  ["get", "/qa/inspections/:id", requestView, getInspection],
  ["put", "/qa/inspections/:id/answers", inspectCreate, saveAnswers],
];
