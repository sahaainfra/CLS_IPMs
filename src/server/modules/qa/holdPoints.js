// The planned points of the ITPs, place by place: what is planned, asked for, done or
// waived. The Quality Manager may waive a point with a reason, and open one again that
// was cleared: when the inspection is withdrawn, or when a newer revision of the drawing
// was released. A Quality Engineer asks for a waiver, which the Quality Manager decides
// through the approval engine. The pour card and the plant read the same points, so an opened point
// holds the pour from that moment on.
import {
  noRequestKinds,
  cardView,
  coveringTest,
  holdDecide,
  holdStates,
  itpView,
  neverWaived,
  pointKinds,
  holdsPath,
  pourFlag,
  requestApprove,
  requestType,
  requestView,
} from "../../../shared/qa.js";
import { waiverType } from "../../../shared/qaApprovals.js";
import { on } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { pageOf } from "../inv/requisitions.js";
import { nameOf, sameVersion } from "../site/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { linesAt, pointState } from "./coverage.js";
import { points } from "./itps.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { nextNumber, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
const reasonOf = (value) => {
  const words = textOf(value, "Write the reason", { needed: true });
  check(words.length >= 10, 422, "Write the reason in 10 letters or more");
  return words;
};
const pouredWith = (g, id) =>
  g.s.one(
    `SELECT c.reference FROM qa_pour_card_points x JOIN qa_pour_cards c ON c.id=x.pour_card_id
     WHERE x.company_id=? AND x.point_id=? AND c.state='POURED' AND x.deleted_at IS NULL AND c.deleted_at IS NULL LIMIT 1`,
    g.s.c,
    id,
  )?.reference;
const canWaive = (p) =>
  p.state === "PLANNED" &&
  !noRequestKinds.includes(p.kind) &&
  !(p.point_type === "HOLD" && neverWaived.includes(p.kind));
const canReopen = (p) =>
  ["DONE", "WAIVED"].includes(p.state) && !noRequestKinds.includes(p.kind);
const view = (g, p, requests = new Map()) => {
  const r = requests.get(p.request_id),
    decides = can(g.actor, holdDecide, { projectId: p.project_id }),
    asked = p.state === "PLANNED" ? (waiverOf(g, p.id) ?? null) : null;
  return {
    id: p.id,
    version: p.version,
    itp: p.itp,
    stepNo: p.step_no,
    title: p.title,
    kind: p.kind,
    what: pointKinds[p.kind],
    purpose: p.purpose,
    pointType: p.point_type,
    clearsPour: !!p.clears_pour,
    plannedOn: p.planned_on,
    state: p.state,
    stateWord: holdStates[p.state],
    // A point that is planned again after its inspection was withdrawn has no request
    // that counts, and its old one stays in the history of the requests.
    request: r && p.state !== "PLANNED"
      ? { id: r.id, reference: r.reference, state: r.state, waitingWith: p.state === "REQUESTED" ? waitingWith(g, requestType, r.id) : [] }
      : null,
    waived: p.state === "WAIVED"
      ? { by: nameOf(g.s, p.waived_by), at: p.waived_at, reason: p.waived_reason }
      : null,
    reopened: p.reopened_at && p.state !== "DONE"
      ? { by: nameOf(g.s, p.reopened_by), at: p.reopened_at, reason: p.reopened_reason }
      : null,
    waiver: asked && {
      id: asked.id,
      reference: asked.reference,
      reason: asked.reason,
      by: nameOf(g.s, asked.created_by),
      at: asked.created_at,
      waitingWith: waitingWith(g, waiverType, asked.id),
      canDecide: decides && asked.created_by !== g.actor.userId,
    },
    canWaive: decides && canWaive(p) && !asked,
    // The Quality Engineer asks, the Quality Manager decides.
    canAskWaiver: !decides && canWaive(p) && !asked && can(g.actor, requestApprove, { projectId: p.project_id }),
    canReopen: decides && canReopen(p) && !pouredWith(g, p.id),
  };
};
const mine = (deps, r) => qaRecord(deps, r.actor, points, r.params?.id, holdDecide, pourFlag);
const itpOf = (g, p) => ({ ...p, itp: g.s.find("qa_itps", p.itp_id).reference });
export function waivePoint(deps, r) {
  const { row, ...g } = mine(deps, r);
  onlineOnly(r.body);
  sameVersion(row, r.body, () => view(g, itpOf(g, row)));
  const reason = reasonOf(r.body?.reason);
  waivable(row);
  check(!waiverOf(g, row.id), 409, "A Quality Engineer asked for this waiver. Decide that one");
  return atomic(deps.db, () => {
    waive(g, row, reason);
    return view(g, itpOf(g, g.s.find(points, row.id)));
  });
}
// Reinforcement and the cleaning of a bore are always inspected.
function waivable(row) {
  check(
    !(row.point_type === "HOLD" && neverWaived.includes(row.kind)),
    422,
    "This hold point can never be waived",
  );
  check(
    !noRequestKinds.includes(row.kind),
    422,
    row.kind === coveringTest ? "The test answers this step" : "The pour card answers this step",
  );
  check(row.state === "PLANNED", 409, "Only a point that nobody asked for can be waived");
}
const waive = (g, row, reason) =>
  g.s.save(
    points,
    { state: "WAIVED", waived_by: g.actor.userId, waived_at: instant(g.deps), waived_reason: reason },
    row,
  );
