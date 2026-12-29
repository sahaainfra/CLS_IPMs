// What the inspector finds at the element, line by line. The answers, values and
// photos may be saved without signal; the decision is made on the request, online.
import {
  inspectFlag,
  requestApprove,
  requestView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { offlineFacts, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { distanceOf, linkPhotos, qaRecord } from "./service.js";
export const inspections = "qa_inspections";
const answers = "qa_inspection_answers",
  requests = "qa_inspection_requests";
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
export function startInspection(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(
    deps,
    actor,
    requests,
    params?.id,
    requestApprove,
    inspectFlag,
  );
  check(row.created_by !== actor.userId, 403, "The maker cannot decide the own request");
  check(
    !row.inspector_id || row.inspector_id === actor.userId,
    403,
    "This request is with another Quality Engineer",
  );
  return atomic(deps.db, () => {
    const old = g.s.one(
      "SELECT * FROM qa_inspections WHERE company_id=? AND request_id=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
    );
    // Two Quality Engineers may press at the same moment: the first one has it.
    check(
      !old || old.inspector_id === actor.userId,
      409,
      "This request is with another Quality Engineer",
    );
    if (old) return inspectionPage(g, old);
    check(row.state === "SUBMITTED", 409, "This request is decided already");
    const late = offlineFacts(g, b.offline),
      id = g.s.save(inspections, {
        project_id: g.projectId,
        request_id: row.id,
        inspector_id: actor.userId,
        drawing_refs_json: row.drawing_refs_json,
        started_at: late.made_at ?? instant(deps),
        geo_distance_m: distanceOf(g, b.place),
        ...late,
      });
    g.s.save(requests, { state: "INSPECTING" }, row);
    return inspectionPage(g, g.s.find(inspections, id));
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
    requestApprove,
    inspectFlag,
  );
  check(row.inspector_id === actor.userId, 403, "This request is with another Quality Engineer");
  check(row.state === "OPEN", 409, "This request is decided already");
  sameVersion(row, b, () => inspectionPage(g, g.s.find(inspections, row.id)));
  const list = JSON.parse(g.s.find(requests, row.request_id).checklist_json),
    given = listOf(b.answers, "Check the answers", 60).map((x) => ({
      ...answerOf(g, list, x),
      photoIds: x.photoIds,
    })),
    old = answersOf(g, row.id);
  check(
    given.length && new Set(given.map((x) => x.key)).size === given.length,
    422,
    "Check the answers",
  );
  return atomic(deps.db, () => {
    for (const x of given) {
      const before = old.find((a) => a.line_key === x.key),
        kept = before ? JSON.parse(before.photo_ids_json) : [],
        photos = photosOf(g, x.photoIds ?? kept, kept);
      check(
        photos.length || !(x.answer === "NOT_OK" || (x.photo && x.answer !== "NA")),
        422,
        "Add a photo to: " + list.find((l) => l.key === x.key).text,
      );
      linkPhotos(g, inspections, row.id, photos.filter((f) => !kept.includes(f)));
      g.s.save(
        answers,
        {
          project_id: g.projectId,
          inspection_id: row.id,
          line_key: x.key,
          answer: x.answer,
          value_milli: x.value,
          note: x.note,
          photo_ids_json: JSON.stringify(photos),
        },
        before,
      );
    }
    g.s.save(inspections, offlineFacts(g, b.offline), row);
    return inspectionPage(g, g.s.find(inspections, row.id));
  });
}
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
    lines: list.map((l) => {
      const a = given.find((x) => x.line_key === l.key);
      return {
        ...l,
        answer: a?.answer ?? null,
        valueMilli: a?.value_milli ?? null,
        note: a?.note ?? null,
        photoIds: a ? JSON.parse(a.photo_ids_json) : [],
      };
    }),
    left: unanswered(list, given).length,
  };
}
export function getInspection(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, inspections, params?.id, requestView, inspectFlag);
  return inspectionPage(g, row);
}
export const routes = [
  ["post", "/qa/inspection-requests/:id/inspect", requestApprove, startInspection, 201],
  ["get", "/qa/inspections/:id", requestView, getInspection],
  ["put", "/qa/inspections/:id/answers", requestApprove, saveAnswers],
];
