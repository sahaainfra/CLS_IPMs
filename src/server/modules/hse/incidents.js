// Incidents and near misses: the short report from the site, what the Safety
// Engineer finds, the actions with their owners, and the closure through the
// approval steps. A lost-time injury or a fatality stops the permits at the place.
import {
  costView,
  incidentCreate,
  incidentFlag,
  incidentInvestigate,
  incidentKinds,
  incidentStates,
  incidentType,
  incidentView,
  safetyCode,
  stopKinds,
} from "../../../shared/hse.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { may, nameOf, offlineFacts, photosOf, sameVersion, wbsOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { post, tell } from "./events.js";
import { permits, runningAt, suspend } from "./permits.js";
import {
  budgetLineOf,
  firmName,
  hseRecord,
  hseScope,
  linkPhotos,
  momentOf,
  money,
  nextNumber,
  oneOf,
  onlineOnly,
  partyOf,
  personHere,
  placeKey,
} from "./service.js";
import { workersOf } from "./workers.js";
export const incidents = "hse_incidents";
const actions = "hse_incident_actions";
// Stops what runs at the place. Called with the report and when the kind changes.
function stopPermits(g, row) {
  if (!stopKinds.includes(row.kind)) return 0;
  const running = runningAt(g, row.location_key);
  for (const p of running) suspend(g, p, `${row.reference}: ${incidentKinds[row.kind]}`, row.id);
  return running.length;
}
export function reportIncident(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, incidentCreate, incidentFlag),
    late = offlineFacts(g, b.offline),
    kind = oneOf(b.kind, incidentKinds, "Choose what happened"),
    at = momentOf(b.happenedAt, "Check the time"),
    location = textOf(b.location, "Name the place", { needed: true }),
    { firm, order } = partyOf(g, b),
    workers = b.workerIds?.length ? workersOf(g, b.workerIds) : [],
    photos = photosOf(g, b.photoIds),
    // The permit that ran at that place and time.
    permit = g.s.one(
      "SELECT id FROM hse_permits WHERE company_id=? AND project_id=? AND location_key=? AND state IN ('APPROVED','SUSPENDED','HANDED_BACK','CLOSED') AND valid_from<=? AND valid_to>? AND deleted_at IS NULL ORDER BY valid_from DESC LIMIT 1",
      g.s.c,
      g.projectId,
      placeKey(location),
      at,
      at,
    );
  check(at <= instant(deps), 422, "Check the time");
  return atomic(deps.db, () => {
    const id = g.s.save(incidents, {
      project_id: g.projectId,
      reference: nextNumber(g, "INC", key),
      happened_at: at,
      kind,
      words: textOf(b.words, "Write what happened", { needed: true, most: 1000 }),
      location,
      location_key: placeKey(location),
      wbs_code: wbsOf(g, b.wbsCode),
      subcontractor_id: firm?.id ?? null,
      work_order_id: order?.id ?? null,
      permit_id: permit?.id ?? null,
      workers_json: JSON.stringify(workers.map((w) => w.id)),
      first_aid: textOf(b.firstAid, "The text is too long", { most: 500 }),
      photo_ids_json: JSON.stringify(photos),
      ...late,
    });
    linkPhotos(g, incidents, id, photos);
    const row = g.s.find(incidents, id);
    stopPermits(g, row);
    tell(g, "incident.reported", row, { kind });
    return incidentPage(g, row);
  });
}
const mine = (deps, { actor, params }, right) =>
  hseRecord(deps, actor, incidents, params?.id, right, incidentFlag);
