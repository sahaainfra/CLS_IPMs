// What people see at the site: an unsafe act or condition, or good safe work. The
// party acts on it, another person verifies and closes it. A violation that breaks
// a rule of the schedule carries a warning or a penalty: against the party, never
// from the wage of a worker, and only through the approval steps.
import {
  observationClose,
  observationCreate,
  observationKinds,
  observationStates,
  observationView,
  checkFlag,
  penaltyFlag,
  penaltyPropose,
  penaltyType,
  penaltyView,
  severities,
  slaHours,
} from "../../../shared/hse.js";
import { textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { liveNote } from "../ctr/debitSources.js";
import { notesOf } from "../ctr/debitNotes.js";
import { penaltyTable } from "../ctr/debitWorking.js";
import { isEnabled } from "../core/flags.js";
import { protocolOf } from "../engg/papers.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { photosShown } from "../qa/testFiles.js";
import {
  may,
  nameOf,
  offlineFacts,
  photosOf,
  sameVersion,
  wbsOf,
  wholeOf,
} from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { post, tell } from "./events.js";
import { raiseObservation as raiseForDebit } from "./observations.js";
import { option, penaltiesOn, whilePenaltiesOn } from "./options.js";
import { ruleAt, ruleOf } from "./penaltyRules.js";
import {
  firmName,
  hseRecord,
  hseScope,
  indiaDay,
  linkPhotos,
  momentOf,
  money,
  nearSite,
  nextNumber,
  oneOf,
  onlineOnly,
  partyOf,
} from "./service.js";
import { letterOf, proposeRemovals, removalsOf, writeLetter } from "./warnings.js";
import { workersOf } from "./workers.js";
export const observations = "hse_observations";
const hour = 3600000;
// ---------- raised ----------
// Which time it is that this party breaks this rule, within the days of the option.
function instanceNo(g, partnerId, code, day) {
  const { days } = option(g, "warning_stages");
  return (
    g.s.one(
      "SELECT count(*) n FROM hse_observations WHERE company_id=? AND project_id=? AND responsible_id=? AND rule_code=? AND day>? AND day<=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      partnerId,
      code,
      offset(day, -days),
      day,
    ).n + 1
  );
}
export function raiseObservation(deps, r, key) {
  const { actor, body: b } = r;
  // The records of Subcontracts have no kind. They keep their own door until
  // ERP-121 and ERP-122 take them over.
  if (!b?.kind) return raiseForDebit(deps, r, key);
  const g = hseScope(deps, actor, b.projectId, observationCreate, checkFlag);
  return observationPage(g, raise(g, b, offlineFacts(g, b.offline), key));
}
// One observation inside the save of its caller: from the page, from a line of an
// inspection that is not in place, or from equipment that is over. `from` names it.
export function raise(g, b, late, key, from = {}) {
  const { deps, actor } = g,
    kind = oneOf(b.kind, observationKinds, "Choose what you saw"),
    good = kind === "POSITIVE",
    severity = good ? "LOW" : oneOf(b.severity, severities, "Choose the severity"),
    seen = momentOf(b.seenAt ?? late.made_at ?? instant(deps), "Check the time"),
    day = indiaDay(seen),
    { firm, order } = partyOf(g, b),
    workers = b.workerIds?.length ? workersOf(g, b.workerIds) : [],
    persons = wholeOf(b.persons, "Write how many people", { most: 1000 }) ?? (workers.length || null),
    photos = photosOf(g, b.photoIds),
    due = new Date(Date.parse(seen) + slaHours[severity] * hour).toISOString(),
    asked = b.dueAt ? momentOf(b.dueAt, "Check the time") : due,
    tool = b.equipmentId ? g.s.find("hse_equipment", String(b.equipmentId)) : null,
    permit = b.permitId ? g.s.find("hse_permits", String(b.permitId)) : null;
  check(seen <= instant(deps), 422, "Check the time");
  // The party may get less time than the severity gives, never more.
  check(asked > seen && asked <= due, 422, "The time to act is not longer than the severity gives");
  check(!b.permitId || permit?.project_id === g.projectId, 422, "Choose a permit of this project");
  check(!b.equipmentId || tool?.project_id === g.projectId, 422, "Choose the equipment of this project");
  check(!b.ruleCode || (!good && firm), 422, "A rule is broken by a subcontractor of this project");
  const rule = b.ruleCode ? ruleOf(g, b.ruleCode, order?.id) : null;
  check(!b.ruleCode || rule, 422, "Choose a rule of the schedule");
  check(persons !== 0, 422, "Write how many people");
  return atomic(deps.db, () => {
    const id = g.s.save(observations, {
      project_id: g.projectId,
      reference: nextNumber(g, "OBS", key),
      kind,
      state: good ? "CLOSED" : "OPEN",
      day,
      seen_at: seen,
      due_at: good ? null : asked,
      location: textOf(b.location, "Name the place", { needed: true }),
      finding: textOf(b.finding, "Write what you saw", { needed: true, most: 1000 }),
      severity,
      action_needed: textOf(b.actionNeeded, "The action is too long", { most: 500 }),
      wbs_code: wbsOf(g, b.wbsCode),
      responsible_type: firm ? "SUBCONTRACTOR" : "OURS",
      responsible_id: firm?.partner_id ?? null,
      subcontractor_id: firm?.id ?? null,
      work_order_id: order?.id ?? null,
      permit_id: permit?.id ?? null,
      equipment_id: tool?.id ?? null,
      rule_code: rule?.code ?? null,
      instance_no: rule ? instanceNo(g, firm.partner_id, rule.code, day) : null,
      persons_count: persons,
      worker_ids_json: JSON.stringify(workers.map((w) => w.id)),
      geo_distance_m: g.unplaced ? null : nearSite(g, b.place, option(g, "geo_check_m")),
      ...(good && { closed_at: instant(deps), closed_by: actor.userId }),
      ...late,
      ...from,
    });
    linkPhotos(g, observations, id, photos);
    const row = g.s.find(observations, id);
    tell(g, "observation.raised", row, { id });
    if (rule) breach(g, row, rule, workers, key);
    return row;
  });
}
// A broken rule: the written warning where the time has no amount, or where the project
// has no penalties, and the removal list for a worker who does it again and again.
function breach(g, row, rule, workers, key) {
  if (!isEnabled(g.deps.db, penaltyFlag, g.deps.config.mode, g.actor.companyId)) return;
  const on = option(g, "penalties"),
    working = penaltyWorking(g, row);
  if (!on || working.warning) writeLetter(g, row, rule, on ? unitAt(g, row, rule, row.instance_no + 1).paise : null);
  if (on && rule.removes && option(g, "warning_stages").on) proposeRemovals(g, row, rule, workers, key ?? row.id);
}
const mine = (deps, { actor, params }, right, flag = checkFlag) => {
  const x = hseRecord(deps, actor, observations, params?.id, right, flag);
  check(x.row.kind, 404, "Record not found");
  return x;
};
const page = (g, id) => observationPage(g, g.s.find(observations, id));
// ---------- acted on, and closed by another person ----------
export function actionDone(deps, r) {
  const { row, ...g } = mine(deps, r, observationCreate),
    b = r.body ?? {},
    late = offlineFacts(g, b.offline),
    photos = photosOf(g, b.photoIds);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "OPEN", 409, "The action is done already");
  check(photos.length, 422, "Add a photo of the work");
  return atomic(deps.db, () => {
    g.s.save(
      observations,
      {
        state: "ACTION_DONE",
        action_words: textOf(b.words, "Write what was done", { needed: true, most: 1000 }),
        action_at: late.made_at ?? instant(deps),
        action_by: g.actor.userId,
        action_photo_ids_json: JSON.stringify(photos),
      },
      row,
    );
    linkPhotos(g, observations, row.id, photos);
    return page(g, row.id);
  });
}
// Closed, or open again with the reason when the action is not enough.
export function closeObservation(deps, r) {
  const { row, ...g } = mine(deps, r, observationClose),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "ACTION_DONE", 409, "The action is not done yet");
  check(row.action_by !== g.actor.userId, 403, "Another person verifies the action");
  check(["CLOSE", "REOPEN"].includes(b.result ?? "CLOSE"), 422, "Choose the result");
  return atomic(deps.db, () => {
    if (b.result === "REOPEN")
      g.s.save(
        observations,
        { state: "OPEN", verify_note: textOf(b.remark, "Give a reason", { needed: true, most: 500 }) },
        row,
      );
    else {
      g.s.save(observations, { state: "CLOSED", closed_at: instant(deps), closed_by: g.actor.userId }, row);
      tell(g, "observation.closed", row);
    }
    return page(g, row.id);
  });
}
// ---------- the penalty ----------
// What one person, day or item costs at this time. The table of the work order goes
// before the schedule: its own rules, and the older lines of its terms.
function unitAt(g, row, rule, no) {
  const stages = option(g, "warning_stages").on,
    // Without warning stages the first time costs what the second time costs.
    stage = no >= 3 ? "third" : no === 2 || (rule.warns && !stages) ? "second" : "first",
    order = !rule.work_order_id && row.work_order_id ? g.s.find("ctr_work_orders", row.work_order_id) : null,
    own = order
      ? penaltyTable(order).find((p) =>
          [rule.code, rule.words].some((x) => x.toLowerCase() === p.name.trim().toLowerCase()),
        )
      : null,
    warning = !!rule.warns && stage === "first";
  return {
    warning,
    paise: warning ? 0 : (own?.amountPaise ?? rule[stage + "_paise"]),
    from: own || rule.work_order_id ? "WORK_ORDER" : "SCHEDULE",
    demoRate: !own && !!rule.demo_rate,
  };
}
// How many the record itself has: the persons, or the days from the end of the time to
// act until the action. null: the record does not say it, and the engineer counts.
function countOf(g, row, unit) {
  if (unit === "DEFAULT") return 1;
  if (unit === "WORKER") return row.persons_count;
  if (unit !== "DAY") return null;
  const days = (Date.parse(indiaDay(row.action_at ?? row.closed_at ?? instant(g.deps))) - Date.parse(indiaDay(row.due_at))) / (24 * hour);
  return Math.max(1, days);
}
// The amount as the server works it out: the rule as it was on that day, which time it
// is, and how many people, days or items.
export function penaltyWorking(g, row, count = null) {
  const rule = ruleAt(g, row.rule_code, row.seen_at, row.work_order_id);
  if (!rule) return null;
  const no = row.instance_no ?? 1,
    { warning, paise, from, demoRate } = unitAt(g, row, rule, no),
    most = countOf(g, row, rule.unit),
    times = rule.unit === "DEFAULT" ? 1 : (count ?? most ?? 1);
  return {
    rule: rule.code,
    words: rule.words,
    te: rule.words_te,
    revision: rule.revision,
    instance: no,
    unit: rule.unit,
    unitPaise: paise,
    count: times,
    // What the record has, for the form. The engineer may count less, never more.
    most,
    amountPaise: paise * times,
    warning,
    from,
    demoRate,
    // The third time the worker takes the induction again.
    reinduct: option(g, "warning_stages").on && no >= 3,
  };
}
export function proposePenalty(deps, r, key) {
  const { row, ...g } = mine(deps, r, penaltyPropose, penaltyFlag),
    b = r.body ?? {};
  onlineOnly(b);
  penaltiesOn(g);
  check(row.rule_code && row.responsible_id, 422, "Only a rule that a subcontractor broke has a penalty");
  check(!["PROPOSED", "APPROVED"].includes(row.penalty_state), 409, "This penalty is proposed already");
  // Sent again from My approvals: the count and the amount stay as they were.
  const before = row.penalty_state === "SENT_BACK" ? JSON.parse(row.penalty_working_json) : {},
    working = penaltyWorking(g, row, wholeOf(b.count, "Check the number", { most: 1000 }) || before.count || null);
  check(working, 422, "Choose a rule of the schedule");
  check(!working.warning, 422, "The first time is a written warning and has no amount");
  check(working.most === null || working.count <= working.most, 422, "Not more than the record has");
  const amount = money(b.amountPaise) ?? (before.rule && row.proposed_paise) ?? working.amountPaise,
    reason = textOf(b.reason ?? before.reason, "Give a reason", { needed: amount < working.amountPaise, most: 500 });
  check(amount > 0 && amount <= working.amountPaise, 422, "The penalty is not higher than the schedule gives");
  return atomic(deps.db, () => {
    g.s.save(
      observations,
      {
        penalty_state: "PROPOSED",
        proposed_paise: amount,
        penalty_working_json: JSON.stringify({ ...working, reason, by: g.actor.userId }),
        penalty_sent_back: null,
      },
      row,
    );
    sendForApproval(g, { type: penaltyType, id: row.id, number: row.reference, amount }, key);
    return page(g, row.id);
  });
}
export function decidePenalty(deps, r, key) {
  const { row, ...g } = mine(deps, r, penaltyView, penaltyFlag);
  onlineOnly(r.body);
  return atomic(deps.db, () => {
    act(g, penaltyType, row.id, { action: r.body?.action, comment: r.body?.comment }, key);
    return page(g, row.id);
  });
}
// A cost that goes back to a party without a violation of its own number: the penalty of
// the client, or what we arranged ourselves. Like every penalty it is one closed safety
// record with one debit note. origin: the record whose papers prove it.
export function recoveryRecord(g, { key, origin, firmId, orderId = null, wbs, location, finding, amount }) {
  const at = instant(g.deps);
  return g.s.save(observations, {
    project_id: g.projectId,
    reference: nextNumber(g, "OBS", key),
    kind: "UNSAFE_CONDITION",
    state: "CLOSED",
    day: g.day,
    seen_at: at,
    closed_at: at,
    closed_by: g.actor.userId,
    location,
    finding: finding.slice(0, 1000),
    severity: "MEDIUM",
    wbs_code: wbs,
    responsible_type: "SUBCONTRACTOR",
    responsible_id: g.s.find("ctr_subcontractors", firmId).partner_id,
    subcontractor_id: firmId,
    work_order_id: orderId,
    origin_id: origin,
    proposed_paise: amount,
  });
}
// The penalty is agreed: Subcontracts makes its draft debit note from the record,
// once, and Accounts gets a memo that names the note.
export function recover(g, id, amount, words, posting = "penalty_recovery") {
  const row = g.s.find(observations, id);
  g.s.save(
    observations,
    {
      penalty_state: "APPROVED",
      penalty_paise: amount,
      penalty_reason: words.slice(0, 500),
      recovery_status: "PENDING",
    },
    row,
  );
  tell(g, "penalty.approved", row, { id });
  const note = liveNote(g.s, "SAFETY", id);
  if (note) g.s.save(observations, { debit_note_id: note.id }, g.s.find(observations, id));
  post(g, posting, {
    type: "HSE_OBSERVATION",
    id,
    number: row.reference,
    amountPaise: amount,
    wbsCode: row.wbs_code,
    party: row.responsible_id,
    debitNote: note?.id ?? null,
    memo: true,
  });
  return note;
}
export const penaltyResolver = (deps) => ({
  ...qaPaper(deps, {
    type: penaltyType,
    table: observations,
    stateKey: "penalty_state",
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, penaltyView, penaltyFlag),
    right: penaltyView,
    flag: penaltyFlag,
    waiting: "PROPOSED",
    before: whilePenaltiesOn,
    link: (x) => `/hse/observations?id=${x.doc_id}&project=${x.project_id}`,
    approved(g, row) {
      const w = JSON.parse(row.penalty_working_json);
      recover(g, row.id, row.proposed_paise, `${w.rule} · ${w.words}`);
    },
    returned: (g, row, words) =>
      g.s.save(observations, { penalty_state: "SENT_BACK", penalty_sent_back: words }, row),
    send: proposePenalty,
  }),
  resubmitAmount: (actor, d) =>
    deps.db.prepare("SELECT proposed_paise n FROM hse_observations WHERE id=?").get(d.doc_id).n,
});
// ---------- reading ----------
export function observationRow(g, row) {
  const now = Date.parse(instant(g.deps)),
    past = row.state === "OPEN" ? now - Date.parse(row.due_at) : -1,
    days = past > 0 ? Math.floor(past / (24 * hour)) : 0;
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    kind: row.kind,
    finding: row.finding,
    location: row.location,
    severity: row.severity,
    party: firmName(g, row.subcontractor_id),
    ours: row.responsible_type === "OURS",
    seenAt: row.seen_at,
    dueAt: row.due_at,
    state: row.state,
    stateWord: observationStates[row.state],
    late: past > 0,
    lateDays: days,
    // Overdue: the Safety Engineer. A day later: the Construction Manager too.
    escalated: days >= 1,
    ruleCode: row.rule_code,
    instanceNo: row.instance_no,
  };
}
const workingOf = (row) => (row.penalty_working_json === "{}" ? null : JSON.parse(row.penalty_working_json));
const noteWords = (n) => ({ debitNote: n?.reference ?? null, debitNoteState: n?.status ?? null, bill: n?.bill ?? null });
// The photos of what was seen: every photo of the record but those of the action.
function photosIn(g, row) {
  const after = JSON.parse(row.action_photo_ids_json);
  return g.s
    .all(
      "SELECT file_id FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND kind='PHOTO' AND deleted_at IS NULL ORDER BY created_at,rowid",
      g.s.c,
      observations,
      row.id,
    )
    .map((x) => x.file_id)
    .filter((id) => !after.includes(id));
}
export function observationPage(g, row) {
  const money = may(g, penaltyView);
  return {
    ...observationRow(g, row),
    wbsCode: row.wbs_code,
    workOrder: (row.work_order_id && g.s.find("ctr_work_orders", row.work_order_id)?.reference) || null,
    rule: row.rule_code ? (ruleOf(g, row.rule_code)?.words ?? null) : null,
    actionNeeded: row.action_needed,
    permitId: row.permit_id,
    permit: (row.permit_id && g.s.find("hse_permits", row.permit_id)?.reference) || null,
    inspectionId: row.inspection_id,
    equipment: (row.equipment_id && g.s.find("hse_equipment", row.equipment_id)?.tag) || null,
    metres: row.geo_distance_m,
    pictures: photosShown(g, photosIn(g, row)),
    actionPictures: photosShown(g, JSON.parse(row.action_photo_ids_json)),
    can: {
      act: row.state === "OPEN" && may(g, observationCreate),
      close: row.state === "ACTION_DONE" && row.action_by !== g.actor.userId && may(g, observationClose),
    },
    persons: row.persons_count,
    raisedBy: nameOf(g.s, row.created_by),
    verifyNote: row.verify_note,
    actionWords: row.action_words,
    actionAt: row.action_at,
    actionBy: nameOf(g.s, row.action_by),
    actionPhotoIds: JSON.parse(row.action_photo_ids_json),
    closedAt: row.closed_at,
    closedBy: nameOf(g.s, row.closed_by),
    offline: !!row.entered_offline,
    letter: row.rule_code ? letterOf(g, row.id) : null,
    removals: row.rule_code ? removalsOf(g, row.id) : [],
    ...(money && {
      penalty: {
        state: row.penalty_state ?? "NONE",
        // What the schedule gives now, until it is proposed.
        // null for the record of a client's penalty or of an arrangement: it has no rule.
        working: row.penalty_state ? workingOf(row) : penaltyWorking(g, row),
        on: !!option(g, "penalties"),
        can: {
          propose:
            may(g, penaltyPropose) && !!option(g, "penalties") && !!row.rule_code && !!row.responsible_id && !["PROPOSED", "APPROVED"].includes(row.penalty_state) && !penaltyWorking(g, row)?.warning,
          decide: row.penalty_state === "PROPOSED" && !!protocolOf(g, penaltyType, row.id)?.canAct.includes("approve"),
        },
        proposedPaise: row.proposed_paise,
        approvedPaise: row.penalty_state === "APPROVED" ? row.penalty_paise : null,
        waitingWith: waitingWith(g, penaltyType, row.id),
        sentBack: row.penalty_sent_back,
        ...noteWords(notesOf(g.s, [row.id], instant(g.deps)).get(row.id)),
      },
    }),
  };
}
export const getObservation = (deps, r) => {
  const { row, ...g } = mine(deps, r, observationView);
  return observationPage(g, row);
};
// The lists of the page. ?5 is the moment of the call.
const listRules = {
  open: "(kind IS NOT NULL AND state='OPEN' AND ?5 IS NOT NULL)",
  verify: "(kind IS NOT NULL AND state='ACTION_DONE' AND ?5 IS NOT NULL)",
  overdue: "(kind IS NOT NULL AND state='OPEN' AND due_at<?5)",
  closed: "(kind IN ('UNSAFE_ACT','UNSAFE_CONDITION') AND state='CLOSED' AND ?5 IS NOT NULL)",
  positive: "(kind='POSITIVE' AND ?5 IS NOT NULL)",
};
export function listObservations(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, observationView, checkFlag),
    // The older clients of this list say limit and offset.
    { size, skip } = q.limit === undefined ? pageOf(q) : { size: +q.limit, skip: +(q.offset ?? 0) },
    state = q.state || null,
    words = String(q.q ?? "").trim().slice(0, 100),
    now = instant(deps),
    list = q.list || null;
  if (q.severity) oneOf(q.severity, severities, "Choose the severity");
  check(!list || Object.hasOwn(listRules, list), 422, "Choose a list");
  check(!state || Object.hasOwn(observationStates, state), 422, "Choose a state");
  check([size, skip].every(Number.isSafeInteger) && size > 0 && size <= 200 && skip >= 0, 422, "Check the page");
  const rows = g.s.all(
    `SELECT *,count(*) OVER() total FROM hse_observations WHERE company_id=?1 AND project_id=?2 AND deleted_at IS NULL AND (?3 IS NULL OR state=?3)
       AND (?8='' OR severity=?8) AND (?4='' OR instr(lower(reference||' '||finding||' '||location),lower(?4))>0) AND ${list ? listRules[list] : "?5 IS NOT NULL"}
     ORDER BY ${list === "overdue" ? "due_at," : ""}day DESC,reference DESC LIMIT ?6 OFFSET ?7`,
    g.s.c,
    g.projectId,
    state,
    words,
    now,
    size,
    skip,
    q.severity ?? "",
  );
  return {
    rows: rows.map((x) =>
      x.kind
        ? observationRow(g, x)
        : { id: x.id, projectId: x.project_id, reference: x.reference, finding: x.finding, location: x.location, severity: x.severity, day: x.day, older: true },
    ),
    total: rows[0]?.total ?? 0,
    size,
    counts: g.s.one(
      `SELECT ${Object.entries(listRules)
        .map(([k, rule]) => `coalesce(sum(${rule}),0) "${k}"`)
        .join()} FROM hse_observations WHERE company_id=?1 AND project_id=?2 AND kind IS NOT NULL AND ?5 IS NOT NULL AND deleted_at IS NULL`.replaceAll("?5", "?3"),
      g.s.c,
      g.projectId,
      now,
    ),
    can: { raise: may(g, observationCreate) },
  };
}
// Penalties of a month: what each party was warned of, what was proposed and approved,
// and how far the debit note is. The recovery itself is read from Subcontracts.
export function penaltiesOf(g, month) {
  const found = g.s.all(
      `SELECT o.*,l.id letter FROM hse_observations o LEFT JOIN hse_warning_letters l ON l.observation_id=o.id AND l.deleted_at IS NULL
       WHERE o.company_id=? AND o.project_id=? AND o.rule_code IS NOT NULL AND o.kind IS NOT NULL AND substr(o.day,1,7)=? AND o.deleted_at IS NULL ORDER BY o.day DESC,o.reference DESC`,
      g.s.c,
      g.projectId,
      month,
    ),
    notes = notesOf(g.s, found.map((r) => r.id), instant(g.deps)),
    rows = found.map((r) => {
      const working = r.penalty_state ? workingOf(r) : penaltyWorking(g, r),
        note = notes.get(r.id);
      return {
        ...observationRow(g, r),
        partyId: r.subcontractor_id,
        rule: working?.words ?? null,
        te: working?.te ?? null,
        persons: r.persons_count,
        letterId: r.letter,
        working,
        penaltyState: r.penalty_state ?? "NONE",
        proposedPaise: r.proposed_paise,
        approvedPaise: r.penalty_state === "APPROVED" ? r.penalty_paise : 0,
        waitingWith: r.penalty_state === "PROPOSED" ? waitingWith(g, penaltyType, r.id) : [],
        ...noteWords(note),
        // On a bill that is approved.
        recoveredPaise: note && r.recovery_status === "POSTED" ? note.amount : 0,
      };
    });
  return { rows, ...sums(rows) };
}
export const sums = (rows) => {
  const add = (key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0),
    asked = rows.filter((r) => r.penaltyState === "PROPOSED");
  return {
    instances: rows.length,
    warnings: rows.filter((r) => r.letterId).length,
    proposed: asked.length,
    proposedPaise: asked.reduce((n, r) => n + r.proposedPaise, 0),
    approvedPaise: add("approvedPaise"),
    recoveredPaise: add("recoveredPaise"),
  };
};
export const routes = [
  ["get", "/hse/observations", observationView, listObservations],
  ["post", "/hse/observations", observationCreate, raiseObservation, 201],
  ["get", "/hse/observations/:id", observationView, getObservation],
  ["post", "/hse/observations/:id/action", observationCreate, actionDone],
  ["post", "/hse/observations/:id/close", observationClose, closeObservation],
  ["post", "/hse/observations/:id/penalty", penaltyPropose, proposePenalty, 201],
  ["post", "/hse/observations/:id/penalty/decide", penaltyView, decidePenalty],
];
