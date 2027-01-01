// The decisions of a Request for Inspection. The Quality Engineer, or the Project
// Manager where the ITP says so, decides online at the site: for all elements at once
// or for some of them, each time with a checklist and photos of its own. Every
// decision stays as it was made. The next prompts use:
//   decide        one decision, with its elements
//   decisionsOf   the decisions of a request, the first one first
//   witness       the client's consultant, or the word of the Project Manager
//   finalize      the end of an attempt: the lines, the point and the earlier attempts
//   event qa.rfi.decided (events.js) after every decision
//   escalate      requests that nobody decided in time go up
import {
  cardRelease,
  checklistFlag,
  consultantWitness,
  inspectCreate,
  inspectFlag,
  ncrDecide,
  ncrView,
  portalFlag,
  rejectReasons,
  requestApprove,
  requestFlag,
  requestResults,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { ownLines } from "../../../shared/qaChecklists.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { checkDrawingRefs, refStates, shownRefs } from "../engg/drawingRefs.js";
import { textOf } from "../engg/service.js";
import { may, nameOf, personOf, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant, store } from "../updates/store.js";
import { linesAt, pointState } from "./coverage.js";
import { tell } from "./events.js";
import {
  answersOf,
  chosenOf,
  clearLook,
  foundLines,
  giveTo,
  inspectionOf,
  inspectionPage,
  inspections,
  inspectorOnly,
  managerMay,
  mayInspect,
  openLines,
  snapshot,
  unanswered,
} from "./inspections.js";
import { points } from "./itps.js";
import { ncrs, raiseNcr } from "./ncrWork.js";
import { optionOf } from "./options.js";
import { holds } from "./handovers.js";
import { act } from "./papers.js";
import {
  dueAt,
  lines,
  linesOf,
  refusalTask,
  requestLink,
  requestPage,
  requests,
  urgentTask,
} from "./requests.js";
import {
  distanceOf,
  indiaDay,
  linkPhotos,
  oneOf,
  onlineOnly,
  qaRecord,
  sitePoints,
} from "./service.js";
export const decisions = "qa_request_decisions";
const waits = ["SUBMITTED", "INSPECTING"],
  option = (g, key) => optionOf(g.s, g.projectId, "qa.opt." + key),
  words = (elements) => elements.join(", ");
export const decisionsOf = (g, requestId) =>
  g.s.all(
    "SELECT * FROM qa_request_decisions WHERE company_id=? AND request_id=? AND deleted_at IS NULL ORDER BY no",
    g.s.c,
    requestId,
  );
// ---------- the drawings ----------
// The drawings that this look is about: those of the request, or newer ones that the
// inspector opened after a revision was released.
const refsOf = (row, inspection) =>
  JSON.parse((inspection ?? row).drawing_refs_json);
const oldRefs = (g, refs) =>
  refs.length
    ? [...refStates(g.s, g.projectId, refs).values()].filter((r) => r.supersededAt || r.withdrawnAt)
    : [];
// A new revision came after the request was sent. The inspector looks at it, and
// answers every line again: "as per drawing" was said about the old one.
export function lookAgain(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, inspections, params?.id, inspectCreate, inspectFlag);
  onlineOnly(b);
  check(row.inspector_id === actor.userId, 403, "This request is with another Quality Engineer");
  check(row.state === "OPEN", 409, "This request is decided already");
  sameVersion(row, b, () => inspectionPage(g, row));
  const request = g.s.find(requests, row.request_id),
    refs = JSON.parse(row.drawing_refs_json),
    states = refs.length ? refStates(g.s, g.projectId, refs) : new Map();
  if (!oldRefs(g, refs).length) return inspectionPage(g, row);
  return atomic(deps.db, () => {
    const now = checkDrawingRefs({
      deps,
      actor,
      projectId: g.projectId,
      wbsCode: request.wbs_code,
      refs: refs.map(({ drawingId, revisionId }) => ({
        drawingId,
        revisionId: states.get(revisionId)?.inForceId ?? revisionId,
      })),
      source: { module: "qa", docType: requestType, docId: request.id, docNo: request.reference },
    });
    clearLook(g, row, { drawing_refs_json: JSON.stringify(now) });
    return inspectionPage(g, g.s.find(inspections, row.id));
  });
}
// ---------- the decision ----------
// What follows a rejected hold point: an NCR (true), or work that is corrected at
// once with a reason (false). With NEVER only the re-inspection is asked for.
function afterReject(g, b) {
  const rule = option(g, "ncr_on_reject");
  if (rule === "ALWAYS") return true;
  if (rule === "NEVER") return null;
  check(
    ["NCR", "CORRECTED"].includes(b.next),
    422,
    "Choose: raise an NCR, or corrected at once",
  );
  if (b.next === "NCR") return true;
  check(
    String(b.correction ?? "").trim().length >= 10,
    422,
    "Say in 10 letters or more what is corrected at once",
  );
  return false;
}
// The place of the NCR names the elements while they fit; the request has them all.
export const ncrOf = (row, elements, { severity, remark, refs }) => ({
  origin_kind: "INSPECTION",
  origin_id: row.id,
  kind: "WORKMANSHIP",
  severity: severity ?? "MAJOR",
  defect: remark,
  location:
    elements.length && (row.location + words(elements)).length < 180
      ? row.location + " · " + words(elements)
      : row.location,
  activity_id: row.activity_id,
  wbs_code: row.wbs_code,
  budget_line_id: row.budget_line_id,
  drawing_refs_json: JSON.stringify(refs),
  subcontractor_id: row.subcontractor_id,
  work_order_item_id: row.work_order_item_id,
});
export function decide(deps, { actor, params, body: b }, key) {
  const { row, ...g } = qaRecord(
    deps,
    actor,
    requests,
    params?.id,
    inspectCreate,
    inspectFlag,
  );
  onlineOnly(b);
  inspectorOnly(g, row);
  check(waits.includes(row.state), 409, "This request is decided already");
  sameVersion(row, b, () => requestPage(g, g.s.find(requests, row.id)));
  check(requestResults.includes(b.result), 422, "Choose the result");
  const rejected = b.result === "REJECTED",
    remark = textOf(b.remark, "The remark is too long", {
      needed: b.result !== "APPROVED",
      most: 1000,
    }),
    inspection = inspectionOf(g, row.id),
    given = inspection ? answersOf(g, inspection.id) : [],
    list = JSON.parse(row.checklist_json),
    bad = given.filter((a) => a.answer === "NOT_OK"),
    strip = inspection ? JSON.parse(inspection.photo_ids_json) : [],
    added = photosOf(g, b.photoIds),
    photos = [...new Set([...strip, ...added])],
    refs = refsOf(row, inspection),
    needed = option(g, "rfi_min_photos").decide,
    limit = option(g, "geo_check_m"),
    metres = distanceOf(g, b.place),
    open = openLines(g, row.id),
    mine = chosenOf(open, b.elements ?? (inspection ? JSON.parse(inspection.elements_json) : [])),
    elements = mine.map((l) => l.element).filter(Boolean),
    last = mine.length === open.length;
  check(
    holds(g, inspection?.inspector_id ?? row.inspector_id),
    403,
    "This request is with another Quality Engineer",
  );
  // What another person answered is no evidence of this one.
  check(
    !inspection || inspection.inspector_id === actor.userId,
    409,
    "Start the inspection first",
  );
  // Work by an old drawing can still be rejected.
  const [old] = rejected ? [] : oldRefs(g, refs);
  check(
    !old?.withdrawnAt,
    409,
    "This drawing was withdrawn. Ask the Document Controller which one to use: " + old?.drawingNo,
  );
  check(
    !old,
    409,
    "The drawing changed. Look at the new one before you decide: " + old?.drawingNo,
  );
  check(!unanswered(list, given).length, 422, "Answer every line of the checklist first");
  check(
    rejected || !bad.some((a) => list.find((l) => l.key === a.line_key)?.hold),
    422,
    "A hold line is not OK: reject the request",
  );
  check(
    b.result !== "APPROVED" || !bad.length,
    422,
    "A line is not OK: approve with comments or reject",
  );
  check(
    new Set([...photos, ...given.flatMap((a) => JSON.parse(a.photo_ids_json))]).size >= needed,
    422,
    `Add at least ${needed} photos`,
  );
  if (limit && sitePoints(g).length) {
    check(metres !== null, 422, "Switch on the location of the phone");
    check(metres <= limit, 422, `You are ${(metres / 1000).toFixed(1)} km from the site`);
  }
  const reason = rejected ? oneOf(b.reasonCode, rejectReasons, "Choose the reason") : null,
    raise = rejected && row.point_type === "HOLD" && afterReject(g, b);
  return atomic(deps.db, () => {
    const at = instant(deps),
      ncr = raise
        ? raiseNcr(g, ncrOf(row, elements, { severity: b.severity, remark, refs }), key + "-ncr").id
        : null,
      // Our approval takes effect with the signature of the client's consultant.
      waiting = !rejected && row.consultant_state === "INVITED",
      id = g.s.save(decisions, {
        project_id: g.projectId,
        request_id: row.id,
        no: decisionsOf(g, row.id).length + 1,
        elements_json: JSON.stringify(elements),
        result: b.result,
        reason_code: reason,
        remark,
        correction:
          raise === false ? textOf(b.correction, "The text is too long", { most: 500 }) : null,
        answers_json: JSON.stringify(snapshot(given)),
        drawing_refs_json:
          inspection && inspection.drawing_refs_json !== row.drawing_refs_json
            ? inspection.drawing_refs_json
            : null,
        photo_ids_json: JSON.stringify(photos),
        decided_by: actor.userId,
        role_code: may(g, requestApprove) ? "QCE" : "PM",
        started_at: inspection ? (inspection.look_at ?? inspection.started_at) : null,
        decided_at: at,
        geo_distance_m: metres,
        minutes_past: Math.floor((Date.parse(at) - Date.parse(row.requested_for)) / 60000),
        late: Number(at > dueAt(g, row)),
        ncr_id: ncr,
        finalized_at: waiting ? null : at,
      });
    linkPhotos(g, requests, row.id, added);
    for (const l of mine)
      g.s.save(
        lines,
        {
          decision_id: id,
          ...(!waiting && { state: rejected ? "REJECTED" : "CLEARED", decided_at: at }),
        },
        l,
      );
    if (last) endOfAttempt(g, row, { remark, key });
    else {
      g.s.save(requests, { state: "INSPECTING" }, row);
      if (inspection) clearLook(g, inspection);
      movePoint(g, row, at);
      told(g, row.id, { decision: g.s.find(decisions, id), final: false });
    }
    return whole(g, row.id);
  });
}
const whole = (g, id) => {
  const row = g.s.find(requests, id);
  return { ...requestPage(g, row), decisions: decisionViews(g, row) };
};
// The last elements are decided. One rejected element makes the attempt a rejected
// one: the others stay cleared, and it is asked for again.
function endOfAttempt(g, row, { remark, key }) {
  const all = decisionsOf(g, row.id),
    now = all.at(-1),
    no = all.filter((d) => d.result === "REJECTED"),
    result = no.length
      ? "REJECTED"
      : all.some((d) => d.result === "APPROVED_WITH_COMMENTS")
        ? "APPROVED_WITH_COMMENTS"
        : "APPROVED",
    // With several decisions every sentence says which elements it is about.
    said = (field, list = all) =>
      all.length === 1
        ? now[field]
        : list
            .filter((d) => d[field])
            .map((d) => words(JSON.parse(d.elements_json)) + ": " + d[field])
            .join("\n") || null;
  g.s.save(
    requests,
    {
      result,
      reason_code: no.at(-1)?.reason_code ?? null,
      remark: said("remark"),
      correction: said("correction", no),
      decision_photo_ids_json: JSON.stringify([
        ...new Set(all.flatMap((d) => JSON.parse(d.photo_ids_json))),
      ]),
      decided_by: now.decided_by,
      decided_at: now.decided_at,
      geo_distance_m: now.geo_distance_m,
      ncr_id: no.findLast((d) => d.ncr_id)?.ncr_id ?? null,
    },
    row,
  );
  // The engine asks who may decide, and keeps the history.
  act(
    g,
    requestType,
    row.id,
    { action: no.length ? "reject" : "approve", comment: all.length === 1 ? remark : said("remark") },
    key,
  );
  const inspection = inspectionOf(g, row.id),
    decided = g.s.find(requests, row.id);
  if (inspection) g.s.save(inspections, { state: "DECIDED" }, inspection);
  // Nobody signs for rejected work.
  if (decided.consultant_state === "INVITED" && all.some((d) => !d.finalized_at)) {
    g.s.save(requests, { state: "WITNESS" }, decided);
    for (const task of lateTasks(row.id)) g.s.finish(task);
    told(g, row.id, { decision: now, final: false });
  } else finalize(g, decided, now);
}
const lateTasks = (id) => ["QCMGR", "CM"].map((role) => "qa-late:" + role + ":" + id);
function endTasks(g, id) {
  for (const task of [urgentTask(id), ...lateTasks(id)]) g.s.finish(task);
}
function movePoint(g, row, at) {
  const point = g.s.find(points, row.point_id),
    state = pointState(point, linesAt(g, [point.id]).get(point.id));
  if (state !== point.state)
    g.s.save(points, { state, done_at: state === "DONE" ? at : null }, point);
}
const told = (g, id, { decision, final, elements }) => {
  const row = g.s.find(requests, id),
    all = linesOf(g, id),
    about = elements ?? JSON.parse(decision.elements_json),
    done = all.filter((l) => l.state === "CLEARED").map((l) => l.element);
  tell(g, "rfi.decided", row, {
    result: decision?.result ?? row.result,
    pointType: row.point_type,
    holdLifted: final && done.length === all.length,
    ncrId: decision ? decision.ncr_id : row.ncr_id,
    elements: about,
    cleared: about.filter((e) => done.includes(e)),
    final,
  });
};
// The end of this attempt. The time stands once, and the lines, the point and the
// request before a re-inspection move with it. Without a decision it is the
// signature of the witness that ends it, or the word that the witness is not satisfied:
// then nothing that waited for the signature is cleared.
export function finalize(g, row, decision = null, { refused = false } = {}) {
  const at = instant(g.deps),
    signed = [],
    result = refused ? "REJECTED" : row.result;
  g.s.save(
    requests,
    { state: result, result, finalized_at: at, finalized_by: g.actor.userId },
    row,
  );
  for (const d of decisionsOf(g, row.id))
    if (!d.finalized_at) g.s.save(decisions, { finalized_at: at }, d);
  for (const l of linesOf(g, row.id))
    if (l.state === "OPEN") {
      signed.push(l.element);
      g.s.save(lines, { state: refused ? "REJECTED" : "CLEARED", decided_at: at }, l);
    }
  movePoint(g, row, at);
  endTasks(g, row.id);
  if (result !== "REJECTED")
    // Every earlier attempt of the chain is closed by this one, unless other
    // elements of it are still rejected.
    for (let id = row.reinspection_of_id; id; ) {
      const old = g.s.find(requests, id);
      if (linesOf(g, id).some((l) => l.state === "REJECTED")) break;
      if (old.state === "REJECTED") g.s.save(requests, { state: "CLOSED" }, old);
      id = old.reinspection_of_id;
    }
  told(g, row.id, { decision, final: true, elements: decision ? undefined : signed.filter(Boolean) });
}
// The client's consultant signs, or is not satisfied and says why: the request goes back
// as rejected. When nobody came in the time that the contract gives, the Project
// Manager writes that down with the reason; it stays for the claim.
const witnessStates = { SIGNED: "SIGNED", NOT_SATISFIED: "WITNESSED", DECLINED: "DECLINED" };
// From when on the Project Manager may say that nobody came.
export const noShowFrom = (g, row) =>
  new Date(
    Date.parse(row.requested_for) + option(g, "consultant_notice_hours") * 3600000,
  ).toISOString();
