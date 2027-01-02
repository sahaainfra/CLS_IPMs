// The checklists, the inspection and test plans (ITP) of a project, and the
// points that an approved ITP plans at a place of the work. A step of the ITP says
// what is checked, for which of the three purposes, and whether the pour waits for
// it. Nothing of this is a rule in the code: each project has its own ITPs.
import {
  noRequestKinds,
  itpCreate,
  itpType,
  itpView,
  pointKinds,
  pointTypes,
  purposes,
  qaFlag,
  requestFlag,
  requestView,
} from "../../../shared/qa.js";
import { approvalsPath } from "../../../shared/qaApprovals.js";
import { pourList, templateApprove } from "../../../shared/qaChecklists.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { activityOf, may, sameVersion, wbsOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { checkCovering, coveringTestFor } from "./beforeCovering.js";
import { freeElements, linesAt, standing } from "./coverage.js";
import { methodStop } from "./methodStatements.js";
import { checkLine, checklists, replayed } from "./lineSettings.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import {
  elementsOf,
  nextNumber,
  oneOf,
  onlineOnly,
  placeKey,
  qaRecord,
  qaScope,
} from "./service.js";
export const itps = "qa_itps",
  points = "qa_planned_points";
const code = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/;
// ---------- checklists ----------
function lineOf(x) {
  const key = String(x?.key ?? "").trim();
  check(/^[A-Z][A-Z0-9_]{0,39}$/.test(key), 422, "Check the check line");
  return {
    ...checkLine({ ...x, key }),
    source: x.source === "STANDARD" ? "STANDARD" : "PROJECT",
  };
}
// A new checklist, or the next revision of one. Requests that were raised keep
// the lines that they were raised with. A checklist that is in force is changed line
// by line, with its approval (checklists.js); only the Quality Manager may replace it.
export function saveChecklist(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, itpCreate, qaFlag),
    reference = String(b.reference ?? "").trim().toUpperCase(),
    lines = listOf(b.lines, "Write the check lines", 60).map(lineOf);
  check(
    code.test(reference) && reference !== pourList,
    422,
    "Check the code of the checklist",
  );
  check(
    lines.length && new Set(lines.map((x) => x.key)).size === lines.length,
    422,
    "Write the check lines",
  );
  return atomic(deps.db, () => {
    const old = g.s.one(
      "SELECT * FROM qa_checklists WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1",
      g.s.c,
      g.projectId,
      reference,
    );
    if (old) {
      check(may(g, templateApprove), 403, "Quality access denied");
      sameVersion(old, b, () => ({ ...old, lines: JSON.parse(old.lines_json) }));
      g.s.save(checklists, { state: "REPLACED" }, old);
    }
    return g.s.save(checklists, {
      project_id: g.projectId,
      reference,
      revision: old ? old.revision + 1 : 0,
      title: textOf(b.title, "Write the title", { needed: true }),
      // A new checklist has the lines that the company added to it.
      lines_json: JSON.stringify(old ? lines : replayed(g, "CHECKLIST", reference, lines)),
      state: "APPROVED",
    });
  });
}
const checklistOf = (g, id) => {
  if (!id) return null;
  const row = g.s.find(checklists, String(id));
  check(
    row?.state === "APPROVED" &&
      row.reference !== pourList &&
      (!row.project_id || row.project_id === g.projectId),
    422,
    "Choose a checklist of this project",
  );
  return row.id;
};
// ---------- ITPs ----------
function stepOf(g, x, n) {
  const kind = oneOf(x?.kind, pointKinds, "Choose what is checked"),
    type = oneOf(x.type, pointTypes, "Choose the point type"),
    byCard = noRequestKinds.includes(kind);
  check(
    !x.purpose || Object.hasOwn(purposes, x.purpose),
    422,
    "Choose the purpose",
  );
  // The pour card cannot wait for itself, and nothing after the pour may hold it.
  check(
    !x.clearsPour || (!byCard && ["HOLD", "WITNESS"].includes(type)),
    422,
    "Only a hold point or a witness point before the pour can hold it",
  );
  return {
    no: n + 1,
    title: textOf(x.title, "Write the step", { needed: true }),
    kind,
    purpose: x.purpose ?? null,
    type,
    clearsPour: x.clearsPour === true,
    consultant: x.consultant === true,
    // The Project Manager may inspect this step too.
    manager: x.manager === true,
    checklistId: checklistOf(g, x.checklistId),
  };
}
export function createItp(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, itpCreate, qaFlag),
    reference = String(b.reference ?? "").trim().toUpperCase();
  check(!reference || code.test(reference), 422, "Check the number of the ITP");
  return atomic(deps.db, () => {
    const steps = listOf(b.steps, "Write the steps", 40).map((x, n) =>
        stepOf(g, x, n),
      ),
      old =
        reference &&
        g.s.one(
          "SELECT * FROM qa_itps WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1",
          g.s.c,
          g.projectId,
          reference,
        );
    check(steps.length, 422, "Write the steps");
    checkCovering(g, steps);
    check(
      !old || ["APPROVED", "REPLACED"].includes(old.state),
      409,
      "A revision of this ITP is open already",
    );
    return g.s.save(itps, {
      project_id: g.projectId,
      reference: reference || nextNumber(g, "ITP", key),
      revision: old ? old.revision + 1 : 0,
      title: textOf(b.title, "Write the title", { needed: true }),
      steps_json: JSON.stringify(steps),
      state: "DRAFT",
    });
  });
}
export function sendItp(deps, { actor, params }, key) {
  const { row, ...g } = qaRecord(deps, actor, itps, params?.id, itpCreate, qaFlag);
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    g.s.save(itps, { state: "SUBMITTED", sent_back: null }, row);
    return sendForApproval(
      g,
      { type: itpType, id: row.id, number: row.reference },
      key,
    );
  });
}
export function decideItp(deps, { actor, params, body: b }, key) {
  const { row, ...g } = qaRecord(deps, actor, itps, params?.id, itpView, qaFlag);
  onlineOnly(b);
  act(g, itpType, row.id, { action: b?.action, comment: b?.comment }, key);
  return itpPage(g, g.s.find(itps, row.id));
}
export const itpPage = (g, row) => ({
  ...row,
  steps: JSON.parse(row.steps_json),
  waitingWith: waitingWith(g, itpType, row.id),
});
export const itpResolver = (deps) =>
  qaPaper(deps, {
    type: itpType,
    table: itps,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, itpView, qaFlag),
    right: itpView,
    flag: qaFlag,
    waiting: "SUBMITTED",
    // The plan has no page of its own: it is read and decided in the approvals.
    link: (x) => approvalsPath + "?" + new URLSearchParams({ id: x.doc_id, q: itpType, project: x.project_id }),
    approved(g, row) {
      const before = g.s.one(
        "SELECT * FROM qa_itps WHERE company_id=? AND project_id=? AND reference=? AND state='APPROVED' AND id<>? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        row.reference,
        row.id,
      );
      // Points that were planned from the older revision keep it.
      if (before) g.s.save(itps, { state: "REPLACED" }, before);
      g.s.save(
        itps,
        {
          state: "APPROVED",
          approved_at: instant(g.deps),
          approved_by: g.actor.userId,
        },
        row,
      );
    },
    returned: (g, row, words) =>
      g.s.save(itps, { state: "DRAFT", sent_back: words }, row),
    send: sendItp,
  });