// ---------- a waiver that a Quality Engineer asks for ----------
const waivers = "qa_waivers",
  waiverOf = (g, pointId) =>
    g.s.one(
      "SELECT * FROM qa_waivers WHERE company_id=? AND point_id=? AND state='WAITING' AND deleted_at IS NULL",
      g.s.c,
      pointId,
    );
export function askWaiver(deps, { actor, body: b = {} }, key) {
  const { row, ...g } = qaRecord(deps, actor, points, b.pointId, requestApprove, pourFlag);
  onlineOnly(b);
  sameVersion(row, b, () => view(g, itpOf(g, row)));
  const reason = reasonOf(b.reason);
  waivable(row);
  check(!waiverOf(g, row.id), 409, "This waiver waits for the Quality Manager already");
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "PWV", key),
      id = g.s.save(waivers, { project_id: g.projectId, reference, point_id: row.id, reason });
    sendForApproval(g, { type: waiverType, id, number: reference }, key + "-send");
    return view(g, itpOf(g, row));
  });
}
// The maker sends a waiver again that came back. Its reason stays.
function sendWaiver(deps, r, key) {
  const { row, ...g } = qaRecord(deps, r.actor, waivers, r.params?.id, requestApprove, pourFlag);
  check(row.created_by === r.actor.userId, 403, "Only the maker can do this");
  check(row.state === "RETURNED", 409, "This waiver is on its way");
  waivable(g.s.find(points, row.point_id));
  check(!waiverOf(g, row.point_id), 409, "This waiver waits for the Quality Manager already");
  return atomic(deps.db, () => {
    g.s.save(waivers, { state: "WAITING", sent_back: null }, row);
    sendForApproval(g, { type: waiverType, id: row.id, number: row.reference }, key + "-send");
  });
}
export function decideWaiver(deps, r, key) {
  const { row, ...g } = qaRecord(deps, r.actor, waivers, r.params?.id, holdDecide, pourFlag);
  onlineOnly(r.body);
  check(["approve", "return"].includes(r.body?.action), 422, "Choose Approve or Send back");
  return atomic(deps.db, () => {
    act(g, waiverType, row.id, r.body, key);
    return view(g, itpOf(g, g.s.find(points, row.point_id)));
  });
}
export const waiverResolver = (deps) =>
  qaPaper(deps, {
    type: waiverType,
    table: waivers,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, cardView, pourFlag),
    right: cardView,
    flag: pourFlag,
    waiting: "WAITING",
    link: (x) => holdsPath + "?project=" + x.project_id,
    // The point may have been asked for in the meantime.
    before: (g, row, { action }) => action === "approve" && waivable(g.s.find(points, row.point_id)),
    approved(g, row) {
      waive(g, g.s.find(points, row.point_id), row.reason);
      g.s.save(waivers, { state: "APPROVED" }, row);
    },
    returned: (g, row, words) => g.s.save(waivers, { state: "RETURNED", sent_back: words }, row),
    send: sendWaiver,
  });
