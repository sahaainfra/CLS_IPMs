// Incidents and near misses: the two-minute report from the site, who is told, the stop of
// the place after a lost-time injury, what the Safety Engineer finds, the actions with their
// owners, the papers of the state, the cost, and the closure through the approval steps.
import {
  incidentCreate,
  incidentFlag,
  incidentInvestigate,
  incidentKinds,
  incidentType,
  incidentView,
  penaltyApprove,
  safetyCode,
  stopKinds,
} from "../../../shared/hse.js";
import { actionKinds, costParts, incidentLift, incidentsPath, reportTypes, toldRoles } from "../../../shared/hseIncidents.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { liveNote } from "../ctr/debitSources.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { act, qaPaper, sendForApproval } from "../qa/papers.js";
import { may, offlineFacts, photosOf, sameVersion, wbsOf, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { post, tell } from "./events.js";
import { actions, actionsOf, incidentForm, incidentPage, incidents, incidentSites, incidentStats, listIncidents } from "./incidentPage.js";
import { papersFor } from "./incidentRules.js";
import { runningAt, suspend } from "./permits.js";
import {
  budgetLineOf,
  hseRecord,
  hseScope,
  indiaDay,
  linkPaper,
  linkPhotos,
  momentOf,
  money,
  nearSite,
  nextNumber,
  oneOf,
  onlineOnly,
  paperFileOf,
  partyOf,
  personHere,
  placeKey,
} from "./service.js";
import { workersOf } from "./workers.js";
export { incidents };
// Stops what runs at the place. Called with the report and when the kind changes.
function stopPermits(g, row) {
  if (!stopKinds.includes(row.kind) || row.lifted_at) return 0;
  const running = runningAt(g, row.location_key);
  for (const p of running) suspend(g, p, `${row.reference}: ${incidentKinds[row.kind]}`, row.id);
  return running.length;
}
// ---------- who is told ----------
const alertId = (id, who) => `hse-incident:${id}:${who}`;
// The people of the roles that this kind asks for, each once, without the one who reports.
// Each has it on the list of work in their own language.
function tellPeople(g, row) {
  const told = new Set(JSON.parse(row.told_json));
  for (const { user_id: id } of g.s.all(
    "SELECT DISTINCT a.user_id FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id AND u.deleted_at IS NULL WHERE a.company_id=? AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) AND a.role_code IN (SELECT value FROM json_each(?)) ORDER BY u.name",
    g.s.c,
    g.projectId,
    JSON.stringify(toldRoles(row.kind)),
  )) {
    const person = id !== row.created_by && !told.has(id) && g.s.person(id);
    if (!person || !can(person, incidentView, { projectId: g.projectId })) continue;
    g.s.assign(
      alertId(row.id, id),
      id,
      g.projectId,
      "hse",
      `${row.reference} · ${say(person.language, incidentKinds[row.kind])}`,
      `${row.location} · ${row.words}`.slice(0, 300),
      g.day,
      `${incidentsPath}?id=${row.id}&project=${g.projectId}`,
      incidentView,
    );
    told.add(id);
  }
  g.s.save(incidents, { told_json: JSON.stringify([...told]) }, row);
}
function endAlerts(g, row) {
  for (const old of g.s.all(
    "SELECT * FROM ui_work_items WHERE company_id=? AND id IN (SELECT 'hse-incident:'||?||':'||value FROM json_each(?)) AND completed_at IS NULL AND deleted_at IS NULL",
    g.s.c,
    row.id,
    row.told_json,
  ))
    g.s.save("ui_work_items", { completed_at: instant(g.deps) }, old);
}
// ---------- the report ----------
// The codes of the cards as they were typed. An unknown one stops no report: it stays as words.
function peopleOf(g, b) {
  const typed = textOf(b.people, "The text is too long", { most: 300 }),
    parts = (typed ?? "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean),
    known = parts.length
      ? g.s.all(
          "SELECT id,code FROM hse_workers WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND code IN (SELECT value FROM json_each(?))",
          g.s.c,
          g.projectId,
          JSON.stringify(parts.map((x) => x.toUpperCase())),
        )
      : [],
    rest = parts.filter((x) => !known.some((w) => w.code === x.toUpperCase()));
  return {
    ids: [...new Set([...(b.workerIds?.length ? workersOf(g, b.workerIds).map((w) => w.id) : []), ...known.map((w) => w.id)])],
    note: rest.join(", ") || null,
  };
}
// Photos and one voice note come in one list from the phone.
function filesOf(g, ids) {
  const sound = (Array.isArray(ids) ? ids : []).filter(
    (id) =>
      valid(id) &&
      g.s.one(
        "SELECT 1 FROM core_files WHERE company_id=? AND project_id=? AND id=? AND created_by=? AND mime='audio/wav' AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        id,
        g.actor.userId,
      ),
  );
  check(sound.length <= 1, 422, "Add one voice note");
  return { voice: sound[0] ?? null, photos: photosOf(g, sound.length ? ids.filter((id) => !sound.includes(id)) : ids) };
}
export function reportIncident(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, incidentCreate, incidentFlag),
    late = offlineFacts(g, b.offline),
    type = b.type === undefined ? null : oneOf(b.type, reportTypes, "Choose what happened"),
    kind = oneOf(b.kind ?? (type && reportTypes[type].kinds[0]), incidentKinds, "Choose what happened"),
    at = momentOf(b.happenedAt, "Check the time"),
    location = textOf(b.location, "Name the place", { needed: true }),
    people = peopleOf(g, b),
    { voice, photos } = filesOf(g, b.photoIds),
    // The permit that ran at that place and time.
    permit = g.s.one(
      "SELECT id,work_item_id,work_order_id,wbs_code FROM hse_permits WHERE company_id=? AND project_id=? AND location_key=? AND state IN ('APPROVED','SUSPENDED','HANDED_BACK','CLOSED') AND valid_from<=? AND valid_to>? AND deleted_at IS NULL ORDER BY valid_from DESC LIMIT 1",
      g.s.c,
      g.projectId,
      placeKey(location),
      at,
      at,
    ),
    // Or else the work that goes on there.
    item = permit
      ? null
      : g.s
          .all(
            "SELECT id,location FROM site_work_items WHERE company_id=? AND project_id=? AND state='WORKING' AND location IS NOT NULL AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200",
            g.s.c,
            g.projectId,
          )
          .find((x) => placeKey(x.location) === placeKey(location)),
    { firm, order } = partyOf(g, { workOrderId: b.workOrderId ?? (b.subcontractorId ? undefined : permit?.work_order_id) ?? undefined, subcontractorId: b.subcontractorId });
  check(!type || reportTypes[type].kinds.includes(kind), 422, "Choose what happened");
  check(at <= instant(deps), 422, "Check the time");
  return atomic(deps.db, () => {
    const id = g.s.save(incidents, {
      project_id: g.projectId,
      reference: nextNumber(g, "INC", key),
      happened_at: at,
      kind,
      reported_as: type,
      words: textOf(b.words, "Write what happened", { needed: true, most: 1000 }),
      location,
      location_key: placeKey(location),
      geo_distance_m: nearSite(g, b.place, 0),
      wbs_code: wbsOf(g, b.wbsCode ?? permit?.wbs_code ?? undefined),
      subcontractor_id: firm?.id ?? null,
      work_order_id: order?.id ?? null,
      permit_id: permit?.id ?? null,
      work_item_id: permit?.work_item_id ?? item?.id ?? null,
      workers_json: JSON.stringify(people.ids),
      people_note: people.note,
      first_aid: textOf(b.firstAid, "The text is too long", { most: 500 }),
      photo_ids_json: JSON.stringify(photos),
      voice_file_id: voice,
      ...late,
    });
    linkPhotos(g, incidents, id, photos);
    if (voice) linkPaper(g, incidents, id, voice, "VOICE");
    stopPermits(g, g.s.find(incidents, id));
    tellPeople(g, g.s.find(incidents, id));
    const row = g.s.find(incidents, id);
    tell(g, "incident.reported", row, { kind });
    return incidentPage(g, row);
  });
}
const mine = (deps, { actor, params }, right) =>
  hseRecord(deps, actor, incidents, params?.id, right, incidentFlag);
const page = (g, id) => incidentPage(g, g.s.find(incidents, id));
// The papers that the state asks for join the list with their last day, each once.
function addPapers(g, row) {
  const have = JSON.parse(row.statutory_json),
    day = indiaDay(row.happened_at),
    more = papersFor(g, row)
      .filter((r) => !have.some((p) => p.ruleId === r.id))
      .map((r) => ({ ruleId: r.id, form: r.form, dueOn: offset(day, r.withinDays), sentOn: null, ackNo: null, fileId: null }));
  if (more.length) g.s.save(incidents, { statutory_json: JSON.stringify([...have, ...more]) }, row);
}
// The Safety Engineer says what it is and takes the investigation.
export function classify(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {},
    kind = oneOf(b.kind ?? row.kind, incidentKinds, "Choose what happened");
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(["REPORTED", "INVESTIGATING"].includes(row.state), 409, "This incident is being closed");
  // Another word for the injury opens no place that stands still.
  check(!stopKinds.includes(row.kind) || stopKinds.includes(kind) || row.lifted_at, 409, "The Safety Manager lifts the stop first");
  const who = personHere(g, b.investigatorId ?? row.investigator_id ?? g.actor.userId, incidentInvestigate);
  return atomic(deps.db, () => {
    g.s.save(incidents, { kind, investigator_id: who.userId, state: "INVESTIGATING" }, row);
    stopPermits(g, g.s.find(incidents, row.id));
    if (kind !== row.kind) tellPeople(g, g.s.find(incidents, row.id));
    addPapers(g, g.s.find(incidents, row.id));
    // Taken up: only an injury that stopped the place stays on the lists until it is lifted.
    if (!stopKinds.includes(kind)) endAlerts(g, g.s.find(incidents, row.id));
    return page(g, row.id);
  });
}
// ---------- the investigation ----------
const text = (v, most = 500) => textOf(v, "The text is too long", { most });
function papersOf(g, row, b) {
  const old = JSON.parse(row.statutory_json);
  return listOf(b.statutory, "Check the papers", 20).map((x) => {
    const was = old.find((p) => p.fileId && p.fileId === x?.fileId);
    return {
      ruleId: old.some((p) => p.ruleId && p.ruleId === x?.ruleId) ? x.ruleId : null,
      form: textOf(x?.form, "Name the paper", { needed: true }),
      dueOn: dayOf(x.dueOn, "Check the date"),
      sentOn: dayOf(x.sentOn, "Check the date", { latest: g.day }),
      ackNo: textOf(x.ackNo, "Check the number", { most: 80 }),
      fileId: was ? was.fileId : paperFileOf(g, x.fileId, "Add the file again", { needed: false }),
    };
  });
}
function costsOf(b) {
  if (b.costs === undefined) {
    const cost = money(b.costPaise);
    return cost === null ? null : { sum: cost, parts: { FIRST_AID: cost } };
  }
  const parts = Object.fromEntries(Object.keys(costParts).map((k) => [k, money(b.costs?.[k]) ?? 0]).filter(([, v]) => v > 0));
  return { sum: Object.values(parts).reduce((n, v) => n + v, 0), parts };
}
// The cause, what is learnt, the papers for the authorities and the cost. A field that is
// not sent stays as it is. Which form is due, and until when, comes from the rules that the
// Safety Manager entered for the state, or is typed here: the ERP knows none.
export function investigate(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {},
    cost = costsOf(b),
    papers = b.statutory === undefined ? null : papersOf(g, row, b),
    claim = money(b.insurancePaise),
    whys = b.whys === undefined ? null : listOf(b.whys, "Write five whys at most", 5).map((x) => textOf(x, "Write why", { needed: true, most: 300 })),
    timeline =
      b.timeline === undefined
        ? null
        : listOf(b.timeline, "Check the times", 30)
            .map((x) => ({ at: momentOf(x?.at, "Check the time"), words: textOf(x.words, "Write what happened", { needed: true, most: 300 }) }))
            .sort((x, y) => x.at.localeCompare(y.at)),
    statements =
      b.statements === undefined
        ? null
        : listOf(b.statements, "Check the statements", 20).map((x) => ({
            who: textOf(x?.who, "Write who said it", { needed: true, most: 120 }),
            words: textOf(x.words, "Write what was said", { needed: true, most: 1000 }),
          }));
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  check(!timeline || timeline.every((x) => x.at <= instant(deps)), 422, "Check the time");
  check(!cost || !["ASKED", "APPROVED", "RECOVERED"].includes(row.backcharge_state) || cost.sum >= row.backcharge_paise, 409, "The cost is not lower than what is charged back");
  return atomic(deps.db, () => {
    g.s.save(
      incidents,
      {
        cause: text(b.cause, 2000) ?? row.cause,
        lesson: text(b.lesson, 1000) ?? row.lesson,
        wbs_code: b.wbsCode ? wbsOf(g, b.wbsCode) : row.wbs_code,
        insurance_claim_ref: textOf(b.insuranceClaim, "Check the number", { most: 80 }) ?? row.insurance_claim_ref,
        insurer: text(b.insurer, 120) ?? row.insurer,
        ...(claim !== null && { insurance_paise: claim }),
        ...(whys && { whys_json: JSON.stringify(whys) }),
        ...(timeline && { timeline_json: JSON.stringify(timeline) }),
        ...(statements && { statements_json: JSON.stringify(statements) }),
        ...(b.lostDays !== undefined && { lost_days: wholeOf(b.lostDays, "Check the days", { most: 10000 }) }),
        ...(papers && { statutory_json: JSON.stringify(papers) }),
        ...(cost && { cost_paise: cost.sum, costs_json: JSON.stringify(cost.parts) }),
      },
      row,
    );
    const had = JSON.parse(row.statutory_json).map((p) => p.fileId);
    for (const p of papers ?? []) if (p.fileId && !had.includes(p.fileId)) linkPaper(g, incidents, row.id, p.fileId, "PAPER");
    return page(g, row.id);
  });
}
// After the first investigation the Safety Manager lets the work at the place go on. The
// permits stay suspended until fresh checks at the place take them up again.
export function liftStop(deps, r) {
  const { row, ...g } = mine(deps, r, incidentLift),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(stopKinds.includes(row.kind), 409, "Nothing stands still for this incident");
  check(!row.lifted_at, 409, "The stop is lifted already");
  check(row.cause, 422, "Write the cause first");
  return atomic(deps.db, () => {
    g.s.save(
      incidents,
      { lifted_at: instant(deps), lifted_by: g.actor.userId, lift_note: textOf(b.note, "Write why the work may go on", { needed: true, most: 500 }) },
      row,
    );
    const now = g.s.find(incidents, row.id);
    endAlerts(g, now);
    tell(g, "incident.lifted", now, { kind: row.kind });
    return incidentPage(g, now);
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
      kind: oneOf(b.kind ?? "CORRECTIVE", actionKinds, "Choose the kind of action"),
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
// ---------- charged back to the party ----------
// Where the party is responsible and a clause of the contract allows it. The Safety Engineer
// asks, the Project Manager decides, and Subcontracts makes the draft debit note once.
export function askBackcharge(deps, r) {
  const { row, ...g } = mine(deps, r, incidentInvestigate),
    b = r.body ?? {},
    amount = money(b.amountPaise);
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  check(row.subcontractor_id, 422, "No subcontractor is named on this incident");
  check([null, "REFUSED"].includes(row.backcharge_state), 409, "This cost is asked back already");
  check(amount > 0 && amount <= (row.cost_paise ?? 0), 422, "Not more than the cost of the incident");
  return atomic(deps.db, () => {
    g.s.save(
      incidents,
      {
        backcharge_state: "ASKED",
        backcharge_paise: amount,
        backcharge_clause: textOf(b.clause, "Name the clause of the contract", { needed: true, most: 200 }),
        backcharge_note: null,
        backcharge_by: g.actor.userId,
      },
      row,
    );
    return page(g, row.id);
  });
}
export function decideBackcharge(deps, r) {
  const { row, ...g } = mine(deps, r, penaltyApprove),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.backcharge_state === "ASKED", 409, "Nothing waits for a decision here");
  check(row.backcharge_by !== g.actor.userId, 403, "The maker cannot decide the own request");
  check(["approve", "reject"].includes(b.action), 422, "Choose the result");
  return atomic(deps.db, () => {
    const yes = b.action === "approve";
    g.s.save(
      incidents,
      { backcharge_state: yes ? "APPROVED" : "REFUSED", backcharge_note: textOf(b.comment, "Give a reason", { needed: !yes, most: 500 }) },
      row,
    );
    if (yes) {
      const now = g.s.find(incidents, row.id);
      tell(g, "incident.backcharge", now, { id: row.id });
      const note = liveNote(g.s, "INCIDENT", row.id);
      if (note) g.s.save(incidents, { debit_note_id: note.id }, now);
    }
    return page(g, row.id);
  });
}
// ---------- the closure ----------
export function sendClosure(deps, r, key) {
  const { row, ...g } = mine(deps, r, incidentInvestigate);
  onlineOnly(r.body);
  check(row.state === "INVESTIGATING", 409, "Take up this incident first");
  check(row.cause, 422, "Write the cause first");
  check(actionsOf(g, row.id).every((a) => a.done_at), 422, "Every action must be done first");
  check(!row.cost_paise || row.wbs_code, 422, "Choose the WBS code of the cost");
  check(!stopKinds.includes(row.kind) || row.lifted_at, 422, "The Safety Manager lifts the stop first");
  check(row.backcharge_state !== "ASKED", 422, "The Project Manager decides on the back-charge first");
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
  endAlerts(g, row);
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
export const getIncident = (deps, r) => {
  const { row, ...g } = mine(deps, r, incidentView);
  return incidentPage(g, row);
};
export const routes = [
  ["get", "/hse/incidents", incidentView, listIncidents],
  ["post", "/hse/incidents", incidentCreate, reportIncident, 201],
  ["get", "/hse/incidents/stats", incidentView, incidentStats],
  ["get", "/hse/incidents/form", incidentCreate, incidentForm],
  ["get", "/hse/incident-sites", incidentCreate, incidentSites],
  ["get", "/hse/incidents/:id", incidentView, getIncident],
  ["post", "/hse/incidents/:id/classify", incidentInvestigate, classify],
  ["post", "/hse/incidents/:id/investigation", incidentInvestigate, investigate],
  ["post", "/hse/incidents/:id/lift", incidentLift, liftStop],
  ["post", "/hse/incidents/:id/actions", incidentInvestigate, addAction, 201],
  ["post", "/hse/incident-actions/:id/done", incidentView, finishAction],
  ["post", "/hse/incidents/:id/backcharge", incidentInvestigate, askBackcharge],
  ["post", "/hse/incidents/:id/backcharge/decide", penaltyApprove, decideBackcharge],
  ["post", "/hse/incidents/:id/closure", incidentInvestigate, sendClosure],
  ["post", "/hse/incidents/:id/closure/decide", incidentView, decideClosure],
];