export function witness(deps, { actor, params, body: b }, _key, who = {}) {
  const signs = b?.result !== "DECLINED",
    refused = b?.result === "NOT_SATISFIED",
    { row, ...g } = qaRecord(
      deps,
      actor,
      requests,
      params?.id,
      signs ? consultantWitness : cardRelease,
      portalFlag,
    );
  onlineOnly(b);
  check(Object.hasOwn(witnessStates, b.result ?? ""), 422, "Choose the result");
  check(row.state === "WITNESS", 409, "This request does not wait for the client's witness");
  sameVersion(row, b, () => ({ id: row.id, version: row.version, state: row.state }));
  const note = textOf(b.note, "The remark is too long", {
    needed: !signs || refused,
    most: 500,
  });
  check((signs && !refused) || note.length >= 10, 422, "Give a reason");
  check(
    signs || instant(deps) >= noShowFrom(g, row),
    409,
    "The client's consultant still has time to come",
  );
  return atomic(deps.db, () => {
    g.s.save(
      requests,
      {
        consultant_state: witnessStates[b.result],
        consultant_by: actor.userId,
        consultant_at: instant(deps),
        consultant_note: note,
        ...who,
      },
      row,
    );
    finalize(g, g.s.find(requests, row.id), null, { refused });
    const now = g.s.find(requests, row.id);
    if (refused) tellRefusal(g, now);
    // The consultant sees the request and nothing else of the project.
    return signs
      ? { id: now.id, reference: now.reference, state: now.state, version: now.version }
      : whole(g, now.id);
  });
}
// The one who asked for the inspection and the one who decided it hear why. The task
// ends when the work is asked for again.
const toldOf = (row) => [...new Set([row.created_by, row.decided_by].filter(Boolean))];
function tellRefusal(g, row) {
  for (const id of toldOf(row)) {
    const person = g.s.person(id);
    if (person && can(person, requestView, { projectId: g.projectId }))
      g.s.assign(
        refusalTask(row.id, id),
        id,
        g.projectId,
        "qa",
        `${row.reference}: the client's consultant is not satisfied`,
        `${row.title} · ${row.consultant_note}`,
        indiaDay(instant(g.deps)),
        requestLink(row.id, g.projectId),
        requestView,
      );
  }
}
// ---------- another inspector ----------
// The one who has the request, the Quality Manager or the Project Manager gives it
// to another person. The next one answers the checklist alone.
const mayGive = (g, row, inspection) =>
  waits.includes(row.state) &&
  ((mayInspect(g, row) &&
    holds(g, inspection?.inspector_id ?? row.inspector_id)) ||
    may(g, ncrDecide) ||
    may(g, cardRelease));