const page = (g, id) => incidentPage(g, g.s.find(incidents, id));
// The Safety Engineer says what it is and takes the investigation.
export function classify(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(["REPORTED", "INVESTIGATING"].includes(row.state), 409, "This incident is being closed");
  const who = personHere(g, b.investigatorId ?? g.actor.userId, incidentInvestigate);
  return atomic(deps.db, () => {
    g.s.save(
      incidents,
      {
        kind: oneOf(b.kind ?? row.kind, incidentKinds, "Choose what happened"),
        investigator_id: who.userId,
        state: "INVESTIGATING",
      },
      row,
    );
    stopPermits(g, g.s.find(incidents, row.id));
    return page(g, row.id);
  });
}
// The cause, what is learnt, the papers for the authorities and the cost. Which
// form is due, and until when, is entered here for each state: the ERP knows none.
export function investigate(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {},
    cost = money(b.costPaise),
    papers =
      b.statutory === undefined
        ? null
        : listOf(b.statutory, "Check the papers", 20).map((x) => ({
            form: textOf(x?.form, "Name the paper", { needed: true }),
            dueOn: dayOf(x.dueOn, "Check the date"),
            sentOn: dayOf(x.sentOn, "Check the date", { latest: g.day }),
          }));
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  return atomic(deps.db, () => {
    g.s.save(
      incidents,
      {
        cause: textOf(b.cause, "The text is too long", { most: 2000 }) ?? row.cause,
        lesson: textOf(b.lesson, "The text is too long", { most: 1000 }) ?? row.lesson,
        wbs_code: b.wbsCode ? wbsOf(g, b.wbsCode) : row.wbs_code,
        insurance_claim_ref:
          textOf(b.insuranceClaim, "Check the number", { most: 80 }) ?? row.insurance_claim_ref,
        ...(papers && { statutory_json: JSON.stringify(papers) }),
        ...(cost !== null && { cost_paise: cost }),
      },
      row,
    );
    return page(g, row.id);
  });
}
export function addAction(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {},
    owner = personHere(g, b.ownerId, incidentView),
    due = dayOf(b.dueOn, "Check the date", { needed: true });
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  check(owner, 422, "Choose a person of this project");
  check(due >= g.day, 422, "Check the date");
  return atomic(deps.db, () => {
    g.s.save(actions, {
      project_id: g.projectId,
      incident_id: row.id,
      words: textOf(b.words, "Write what is to be done", { needed: true, most: 500 }),
      owner_id: owner.userId,
      due_on: due,
    });
    return page(g, row.id);
  });
}
export function finishAction(deps, { actor, params, body: b }) {
  const { row, ...g } = hseRecord(deps, actor, actions, params?.id, incidentView, incidentFlag);
  check(row.owner_id === actor.userId || may(g, incidentInvestigate), 403, "Safety access denied");
  check(!row.done_at, 409, "The action is done already");
  return atomic(deps.db, () => {
    g.s.save(
      actions,
      { done_at: instant(deps), done_note: textOf(b?.note, "Write what was done", { needed: true, most: 500 }) },
      row,
    );
    return page(g, row.incident_id);
  });
}
const actionsOf = (g, id) =>
  g.s.all(
    "SELECT a.*,u.name owner FROM hse_incident_actions a JOIN iam_users u ON u.id=a.owner_id WHERE a.company_id=? AND a.incident_id=? AND a.deleted_at IS NULL ORDER BY a.due_on,a.created_at",
    g.s.c,
    id,
  );
export function sendClosure(deps, r, key) {
  const { row, ...g } = mine(deps, r, incidentInvestigate);
  onlineOnly(r.body);
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  check(row.cause, 422, "Write the cause first");
  check(actionsOf(g, row.id).every((a) => a.done_at), 422, "Every action must be done first");
  check(!row.cost_paise || row.wbs_code, 422, "Choose the WBS code of the cost");
  return atomic(deps.db, () => {
    g.s.save(incidents, { state: "CLOSURE_REVIEW", sent_back: null }, row);
    sendForApproval(g, { type: incidentType, id: row.id, number: row.reference }, key);
    return page(g, row.id);
  });
}
export function decideClosure(deps, r, key) {
  const { row, ...g } = mine(deps, r, incidentView);
  onlineOnly(r.body);
  return atomic(deps.db, () => {
    act(g, incidentType, row.id, { action: r.body?.action, comment: r.body?.comment }, key);
    return page(g, row.id);
  });
}
function closed(g, row) {
  const cost = row.cost_paise ?? 0;
  g.s.save(
    incidents,
    { state: "CLOSED", closed_at: instant(g.deps), posted_cost_paise: cost },
    row,
  );
  tell(g, "incident.closed", row, { kind: row.kind });
  if (cost)
    post(g, "incident_cost", {
      type: "HSE_INCIDENT",
      id: row.id,
      number: row.reference,
      amountPaise: cost,
      wbsCode: row.wbs_code,
      costCode: safetyCode,
      budgetLine: budgetLineOf(g, row.wbs_code),
      insuranceClaim: row.insurance_claim_ref,
      poorSafety: true,
    });
}
export const incidentResolver = (deps) =>
  qaPaper(deps, {
    type: incidentType,
    table: incidents,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, incidentView, incidentFlag),
    right: incidentView,
    flag: incidentFlag,
    waiting: "CLOSURE_REVIEW",
    link: (x) => `/hse/incidents?id=${x.doc_id}&project=${x.project_id}`,
    context: (actor, projectId, id) => ({
      serious: stopKinds.includes(
        hseScope(deps, actor, projectId, incidentView, incidentFlag).s.find(incidents, id).kind,
      ),
    }),
    approved: closed,
    returned: (g, row, words) => g.s.save(incidents, { state: "INVESTIGATING", sent_back: words }, row),
    send: sendClosure,
  });