// The lines that cleared the point are kept with their dates and do not count any more.
// `old` names those that open again; the others stay as they are.
function openAgain(g, row, reason, old = () => true) {
  const lines = linesAt(g, [row.id]).get(row.id) ?? [],
    gone = lines.filter((l) => l.state === "CLEARED" && old(l));
  for (const l of gone)
    g.s.save("qa_request_lines", { state: "RETAKEN" }, g.s.find("qa_request_lines", l.line_id));
  const state = pointState(row, lines.filter((l) => !gone.includes(l)));
  g.s.save(
    points,
    {
      state,
      done_at: state === "DONE" ? row.done_at : null,
      reopened_by: g.actor.userId,
      reopened_at: instant(g.deps),
      reopened_reason: reason,
    },
    row,
  );
}
export function reopenPoint(deps, r) {
  const { row, ...g } = mine(deps, r);
  onlineOnly(r.body);
  sameVersion(row, r.body, () => view(g, itpOf(g, row)));
  const reason = reasonOf(r.body?.reason),
    poured = pouredWith(g, row.id);
  check(canReopen(row), 409, "Only a point that is done or waived can be opened again");
  check(!poured, 409, `${poured} is poured already`);
  return atomic(deps.db, () => {
    openAgain(g, row, reason);
    return view(g, itpOf(g, g.s.find(points, row.id)));
  });
}
// What was inspected on a revision that is no longer in force, and waits for a pour that
// did not end yet, is looked at again.
function revisionGone(e, actor, deps, reason) {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId: e.projectId, day: today(deps) },
    rows = s.all(
      `SELECT DISTINCT p.* FROM qa_planned_points p JOIN qa_request_lines l ON l.point_id=p.id AND l.state='CLEARED' AND l.deleted_at IS NULL
        JOIN qa_inspection_requests r ON r.id=l.request_id LEFT JOIN qa_request_decisions d ON d.id=l.decision_id
        JOIN json_each(coalesce(d.drawing_refs_json,r.drawing_refs_json)) x ON json_extract(x.value,'$.revisionId')=?
       WHERE p.company_id=? AND p.project_id=? AND p.clears_pour=1 AND p.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM qa_pour_card_points c JOIN qa_pour_cards k ON k.id=c.pour_card_id AND k.state='POURED' WHERE c.point_id=p.id AND c.deleted_at IS NULL)`,
      e.revisionId,
      s.c,
      e.projectId,
    );
  for (const p of rows)
    openAgain(g, p, reason, (l) =>
      JSON.parse(l.drawing_refs_json).some((d) => d.revisionId === e.revisionId),
    );
}
on("engg.revision.superseded", (e, actor, deps) =>
  revisionGone(e, actor, deps, `${e.drawingNo} Rev ${e.byRevision} was released`),
);
// ERP-087: a revision can be taken back without a newer one.
on("engg.revision.withdrawn", (e, actor, deps) =>
  revisionGone(e, actor, deps, `${e.drawingNo} Rev ${e.revision} was withdrawn`),
);
// ---------- the list ----------
export function listHoldPoints(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, cardView, pourFlag),
    s = store(deps, actor),
    { size, skip } = pageOf({ ...q, size: q.size ?? 20 }),
    from = dayOf(q.from || undefined, "Check the date"),
    to = dayOf(q.to || undefined, "Check the date"),
    search = textOf(q.q || undefined, "Check the search", { most: 100 });
  check(!from || !to || from <= to, 422, "The first day is after the last day");
  check(!q.state || Object.hasOwn(holdStates, q.state), 422, "Choose a state");
  const like = search ? "%" + search.replace(/[\\%_]/g, "\\$&") + "%" : null,
    codes = JSON.stringify(projects.map((p) => p.code)),
    // One place of the work: its WBS code, its location and its activity.
    places = s.all(
      `SELECT p.project_id,p.wbs_code,p.location_key,p.activity_id,min(p.location) location,min(p.planned_on) planned_on,count(*) OVER() total FROM qa_planned_points p
       WHERE p.company_id=?1 AND p.project_id IN (SELECT value FROM json_each(?2)) AND p.deleted_at IS NULL
         AND (?3 IS NULL OR p.wbs_code=?3 OR substr(p.wbs_code,1,length(?3)+1)=?3||'.')
         AND (?4 IS NULL OR p.planned_on>=?4) AND (?5 IS NULL OR p.planned_on<=?5) AND (?6 IS NULL OR p.state=?6)
         AND (?7 IS NULL OR p.location LIKE ?7 ESCAPE '\\' OR p.wbs_code LIKE ?7 ESCAPE '\\' OR p.title LIKE ?7 ESCAPE '\\')
       GROUP BY p.project_id,p.wbs_code,p.location_key,p.activity_id ORDER BY max(p.updated_at) DESC,p.location_key LIMIT ?8 OFFSET ?9`,
      s.c,
      codes,
      q.wbs || null,
      from ?? null,
      to ?? null,
      q.state || null,
      like,
      size,
      skip,
    ),
    keyOf = (x) => [x.project_id, x.wbs_code, x.location_key, x.activity_id ?? ""].join("|"),
    keys = JSON.stringify(places.map(keyOf)),
    rows = s.all(
      `SELECT p.*,i.reference itp FROM qa_planned_points p JOIN qa_itps i ON i.id=p.itp_id
       WHERE p.company_id=? AND p.project_id||'|'||p.wbs_code||'|'||p.location_key||'|'||coalesce(p.activity_id,'') IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY i.reference,p.sequence`,
      s.c,
      keys,
    ),
    ids = JSON.stringify(rows.map((p) => p.id)),
    requests = new Map(
      s
        .all(
          "SELECT id,reference,state FROM qa_inspection_requests WHERE company_id=? AND id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
          s.c,
          JSON.stringify(rows.map((p) => p.request_id).filter(Boolean)),
        )
        .map((x) => [x.id, x]),
    ),
    cardsAt = new Map(
      s
        .all(
          `SELECT x.point_id,c.id,c.reference FROM qa_pour_card_points x JOIN qa_pour_cards c ON c.id=x.pour_card_id
           WHERE x.company_id=? AND x.point_id IN (SELECT value FROM json_each(?)) AND x.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.created_at`,
          s.c,
          ids,
        )
        .map((x) => [x.point_id, { id: x.id, reference: x.reference }]),
    ),
    names = new Map(
      s
        .all(
          "SELECT project_id,code,name FROM proj_wbs WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
          s.c,
          codes,
        )
        .map((x) => [x.project_id + "|" + x.code, x.name]),
    ),
    steps = Map.groupBy(rows, keyOf);
  return {
    rows: places.map((x) => {
      const list = steps.get(keyOf(x)),
        g = { deps, actor, s, projectId: x.project_id },
        elements = [...new Set(list.flatMap((p) => JSON.parse(p.elements_json)))];
      return {
        key: keyOf(x),
        projectId: x.project_id,
        wbsCode: x.wbs_code,
        wbsName: names.get(x.project_id + "|" + x.wbs_code) ?? null,
        location: list[0].location,
        elements,
        card: list.map((p) => cardsAt.get(p.id)).find(Boolean) ?? null,
        steps: list.map((p) => view(g, p, requests)),
      };
    }),
    total: places[0]?.total ?? 0,
    size,
    seesRequests: can(actor, requestView),
    seesPlans: can(actor, itpView),
  };
}
export const routes = [
  ["get", "/qa/hold-points", cardView, listHoldPoints],
  ["post", "/qa/hold-points/:id/waive", holdDecide, waivePoint],
  ["post", "/qa/waivers", requestApprove, askWaiver, 201],
  ["post", "/qa/waivers/:id/decide", holdDecide, decideWaiver],
  ["post", "/qa/hold-points/:id/reopen", holdDecide, reopenPoint],
];