export function handOver(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, requests, params?.id, requestView, inspectFlag),
    inspection = inspectionOf(g, row.id);
  onlineOnly(b);
  check(waits.includes(row.state), 409, "This request is decided already");
  check(mayGive(g, row, inspection), 403, "Quality access denied");
  sameVersion(row, b, () => requestPage(g, row));
  const next = personOf(g, b.inspectorId, inspectCreate, "Choose a Quality Engineer of this project");
  check(
    next &&
      (can(next, requestApprove, { projectId: g.projectId }) || managerMay(g, row)),
    422,
    "Choose a Quality Engineer of this project",
  );
  check(next.userId !== row.created_by, 422, "Another person must inspect it");
  if (next.userId === (inspection?.inspector_id ?? row.inspector_id)) return requestPage(g, row);
  return atomic(deps.db, () => {
    giveTo(g, row, inspection, next.userId);
    return requestPage(g, g.s.find(requests, row.id));
  });
}
// ---------- late ----------
// Every minute: a request that nobody decided in time goes up to the Quality Manager,
// and the Construction Manager hears of it. Once for each request.
export function escalate(deps) {
  for (const { id: companyId } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const actor = { companyId, userId: "scheduler" },
      s = store(deps, actor),
      now = instant(deps);
    if (!isEnabled(deps.db, requestFlag, deps.config.mode, companyId)) continue;
    for (const row of s.all(
      "SELECT * FROM qa_inspection_requests WHERE company_id=? AND state IN ('SUBMITTED','INSPECTING') AND escalated_at IS NULL AND requested_for<? AND deleted_at IS NULL ORDER BY requested_for",
      companyId,
      now,
    )) {
      const g = { deps, actor, s, projectId: row.project_id };
      if (now <= dueAt(g, row)) continue;
      atomic(deps.db, () => {
        s.save(requests, { escalated_at: now }, row);
        for (const role of ["QCMGR", "CM"]) {
          const person = s.role(role, row.project_id);
          if (!person || !can(s.person(person.id), requestView, { projectId: row.project_id }))
            continue;
          s.assign(
            "qa-late:" + role + ":" + row.id,
            person.id,
            row.project_id,
            "qa",
            `${row.reference}: not decided in time`,
            `${row.title} · ${row.location}`,
            indiaDay(now),
            requestLink(row.id, row.project_id),
            requestView,
          );
        }
      });
    }
  }
}
// ---------- reading ----------
// Every decision with its evidence, the first one first.
export function decisionViews(g, row) {
  const list = JSON.parse(row.checklist_json),
    sees = may(g, ncrView);
  return decisionsOf(g, row.id).map((d) => {
    const ncr = d.ncr_id && sees ? g.s.find(ncrs, d.ncr_id) : null;
    return {
      id: d.id,
      no: d.no,
      elements: JSON.parse(d.elements_json),
      result: d.result,
      reasonCode: d.reason_code,
      remark: d.remark,
      correction: d.correction,
      by: nameOf(g.s, d.decided_by),
      role: d.role_code,
      startedAt: d.started_at,
      decidedAt: d.decided_at,
      finalizedAt: d.finalized_at,
      distanceM: d.geo_distance_m,
      minutesPast: d.minutes_past,
      late: !!d.late,
      photoIds: JSON.parse(d.photo_ids_json),
      lines: foundLines(list, JSON.parse(d.answers_json)),
      drawings: JSON.parse(d.drawing_refs_json ?? row.drawing_refs_json).map(
        (r) => r.drawingNo + " Rev " + r.revision,
      ),
      ncr: ncr && { id: ncr.id, reference: ncr.reference },
    };
  });
}
// What the page of the inspection needs next to the request: the rules of the
// project, what is still open, and the drawings with their state now.
export function inspectForm(g, row) {
  const inspection = inspectionOf(g, row.id),
    mine =
      waits.includes(row.state) &&
      mayInspect(g, row) &&
      holds(g, inspection?.inspector_id ?? row.inspector_id),
    gives = mayGive(g, row, inspection),
    manager = managerMay(g, row);
  return {
    canInspect: mine,
    canHandOver: gives,
    people: gives
      ? g.s
          .all(
            "SELECT DISTINCT u.id FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.id<>? AND u.deleted_at IS NULL ORDER BY u.name",
            g.projectId,
            g.s.c,
            row.created_by,
          )
          .map(({ id }) => g.s.person(id))
          .filter(
            (p) =>
              p &&
              p.userId !== (inspection?.inspector_id ?? row.inspector_id) &&
              can(p, manager ? inspectCreate : requestApprove, { projectId: g.projectId }),
          )
          .map((p) => ({ id: p.userId, name: p.name }))
      : [],
    ...(mine && {
      // The look of the person who handed it over is not shown as the own one.
      form: inspection?.inspector_id === g.actor.userId ? inspectionPage(g, inspection) : null,
      open: openLines(g, row.id).map((l) => l.element).filter(Boolean),
      photosToDecide: option(g, "rfi_min_photos").decide,
      limitM: option(g, "geo_check_m"),
      // Another line on this inspection only (ERP-110).
      canAdd:
        isEnabled(g.deps.db, checklistFlag, g.deps.config.mode, g.s.c) &&
        !!optionOf(g.s, g.projectId, ownLines),
      site: sitePoints(g),
      hold: row.point_type === "HOLD",
      onReject: option(g, "ncr_on_reject"),
      drawings: shownRefs({
        deps: g.deps,
        actor: g.actor,
        projectId: g.projectId,
        refs: refsOf(row, inspection),
      }),
    }),
  };
}
export const routes = [
  ["post", "/qa/inspection-requests/:id/decide", inspectCreate, decide],
  ["post", "/qa/inspection-requests/:id/witness", consultantWitness, witness],
  ["post", "/qa/inspection-requests/:id/hand-over", requestView, handOver],
  ["post", "/qa/inspections/:id/drawings", inspectCreate, lookAgain],
];