// ---------- reading ----------
export const incidentRow = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  reference: row.reference,
  happenedAt: row.happened_at,
  kind: row.kind,
  kindWord: incidentKinds[row.kind],
  words: row.words,
  location: row.location,
  party: firmName(g, row.subcontractor_id),
  state: row.state,
  stateWord: incidentStates[row.state],
  waitingWith: row.state === "CLOSURE_REVIEW" ? waitingWith(g, incidentType, row.id) : [],
});
export const incidentPage = (g, row) => ({
  ...incidentRow(g, row),
  wbsCode: row.wbs_code,
  permit: row.permit_id ? g.s.find(permits, row.permit_id).reference : null,
  workerIds: JSON.parse(row.workers_json),
  firstAid: row.first_aid,
  photoIds: JSON.parse(row.photo_ids_json),
  reportedBy: nameOf(g.s, row.created_by),
  investigator: nameOf(g.s, row.investigator_id),
  cause: row.cause,
  lesson: row.lesson,
  statutory: JSON.parse(row.statutory_json),
  insuranceClaim: row.insurance_claim_ref,
  ...(may(g, costView) && { costPaise: row.cost_paise, postedPaise: row.posted_cost_paise }),
  sentBack: row.sent_back,
  closedAt: row.closed_at,
  offline: !!row.entered_offline,
  actions: actionsOf(g, row.id).map((a) => ({
    id: a.id,
    words: a.words,
    owner: a.owner,
    dueOn: a.due_on,
    doneAt: a.done_at,
    late: !a.done_at && a.due_on < g.day,
  })),
});
export const getIncident = (deps, r) => {
  const { row, ...g } = mine(deps, r, incidentView);
  return incidentPage(g, row);
};
export function listIncidents(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, incidentView, incidentFlag),
    { size, skip } = pageOf(q),
    rows = g.s.all(
      "SELECT *,count(*) OVER() total FROM hse_incidents WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY happened_at DESC,id LIMIT ? OFFSET ?",
      g.s.c,
      g.projectId,
      size,
      skip,
    );
  return { rows: rows.map((r) => incidentRow(g, r)), total: rows[0]?.total ?? 0, size };
}
export const routes = [
  ["get", "/hse/incidents", incidentView, listIncidents],
  ["post", "/hse/incidents", incidentCreate, reportIncident, 201],
  ["get", "/hse/incidents/:id", incidentView, getIncident],
  ["post", "/hse/incidents/:id/classify", incidentInvestigate, classify],
  ["post", "/hse/incidents/:id/investigation", incidentInvestigate, investigate],
  ["post", "/hse/incidents/:id/actions", incidentInvestigate, addAction, 201],
  ["post", "/hse/incident-actions/:id/done", incidentView, finishAction],
  ["post", "/hse/incidents/:id/closure", incidentInvestigate, sendClosure],
  ["post", "/hse/incidents/:id/closure/decide", incidentView, decideClosure],
];