// ---------- planned points ----------
// Plans the steps of an approved ITP at one place of the work. steps: [{ no,
// plannedOn, title, elements }] in the order of the work there, all of
// them when none are named. A step that this place has already is left as it is.
export function planPoints(deps, { actor, body: b }) {
  const { row: itp, ...g } = qaRecord(
      deps,
      actor,
      itps,
      b?.itpId,
      itpCreate,
      qaFlag,
    ),
    all = JSON.parse(itp.steps_json),
    activity = activityOf(g, b.activityId),
    wbs = wbsOf(g, b.wbsCode ?? activity?.wbs_code),
    location = textOf(b.location, "Name the place", { needed: true });
  check(itp.state === "APPROVED", 409, "The ITP is not approved yet");
  check(wbs, 422, "Check the WBS code");
  const asked = b.steps ? listOf(b.steps, "Choose the steps", 40) : all;
  check(
    asked.length &&
      asked.every((x) => all.some((s) => s.no === x?.no)) &&
      new Set(asked.map((x) => x.no)).size === asked.length,
    422,
    "Choose the steps",
  );
  return atomic(deps.db, () =>
    asked.map((x, n) => {
      const step = all.find((s) => s.no === x.no),
        place = placeKey(location),
        old = g.s.one(
          "SELECT id FROM qa_planned_points WHERE company_id=? AND itp_id=? AND step_no=? AND location_key=? AND coalesce(activity_id,'')=? AND deleted_at IS NULL",
          g.s.c,
          itp.id,
          step.no,
          place,
          activity?.id ?? "",
        );
      if (old) return old.id;
      const id = g.s.save(points, {
        project_id: g.projectId,
        itp_id: itp.id,
        step_no: step.no,
        sequence: n + 1,
        title: textOf(x.title, "The title is too long") ?? step.title,
        kind: step.kind,
        purpose: step.purpose,
        point_type: step.type,
        clears_pour: Number(step.clearsPour),
        consultant: Number(step.consultant),
        manager: Number(step.manager === true),
        checklist_id: step.checklistId,
        wbs_code: wbs,
        activity_id: activity?.id ?? null,
        location,
        location_key: place,
        elements_json: JSON.stringify(elementsOf(x.elements)),
        planned_on: dayOf(x.plannedOn, "Check the date"),
        state: "PLANNED",
      });
      coveringTestFor(g, g.s.find(points, id));
      return id;
    }),
  );
}
// The points of one place of the work, in the order of the work.
export const pointsAt = (g, { location, wbsCode = null, activityId = null }) =>
  g.s.all(
    `SELECT * FROM qa_planned_points WHERE company_id=? AND project_id=? AND location_key=? AND (? IS NULL OR wbs_code=?) AND (? IS NULL OR activity_id IS NULL OR activity_id=?) AND deleted_at IS NULL ORDER BY itp_id,sequence`,
    g.s.c,
    g.projectId,
    placeKey(location ?? ""),
    wbsCode,
    wbsCode,
    activityId,
    activityId,
  );
// The hold points that come before a point at the same place and are not done. With
// elements only those that one of them is not cleared at.
export function earlierHolds(g, point, elements = []) {
  const rows = g.s.all(
      `SELECT * FROM qa_planned_points WHERE company_id=? AND itp_id=? AND location_key=? AND coalesce(activity_id,'')=? AND sequence<? AND point_type='HOLD' AND state IN ('PLANNED','REQUESTED') AND deleted_at IS NULL ORDER BY sequence`,
      g.s.c,
      point.itp_id,
      point.location_key,
      point.activity_id ?? "",
      point.sequence,
    ),
    names = elements.filter(Boolean);
  if (!names.length || !rows.length) return rows;
  const lines = linesAt(g, rows.map((p) => p.id));
  return rows.filter((p) =>
    names.some((e) => standing(p, lines.get(p.id), e).state !== "CLEARED"),
  );
}
// The three purposes at a place, for the named elements or for the whole place:
// which steps each one has, which comes next, what was asked for already, and why a
// purpose cannot be chosen. One purpose that can be chosen is chosen; of several the
// next one is only suggested.
export function inspectionPurposes(g, place, elements = []) {
  const rows = pointsAt(g, place).filter((p) => !noRequestKinds.includes(p.kind)),
    lines = linesAt(g, rows.map((p) => p.id)),
    choices = Object.keys(purposes).map((purpose) => {
      const mine = rows.filter((p) => p.purpose === purpose),
        next = mine.find((p) => freeElements(p, lines.get(p.id), elements).length),
        // What stands in the way of a new request: one that waits, or a rejected one.
        block = (state) =>
          mine
            .flatMap((p) =>
              (elements.length ? elements : [""]).map((e) => standing(p, lines.get(p.id), e)),
            )
            .find((x) => x.state === state)?.line,
        open = block("OPEN"),
        rejected = block("REJECTED"),
        holds = next
          ? earlierHolds(g, next, freeElements(next, lines.get(next.id), elements))
          : [],
        why = !mine.length
          ? "The approved ITP has no such step at this place"
          : next
            ? holds.length
              ? "An earlier hold point is not done"
              : methodStop(g, next)
            : rejected
              ? "Ask for the re-inspection of the rejected request"
              : open
                ? "A request is open"
                : "All steps are done",
        request = why && !next ? (rejected ?? open) : null;
      return {
        purpose,
        label: purposes[purpose],
        canChoose: !why,
        why,
        waitsFor: holds[0]?.title ?? null,
        request: request
          ? { id: request.id, reference: request.reference, state: request.request_state }
          : null,
        next: next ? pointView(g, next) : null,
        points: mine.map((p) => pointView(g, p)),
      };
    }),
    open = choices.filter((c) => c.canChoose);
  return {
    choices,
    chosen: open.length === 1 ? open[0].purpose : null,
    suggested:
      open.sort((a, b) => a.next.sequence - b.next.sequence)[0]?.purpose ?? null,
  };
}
export function pointView(g, p) {
  const request = p.request_id && g.s.find("qa_inspection_requests", p.request_id),
    itp = g.s.find(itps, p.itp_id);
  return {
    id: p.id,
    itp: itp.reference,
    itpRevision: itp.revision,
    stepNo: p.step_no,
    sequence: p.sequence,
    title: p.title,
    kind: p.kind,
    purpose: p.purpose,
    pointType: p.point_type,
    clearsPour: !!p.clears_pour,
    consultant:
      !!p.consultant &&
      optionOf(g.s, g.projectId, "qa.opt.consultant_witness"),
    wbsCode: p.wbs_code,
    activityId: p.activity_id,
    location: p.location,
    elements: JSON.parse(p.elements_json),
    plannedOn: p.planned_on,
    state: p.state,
    request: request
      ? { id: request.id, reference: request.reference, state: request.state }
      : null,
  };
}
export function getPurposes(deps, { actor, query: q }) {
  const g = qaScope(deps, actor, q?.projectId, requestView, requestFlag);
  const location = textOf(q.location, "Name the place", { needed: true });
  return inspectionPurposes(g, {
    location,
    wbsCode: wbsOf(g, q.wbsCode),
    activityId: activityOf(g, q.activityId)?.id,
  });
}
export const routes = [
  ["get", "/qa/purposes", requestView, getPurposes],
];
