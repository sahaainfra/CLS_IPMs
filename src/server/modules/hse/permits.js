// The permit to work: asked for from the work, issued at the place by the Safety
// Engineer, authorised by the Construction Manager when it is of high risk, handed
// back and closed. Every check runs when it is asked for and again at each
// decision, and every refusal stands in the log of the gates.
import { randomUUID } from "node:crypto";
import {
  extensionType,
  observationCreate,
  gasLimits,
  permitAuthorise,
  permitCodes,
  permitCreate,
  permitFlag,
  permitIssue,
  permitNow,
  permitRules,
  permitStates,
  permitTimes,
  permitType,
  permitView,
  permitWaiting,
  requestFromDesk,
} from "../../../shared/hse.js";
import { doneStates } from "../../../shared/site.js";
import { attachDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import {
  activityOf,
  may,
  nameOf,
  offlineFacts,
  orderItemOf,
  photosOf,
  sameVersion,
  wbsOf,
} from "../site/service.js";
import { openItem } from "../site/workItems.js";
import { atomic, instant } from "../updates/store.js";
import { linesFor, permitAnswers } from "./checklistSettings.js";
import { liftingMachines, machineFaults, machinesOf, scaffoldFaults } from "./checks.js";
import { tell } from "./events.js";
import { option } from "./options.js";
import { isHighRisk, typeOf } from "./permitTypes.js";
import { crewOfWork, jsaFor } from "./jsa.js";
import { hiraOf, permitNeeds } from "./needs.js";
import {
  budgetLineOf,
  firmName,
  hseProjects,
  hseRecord,
  hseScope,
  indiaDay,
  linkPhotos,
  logGate,
  momentOf,
  nearSite,
  nextNumber,
  onlineOnly,
  partyOf,
  personHere,
  placeKey,
  refuse,
} from "./service.js";
import { stopAt, stopWords } from "./incidentStops.js";
import { endWarning } from "./permitBoard.js";
import { permitPage } from "./permitPage.js";
import { ppeMissing } from "./ppeKits.js";
import { raise } from "./violations.js";
import { workerFaults, workersOf } from "./workers.js";
export const permits = "hse_permits",
  extensions = "hse_permit_extensions";
const crew = "hse_permit_workers",
  minute = 60000,
  hour = 60 * minute;
const live = "'REQUESTED','ISSUED','APPROVED','SUSPENDED'";
// ---------- what stops a permit ----------
export const crewOf = (g, id, state = "NAMED") =>
  g.s.all(
    "SELECT w.*,p.id row_id,p.reason FROM hse_permit_workers p JOIN hse_workers w ON w.id=p.worker_id WHERE p.company_id=? AND p.permit_id=? AND p.state=? AND p.deleted_at IS NULL ORDER BY w.code",
    g.s.c,
    id,
    state,
  );
// Everything that is wrong with a permit now, in words. p has the columns of the
// permit; issuing adds the gas test and the isolation. No option passes a row here.
export function permitFaults(g, p, type, { deciding = false } = {}) {
  const at = instant(g.deps),
    out = [],
    // After a lost-time injury nothing goes on here until the Safety Manager says so.
    stop = stopAt(g, p.location_key);
  if (stop) out.push(stopWords(stop));
  const conflicts = JSON.parse(type.conflicts_json);
  if (conflicts.length) {
    const other = g.s.one(
      `SELECT reference FROM hse_permits WHERE company_id=? AND project_id=? AND location_key=? AND id<>? AND state IN (${live}) AND valid_from<? AND valid_to>?
         AND type_code IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL LIMIT 1`,
      g.s.c,
      g.projectId,
      p.location_key,
      p.id ?? "",
      p.valid_to,
      p.valid_from,
      type.conflicts_json,
    );
    if (other) out.push(`${other.reference} is at the same place and time`);
  }
  // A permit that is over and not handed back stops the next one of the supervisor.
  const late = g.s.one(
    "SELECT reference FROM hse_permits WHERE company_id=? AND project_id=? AND location_key=? AND supervisor_id=? AND id<>? AND state IN ('APPROVED','SUSPENDED','HANDED_BACK') AND handback_due_at<? AND deleted_at IS NULL ORDER BY handback_due_at LIMIT 1",
    g.s.c,
    g.projectId,
    p.location_key,
    p.supervisor_id,
    p.id ?? "",
    at,
  );
  if (late) out.push(`Hand back and close ${late.reference} first`);
  // Work of the desk needs its approved HIRA for every permit, also for general work.
  if ((p.high_risk || p.work_item_id) && !hiraOf(g, { activityId: p.activity_id, wbsCode: p.wbs_code }))
    out.push("Approve the HIRA of this activity first");
  if (p.high_risk) {
    const jsa = p.jsa_id && g.s.find("hse_jsa", p.jsa_id);
    if (jsa?.state !== "APPROVED") out.push("Release the JSA of this work first");
  }
  const machines = JSON.parse(p.machine_ids_json);
  if (type.code === "LFT") {
    if (!machines.length) out.push("Name the crane");
    else out.push(...machineFaults(g, machines, indiaDay(p.valid_to)));
  }
  if (type.code === "WAH") out.push(...scaffoldFaults(g, JSON.parse(p.scaffold_tags_json)));
  if (deciding) {
    if (type.gas_test) {
      const test = JSON.parse(p.gas_tests_json).at(-1);
      if (!test) out.push("Enter the gas test");
      else if (Date.parse(at) - Date.parse(test.at) > permitRules.gasTestMaxAgeMinutes * minute)
        out.push(`The gas test is older than ${permitRules.gasTestMaxAgeMinutes} minutes`);
      else if (!test.ok) out.push("The gas test is outside the limits");
    }
    if (type.isolation && !JSON.parse(p.isolations_json).length)
      out.push("Enter the isolation with its lock number");
    if (at >= p.valid_to) out.push("The time of this permit is over");
    const named = shownRefs({
        deps: g.deps,
        actor: g.actor,
        projectId: g.projectId,
        refs: JSON.parse(p.drawing_refs_json),
      }),
      gone = named.find((r) => r.withdrawnAt),
      old = named.find((r) => r.supersededAt);
    if (gone) out.push("This drawing was withdrawn. Ask the Document Controller which one to use: " + gone.drawingNo);
    if (old) out.push("The drawing changed. Look at the new one before you decide: " + old.drawingNo);
  }
  return out;
}
// ---------- asking for a permit ----------
export function workOf(g, b, { placed = true } = {}) {
  const { item } = b.workItemId ? openItem(g.deps, g.actor, b.workItemId) : {};
  check(!item || item.project_id === g.projectId, 404, "Record not found");
  check(!item || !doneStates.includes(item.state), 422, "This work is finished");
  check(
    !item || (may(g, requestFromDesk) && option(g, "permit_from_desk")),
    422,
    "Permits from the work desk are switched off",
  );
  const activity = activityOf(g, b.activityId ?? item?.activity_id),
    order = item?.work_order_item_id ? orderItemOf(g, item.work_order_item_id)?.order : null;
  return {
    item,
    activity,
    wbs: wbsOf(g, b.wbsCode ?? item?.wbs_code ?? activity?.wbs_code),
    location: textOf(b.location ?? item?.location, "Name the place", { needed: placed }),
    ...partyOf(g, {
      workOrderId: b.workOrderId ?? order?.id,
      subcontractorId: b.subcontractorId,
    }),
  };
}
// The drawings of the work item that are still in use; the newest ones of the work are
// attached by themselves.
export const itemRefs = (g, item) =>
  shownRefs({ deps: g.deps, actor: g.actor, projectId: g.projectId, refs: JSON.parse(item?.drawing_refs_json ?? "[]") }).filter(
    (x) => x.statusWord === "In use",
  );
const liftsOf = (g, item) => {
  const ids = JSON.parse(item?.machine_ids_json ?? "[]");
  return ids.length ? liftingMachines(g).filter((m) => ids.includes(m.id)).map((m) => m.id) : [];
};
// What the person does not send comes from the work: the type, the workers, the machines
// and the drawings. againOf: the refused permit that is asked for again.
export function requestPermit(deps, { actor, body: b }, key, againOf = null) {
  const g = hseScope(deps, actor, b?.projectId, permitCreate, permitFlag),
    found = workOf(g, b),
    of = { item: found.item, workItemId: found.item?.id, activityId: found.activity?.id, wbsCode: found.wbs },
    type = typeOf(g, b.type ?? permitNeeds(g, of).types[0]),
    late = offlineFacts(g, b.offline),
    made = late.made_at ?? instant(deps),
    { item, activity, wbs, location, order, firm } = found,
    from = momentOf(b.from, "Check the times of the permit"),
    to = momentOf(b.to, "Check the times of the permit"),
    hours = option(g, "permit_notice_hours"),
    short = Date.parse(from) < Date.parse(made) + hours * hour,
    urgent = textOf(b.urgentReason, "The reason is too long", { most: 300 }),
    supervisor = personHere(g, b.supervisorId ?? actor.userId, permitCreate),
    issuer = personHere(g, b.issuerId, permitIssue),
    photos = photosOf(g, b.photoIds);
  check(type, 422, "Choose the permit type");
  check(from < to && to > instant(deps), 422, "Check the times of the permit");
  check(
    !type.max_hours || Date.parse(to) - Date.parse(from) <= type.max_hours * hour,
    422,
    `A permit of this type runs ${type.max_hours} hours at most`,
  );
  check(
    !short || urgent?.length >= 5,
    422,
    `Give ${hours} hours of notice, or say why it is urgent`,
  );
  check(issuer?.userId !== supervisor.userId, 422, "Another person must issue it");
  const row = {
    type_id: type.id,
    type_code: type.code,
    high_risk: Number(isHighRisk(g, type.code)),
    title: textOf(b.title ?? item?.title, "Write what is to be done", { needed: true }),
    location,
    location_key: placeKey(location),
    activity_id: activity?.id ?? null,
    wbs_code: wbs,
    budget_line_id: item?.budget_line_id ?? budgetLineOf(g, wbs),
    work_item_id: item?.id ?? null,
    subcontractor_id: firm?.id ?? null,
    work_order_id: order?.id ?? null,
    valid_from: from,
    valid_to: to,
    urgent_reason: short ? urgent : null,
    supervisor_id: supervisor.userId,
    issuer_id: issuer?.userId ?? null,
    machine_ids_json: JSON.stringify(machinesOf(g, b.machineIds ?? liftsOf(g, item))),
    scaffold_tags_json: JSON.stringify([
      ...new Set(listOf(b.scaffoldTags, "Check the scaffolds", 20).map(String)),
    ]),
  };
  const jsa = b.jsaId
    ? g.s.find("hse_jsa", String(b.jsaId))
    : jsaFor(g, { workItemId: item?.id, activityId: activity?.id, wbsCode: wbs });
  check(!b.jsaId || jsa?.project_id === g.projectId, 422, "Choose a JSA of this project");
  row.jsa_id = jsa?.id ?? null;
  const [stop] = permitFaults(g, row, type),
    said = { type: type.code, workItemId: item?.id, location };
  if (stop) refuse(g, "REQUEST", { ...said, reason: stop });
  const asked = workersOf(
      g,
      b.workerIds ??
        crewOfWork(g, { item, activityId: activity?.id, firm, asked: true })
          .people.filter((p) => p.picked)
          .map((p) => p.row.id),
    ),
    faults = workerFaults(g, asked, type, indiaDay(to));
  check(
    !firm || asked.every((w) => w.subcontractor_id === firm.id),
    422,
    "Name only workers of this subcontractor",
  );
  if (asked.every((w) => faults.get(w.id).length))
    refuse(g, "REQUEST", {
      ...said,
      reason: `${asked[0].code}: ${faults.get(asked[0].id)[0]}`,
    });
  return atomic(deps.db, () => {
    const id = randomUUID(),
      reference = nextNumber(g, "PTW", key),
      refs = attachDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        work: { wbsCode: wbs, activityId: activity?.id, locationId: location },
        refs: b.drawingRefs ?? itemRefs(g, item).map(({ drawingId, revisionId }) => ({ drawingId, revisionId })),
        removed: b.removedDrawings,
        source: { module: "hse", docType: permitType, docId: id, docNo: reference, fresh: true },
      });
    g.s.save(
      permits,
      {
        project_id: g.projectId,
        reference,
        ...row,
        drawing_refs_json: JSON.stringify(refs),
        lines_json: JSON.stringify(linesFor(g, type)),
        photo_ids_json: JSON.stringify(photos),
        again_of: againOf,
        ...(late.entered_offline && { raised_offline: 1, made_at: late.made_at }),
      },
      null,
      id,
    );
    linkPhotos(g, permits, id, photos);
    // A worker who may not do this work is taken off the permit, with the reason.
    for (const w of asked) {
      const reason = faults.get(w.id).join("; ") || null;
      g.s.save(crew, {
        project_id: g.projectId,
        permit_id: id,
        worker_id: w.id,
        state: reason ? "REFUSED" : "NAMED",
        reason,
      });
      if (reason)
        logGate(g, "PERMIT_WORKER", { ...said, permitId: id, workerId: w.id, reason });
    }
    sendForApproval(
      g,
      { type: permitType, id, number: reference },
      key ? key + "-send" : "send-" + id,
    );
    const saved = g.s.find(permits, id);
    tell(g, "permit.requested", saved, { permitType: type.code, urgent: short });
    return permitPage(g, saved);
  });
}
// A refused permit is asked for again: the same work with new times, and every check anew.
export function submitPermit(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitCreate),
    b = r.body ?? {};
  check(row.state === "REFUSED", 409, "Only a refused permit is asked for again");
  check([row.supervisor_id, row.created_by].includes(g.actor.userId), 403, "The supervisor of the permit asks for it again");
  check(!againOf(g, row.id), 409, "This permit is asked for again already");
  return requestPermit(
    deps,
    {
      actor: r.actor,
      body: {
        type: row.type_code,
        title: row.title,
        location: row.location,
        workItemId: row.work_item_id ?? undefined,
        activityId: row.activity_id ?? undefined,
        wbsCode: row.wbs_code ?? undefined,
        workOrderId: row.work_order_id ?? undefined,
        subcontractorId: row.subcontractor_id ?? undefined,
        issuerId: row.issuer_id ?? undefined,
        machineIds: JSON.parse(row.machine_ids_json),
        scaffoldTags: JSON.parse(row.scaffold_tags_json),
        workerIds: [...crewOf(g, row.id), ...crewOf(g, row.id, "REFUSED")].map((w) => w.id),
        ...b,
        projectId: g.projectId,
      },
    },
    key,
    row.id,
  );
}
export const againOf = (g, id) =>
  g.s.one("SELECT id,reference FROM hse_permits WHERE company_id=? AND again_of=? AND deleted_at IS NULL", g.s.c, id) ?? null;
// ---------- the decision ----------
const mine = (deps, { actor, params }, right) =>
  hseRecord(deps, actor, permits, params?.id, right, permitFlag);
const page = (g, id) => permitPage(g, g.s.find(permits, id));
// Each reading of a gas test against its limits.
function gasTest(g, list) {
  const at = list?.at ? momentOf(list.at, "Check the time of the gas test") : instant(g.deps);
  check(at <= instant(g.deps), 422, "Check the time of the gas test");
  const values = Object.fromEntries(
    Object.entries(gasLimits).map(([k, limit]) => {
      const v = list?.[k];
      check(Number.isSafeInteger(v) && v >= 0 && v <= 1e9, 422, "Enter every gas reading: " + limit.name);
      return [k, v];
    }),
  );
  return {
    ...values,
    at,
    by: g.actor.userId,
    ok: Object.entries(gasLimits).every(
      ([k, { least = 0, most }]) => values[k] >= least && values[k] <= most,
    ),
  };
}
// A new reading while the permit waits or runs. The newest one counts.
export function addGasTest(deps, r) {
  const { row, ...g } = mine(deps, r, permitIssue);
  check(["REQUESTED", "ISSUED", "APPROVED", "SUSPENDED"].includes(row.state), 409, "This permit is not at work");
  return atomic(deps.db, () => {
    g.s.save(
      permits,
      { gas_tests_json: JSON.stringify([...JSON.parse(row.gas_tests_json), gasTest(g, r.body)]) },
      row,
    );
    return page(g, row.id);
  });
}
const isolationsOf = (list) =>
  listOf(list, "Check the isolations", 40).map((x) => ({
    point: textOf(x?.point, "Name the point that is isolated", { needed: true }),
    lock: textOf(x?.lock, "Enter the isolation with its lock number", { needed: true, most: 60 }),
  }));
// The crew at this moment. Who lost a paper since is taken off; a permit without
// any worker is refused.
function crewNow(g, row, type) {
  const named = crewOf(g, row.id),
    papers = workerFaults(g, named, type, indiaDay(row.valid_to)),
    ppe = ppeMissing(g, type, named),
    faults = new Map(named.map((w) => [w.id, [...papers.get(w.id), ...ppe.get(w.id)]])),
    out = named.filter((w) => faults.get(w.id).length);
  if (out.length === named.length)
    refuse(
      g,
      "DECISION",
      {
        permitId: row.id,
        type: row.type_code,
        location: row.location,
        reason: out.length ? `${out[0].code}: ${faults.get(out[0].id)[0]}` : "Name the workers",
      },
      409,
    );
  return () => {
    for (const w of out) {
      const reason = faults.get(w.id).join("; ");
      g.s.save(crew, { state: "REFUSED", reason }, g.s.find(crew, w.row_id));
      logGate(g, "PERMIT_WORKER", {
        permitId: row.id,
        type: row.type_code,
        workerId: w.id,
        location: row.location,
        reason,
      });
    }
  };
}
function stopOnFault(g, row, type) {
  const [stop] = permitFaults(g, row, type, { deciding: true });
  if (stop)
    refuse(
      g,
      "DECISION",
      {
        permitId: row.id,
        type: row.type_code,
        workItemId: row.work_item_id,
        location: row.location,
        reason: stop,
      },
      409,
    );
}
// The Safety Engineer at the place: every line of the checklist, the photos, the
// distance, the gas test and the isolations. No on a stop line refuses the permit.
export function issuePermit(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitIssue),
    b = r.body ?? {};
  onlineOnly(b);
  check(row.state === "REQUESTED", 409, "This permit is decided already");
  check(
    ![row.created_by, row.supervisor_id].includes(g.actor.userId),
    403,
    "The maker cannot decide the own request",
  );
  check([g.actor.userId, null].includes(row.issuer_id), 403, "This permit is with another Safety Engineer");
  sameVersion(row, b, () => page(g, row.id));
  const type = g.s.find("hse_permit_types", row.type_id),
    // A JSA of this very work that was released since the request takes the place of a general one.
    own = row.work_item_id && jsaFor(g, { workItemId: row.work_item_id }),
    lines = JSON.parse(row.lines_json),
    photos = photosOf(g, b.photoIds),
    { answers, values } = permitAnswers(lines, b.answers, photos.length),
    needed = option(g, "permit_photos").issue,
    next = {
      ...(own && { jsa_id: own.id }),
      answers_json: JSON.stringify(answers),
      line_values_json: JSON.stringify(values),
      gas_tests_json: b.gasTest
        ? JSON.stringify([...JSON.parse(row.gas_tests_json), gasTest(g, b.gasTest)])
        : row.gas_tests_json,
      isolations_json: b.isolations ? JSON.stringify(isolationsOf(b.isolations)) : row.isolations_json,
      issue_photo_ids_json: JSON.stringify(photos),
      geo_distance_m: nearSite(g, b.place, option(g, "geo_check_m")),
      issued_by: g.actor.userId,
      issued_at: instant(deps),
    };
  check(
    lines.every((l) => typeof answers[l.key] === "boolean" || (answers[l.key] === "NA" && !l.stop)),
    422,
    "Answer every line of the checklist first",
  );
  const no = lines.find((l) => l.stop && !answers[l.key]);
  if (no)
    refuse(g, "DECISION", {
      permitId: row.id,
      type: row.type_code,
      workItemId: row.work_item_id,
      location: row.location,
      reason: "A line that must be in place is not: " + no.text,
    });
  check(photos.length >= needed, 422, `Add at least ${needed} photos`);
  stopOnFault(g, { ...row, ...next }, type);
  const takeOff = crewNow(g, row, type);
  return atomic(deps.db, () => {
    g.s.save(permits, next, row);
    linkPhotos(g, permits, row.id, photos);
    takeOff();
    act(g, permitType, row.id, { action: "approve", comment: textOf(b.remark, "The remark is too long", { most: 500 }) }, key);
    // A permit without high risk is approved by this step; the paper says so.
    const now = g.s.find(permits, row.id);
    if (now.state === "REQUESTED") g.s.save(permits, { state: "ISSUED" }, now);
    return page(g, row.id);
  });
}
export function authorisePermit(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitAuthorise);
  onlineOnly(r.body);
  check(row.state === "ISSUED", 409, "This permit does not wait for an authorisation");
  sameVersion(row, r.body ?? {}, () => page(g, row.id));
  return atomic(deps.db, () => {
    act(g, permitType, row.id, { action: "approve", comment: r.body?.comment }, key);
    return page(g, row.id);
  });
}
// The Safety Engineer or the Construction Manager says no, with the reason.
export function refusePermit(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitView),
    reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 500 });
  onlineOnly(r.body);
  check(permitWaiting.includes(row.state), 409, "This permit is decided already");
  check(
    may(g, row.state === "REQUESTED" ? permitIssue : permitAuthorise),
    403,
    "Safety access denied",
  );
  check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
  const seen = r.body.observation;
  check(!seen || may(g, observationCreate), 403, "Safety access denied");
  return atomic(deps.db, () => {
    act(g, permitType, row.id, { action: "reject", comment: reason }, key);
    // What was not in place at the place of work, as an observation in the same step.
    if (seen)
      raise(
        g,
        {
          kind: "UNSAFE_CONDITION",
          severity: seen.severity ?? "HIGH",
          finding: reason,
          location: row.location,
          wbsCode: row.wbs_code ?? undefined,
          workOrderId: row.work_order_id ?? undefined,
          subcontractorId: row.subcontractor_id ?? undefined,
          permitId: row.id,
          photoIds: seen.photoIds,
          place: seen.place,
        },
        {},
        key ? key + "-obs" : "obs-" + row.id,
      );
    return page(g, row.id);
  });
}
// ---------- while it runs ----------
// Suspends permits at once: by a person, by a lost-time injury at the place, or by
// the weather (ERP-125). It is a stop and needs no approval.
export function suspend(g, row, reason, incidentId = null) {
  g.s.save(
    permits,
    {
      state: "SUSPENDED",
      suspended_at: instant(g.deps),
      suspended_by: g.actor.userId,
      suspended_reason: reason,
      incident_id: incidentId,
    },
    row,
  );
  tell(g, "permit.suspended", row, { permitType: row.type_code, reason });
}
export const runningAt = (g, locationKey) =>
  g.s.all(
    "SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND location_key=? AND state='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    locationKey,
  );
export function suspendPermit(deps, r) {
  const { row, ...g } = mine(deps, r, permitIssue);
  onlineOnly(r.body);
  check(row.state === "APPROVED", 409, "Only an approved permit is suspended");
  const reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 500 });
  return atomic(deps.db, () => {
    suspend(g, row, reason);
    return page(g, row.id);
  });
}
// Work goes on only after fresh checks at the place: photos, and a new gas test
// where the type asks for one. After an injury the investigation comes first.
export function resumePermit(deps, r) {
  const { row, ...g } = mine(deps, r, permitIssue),
    b = r.body ?? {};
  onlineOnly(b);
  check(row.state === "SUSPENDED", 409, "This permit is not suspended");
  check(row.supervisor_id !== g.actor.userId, 403, "The maker cannot decide the own request");
  const incident = row.incident_id && g.s.find("hse_incidents", row.incident_id);
  check(!incident || incident.cause, 409, `Investigate ${incident?.reference} first`);
  const type = g.s.find("hse_permit_types", row.type_id),
    photos = photosOf(g, b.photoIds),
    needed = option(g, "permit_photos").issue;
  check(photos.length >= needed, 422, `Add at least ${needed} photos`);
  check(!type.gas_test || b.gasTest, 422, "Enter the gas test");
  const next = {
    state: "APPROVED",
    // The time in between was not under this permit.
    stops_json: JSON.stringify([...JSON.parse(row.stops_json), { from: row.suspended_at, to: instant(deps) }]),
    suspended_at: null,
    suspended_by: null,
    suspended_reason: null,
    incident_id: null,
    geo_distance_m: nearSite(g, b.place, option(g, "geo_check_m")),
    issue_photo_ids_json: JSON.stringify([...JSON.parse(row.issue_photo_ids_json), ...photos]),
    ...(b.gasTest && {
      gas_tests_json: JSON.stringify([...JSON.parse(row.gas_tests_json), gasTest(g, b.gasTest)]),
    }),
  };
  stopOnFault(g, { ...row, ...next }, type);
  const takeOff = crewNow(g, row, type);
  return atomic(deps.db, () => {
    g.s.save(permits, next, row);
    linkPhotos(g, permits, row.id, photos);
    takeOff();
    return page(g, row.id);
  });
}
// More time. The Safety Engineer decides, and the Construction Manager too for a
// permit of high risk.
export function extendPermit(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitCreate),
    b = r.body ?? {},
    to = momentOf(b.to, "Check the times of the permit"),
    type = g.s.find("hse_permit_types", row.type_id);
  onlineOnly(b);
  check(permitNow(row, instant(deps)) === "ACTIVE", 409, "Only an active permit gets more time");
  check(row.extensions < permitRules.maxExtensions, 409, `A permit gets more time ${permitRules.maxExtensions} times at most`);
  check(to > row.valid_to, 422, "Check the times of the permit");
  check(
    !type.max_hours || Date.parse(to) - Date.parse(row.valid_from) <= type.max_hours * hour,
    422,
    `A permit of this type runs ${type.max_hours} hours at most`,
  );
  check(
    !g.s.one(
      "SELECT 1 FROM hse_permit_extensions WHERE company_id=? AND permit_id=? AND state='REQUESTED' AND deleted_at IS NULL",
      g.s.c,
      row.id,
    ),
    409,
    "More time is asked for already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(extensions, {
      project_id: g.projectId,
      permit_id: row.id,
      valid_to: to,
      reason: textOf(b.reason, "Give a reason", { needed: true, most: 300 }),
    });
    sendForApproval(g, { type: extensionType, id, number: row.reference }, key);
    return page(g, row.id);
  });
}
export function decideExtension(deps, r, key) {
  const { row, ...g } = mine(deps, r, permitView),
    open = g.s.one(
      "SELECT id FROM hse_permit_extensions WHERE company_id=? AND permit_id=? AND state='REQUESTED' AND deleted_at IS NULL",
      g.s.c,
      row.id,
    );
  onlineOnly(r.body);
  check(open, 409, "No more time is asked for");
  return atomic(deps.db, () => {
    act(g, extensionType, open.id, { action: r.body?.action, comment: r.body?.comment }, key);
    return page(g, row.id);
  });
}
// ---------- the end ----------
export function handBack(deps, r) {
  const { row, ...g } = mine(deps, r, permitCreate),
    b = r.body ?? {};
  onlineOnly(b);
  check(["APPROVED", "SUSPENDED"].includes(row.state), 409, "This permit is not at work");
  check(row.supervisor_id === g.actor.userId || row.created_by === g.actor.userId, 403, "The supervisor of the permit hands it back");
  check(b.safe === true && b.crewOut === true, 422, "Say that the place is safe and the workers are out");
  check(
    !JSON.parse(row.isolations_json).length || b.isolationsRemoved === true,
    422,
    "Say that the isolations are removed",
  );
  const photos = photosOf(g, b.photoIds);
  return atomic(deps.db, () => {
    g.s.save(
      permits,
      {
        state: "HANDED_BACK",
        handed_back_at: instant(deps),
        handed_back_by: g.actor.userId,
        handback_note: textOf(b.note, "The text is too long", { most: 500 }),
        close_photo_ids_json: JSON.stringify(photos),
      },
      row,
    );
    endWarning(g, row);
    linkPhotos(g, permits, row.id, photos);
    return page(g, row.id);
  });
}
// The Safety Engineer looks at the place and closes the permit.
export function closePermit(deps, r) {
  const { row, ...g } = mine(deps, r, permitIssue),
    b = r.body ?? {},
    kept = JSON.parse(row.close_photo_ids_json),
    photos = [...new Set([...kept, ...photosOf(g, b.photoIds)])],
    needed = option(g, "permit_photos").close;
  onlineOnly(b);
  check(row.state === "HANDED_BACK", 409, "The supervisor has not handed this permit back");
  check(row.handed_back_by !== g.actor.userId, 403, "The maker cannot decide the own request");
  check(photos.length >= needed, 422, `Add at least ${needed} photos`);
  nearSite(g, b.place, option(g, "geo_check_m"));
  return atomic(deps.db, () => {
    g.s.save(
      permits,
      {
        state: "CLOSED",
        closed_at: instant(deps),
        closed_by: g.actor.userId,
        close_photo_ids_json: JSON.stringify(photos),
      },
      row,
    );
    linkPhotos(g, permits, row.id, photos.filter((x) => !kept.includes(x)));
    tell(g, "permit.closed", row, { permitType: row.type_code });
    return page(g, row.id);
  });
}
// ---------- reading ----------
export const stateWord = (row, at) => {
  const now = permitNow(row, at);
  return permitTimes[now] ?? permitStates[now];
};
export function permitRow(g, row) {
  const at = instant(g.deps),
    now = permitNow(row, at);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    type: row.type_code,
    highRisk: !!row.high_risk,
    title: row.title,
    location: row.location,
    from: row.valid_from,
    to: row.valid_to,
    state: now,
    stateWord: stateWord(row, at),
    supervisor: nameOf(g.s, row.supervisor_id),
    party: firmName(g, row.subcontractor_id),
    workItemId: row.work_item_id,
    waitingWith: permitWaiting.includes(row.state) ? waitingWith(g, permitType, row.id) : [],
    minutesLeft: now === "ACTIVE" ? Math.ceil((Date.parse(row.valid_to) - Date.parse(at)) / minute) : null,
    handbackLate:
      !!row.handback_due_at && row.handback_due_at < at && ["APPROVED", "SUSPENDED", "HANDED_BACK"].includes(row.state),
    refusedReason: row.refused_reason,
  };
}
export function getPermit(deps, r) {
  const { row, ...g } = mine(deps, r, permitView);
  return permitPage(g, row);
}
// What stands in the way of the next decision, without deciding.
export function checkPermit(deps, r) {
  const { row, ...g } = mine(deps, r, permitView),
    type = g.s.find("hse_permit_types", row.type_id),
    named = crewOf(g, row.id),
    faults = workerFaults(g, named, type, indiaDay(row.valid_to));
  return {
    id: row.id,
    faults: permitFaults(g, row, type, { deciding: row.state !== "REQUESTED" }),
    workers: named
      .filter((w) => faults.get(w.id).length)
      .map((w) => ({ id: w.id, code: w.code, reasons: faults.get(w.id) })),
  };
}
export function listPermits(deps, { actor, query: q }) {
  const projects = hseProjects(deps, actor, q?.projectId, permitView, permitFlag),
    { size, skip } = pageOf(q),
    state = q.state || null,
    type = q.type || null,
    search = "%" + String(q.search ?? "").slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%",
    at = instant(deps),
    scopes = new Map(projects.map((p) => [p.code, hseScope(deps, actor, p.code, permitView, permitFlag)])),
    { s } = scopes.get(projects[0].code);
  check(
    !state || Object.hasOwn(permitStates, state) || Object.hasOwn(permitTimes, state) || state === "WAITING",
    422,
    "Choose a state",
  );
  check(!type || Object.hasOwn(permitCodes, type), 422, "Choose the permit type");
  const rows = s.all(
    `SELECT *,count(*) OVER() total FROM hse_permits WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL
       AND (? IS NULL OR type_code=?) AND (reference LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\')
       AND (? IS NULL OR CASE WHEN state IN ('REQUESTED','ISSUED') AND ?='WAITING' THEN 'WAITING' WHEN state<>'APPROVED' OR ?='APPROVED' THEN state WHEN valid_from>? THEN 'SCHEDULED' WHEN valid_to>? THEN 'ACTIVE' ELSE 'EXPIRED' END=?)
     ORDER BY valid_from DESC,id LIMIT ? OFFSET ?`,
    s.c,
    JSON.stringify(projects.map((p) => p.code)),
    type,
    type,
    search,
    search,
    search,
    state,
    state,
    state,
    at,
    at,
    state,
    size,
    skip,
  );
  return {
    rows: rows.map((r) => permitRow(scopes.get(r.project_id), r)),
    total: rows[0]?.total ?? 0,
    size,
    projects: projects.map((p) => ({ ...p, canAsk: may(scopes.get(p.code), permitCreate) })),
  };
}
// ---------- the papers ----------
const scopeOf = (deps, actor, projectId) => hseScope(deps, actor, projectId, permitView, permitFlag);
export const permitResolver = (deps) => {
  const base = qaPaper(deps, {
    type: permitType,
    table: permits,
    scope: scopeOf,
    right: permitView,
    flag: permitFlag,
    waiting: "REQUESTED",
    link: (x) => `/hse/permits?id=${x.doc_id}&project=${x.project_id}`,
    context: (actor, projectId, id) => ({
      highRisk: !!scopeOf(deps, actor, projectId).s.find(permits, id).high_risk,
    }),
    approved: () => {},
    returned: () => {},
    send: () => check(false, 409, "Ask for a new permit"),
  });
  return {
    ...base,
    assignee: (d, step) =>
      step.role === "HSEE"
        ? (deps.db.prepare("SELECT issuer_id FROM hse_permits WHERE id=?").get(d.doc_id)?.issuer_id ?? null)
        : null,
    // A permit is never sent back: it is refused with the reason, and asked again.
    enrich(actor, x, result) {
      result.canAct = result.canAct.filter((v) => v !== "return");
    },
    beforeAction(actor, x, task, action, body) {
      const g = scopeOf(deps, actor, x.project_id),
        row = g.s.find(permits, x.doc_id);
      check(permitWaiting.includes(row?.state) && ["approve", "reject"].includes(action), 409, "This permit is decided already");
      check(action !== "reject" || String(body?.comment ?? "").trim().length >= 10, 422, "Give the reason in 10 letters or more");
      if (action === "reject") return;
      // Issuing needs the checklist, the photos and the place, so it is done on the
      // page of the permit and never by a plain press in My approvals.
      if (task.role === "HSEE")
        return check(row.issued_by === actor.userId && row.state === "REQUESTED", 409, "Issue this permit on its own page");
      check(row.state === "ISSUED", 409, "This permit does not wait for an authorisation");
      const type = g.s.find("hse_permit_types", row.type_id);
      stopOnFault(g, row, type);
      crewNow(g, row, type)();
    },
    onDecision(actor, x) {
      const g = scopeOf(deps, actor, x.project_id),
        row = g.s.find(permits, x.doc_id);
      if (!permitWaiting.includes(row?.state)) return;
      if (x.status === "APPROVED")
        g.s.save(
          permits,
          {
            state: "APPROVED",
            handback_due_at: handbackDue(g, row.valid_to),
            ...(row.high_risk && { authorised_by: actor.userId, authorised_at: instant(deps) }),
          },
          row,
        );
      else if (["REJECTED", "WITHDRAWN"].includes(x.status))
        g.s.save(
          permits,
          x.status === "REJECTED"
            ? { state: "REFUSED", refused_reason: remarkOf(g, x.id) }
            : { state: "WITHDRAWN" },
          row,
        );
      else return;
      const now = g.s.find(permits, row.id);
      tell(g, "permit.decided", now, { permitType: row.type_code, state: now.state });
    },
  };
};
const handbackDue = (g, to) =>
  new Date(Date.parse(to) + option(g, "handback_hours") * hour).toISOString();
const remarkOf = (g, instanceId) =>
  g.s.one(
    "SELECT comment FROM wf_history WHERE instance_id=? AND action='reject' ORDER BY ordinal DESC LIMIT 1",
    instanceId,
  )?.comment ?? null;
export const extensionResolver = (deps) =>
  qaPaper(deps, {
    type: extensionType,
    table: extensions,
    scope: scopeOf,
    right: permitView,
    flag: permitFlag,
    waiting: "REQUESTED",
    link: (x) => `/hse/permits?project=${x.project_id}`,
    context(actor, projectId, id) {
      const { s } = scopeOf(deps, actor, projectId);
      return { highRisk: !!s.find(permits, s.find(extensions, id).permit_id).high_risk };
    },
    // The time may be over while the paper waits. Then a new permit is asked for.
    before(g, row, { action }) {
      if (action !== "approve") return;
      const permit = g.s.find(permits, row.permit_id),
        type = g.s.find("hse_permit_types", permit.type_id);
      check(permitNow(permit, instant(deps)) === "ACTIVE", 409, "Only an active permit gets more time");
      stopOnFault(g, { ...permit, valid_to: row.valid_to }, type);
      crewNow(g, { ...permit, valid_to: row.valid_to }, type)();
    },
    approved(g, row) {
      const permit = g.s.find(permits, row.permit_id);
      g.s.save(extensions, { state: "APPROVED" }, row);
      g.s.save(
        permits,
        {
          valid_to: row.valid_to,
          extensions: permit.extensions + 1,
          handback_due_at: handbackDue(g, row.valid_to),
        },
        permit,
      );
    },
    returned: (g, row, words) => g.s.save(extensions, { state: "REFUSED", sent_back: words }, row),
    send: () => check(false, 409, "Ask for more time again"),
  });
export const routes = [
  ["get", "/hse/permits", permitView, listPermits],
  ["post", "/hse/permits", permitCreate, requestPermit, 201],
  ["get", "/hse/permits/:id", permitView, getPermit],
  ["get", "/hse/permits/:id/check", permitView, checkPermit],
  ["post", "/hse/permits/:id/submit", permitCreate, submitPermit, 201],
  ["post", "/hse/permits/:id/issue", permitIssue, issuePermit],
  ["post", "/hse/permits/:id/authorise", permitAuthorise, authorisePermit],
  ["post", "/hse/permits/:id/refuse", permitView, refusePermit],
  ["post", "/hse/permits/:id/gas-test", permitIssue, addGasTest, 201],
  ["post", "/hse/permits/:id/suspend", permitIssue, suspendPermit],
  ["post", "/hse/permits/:id/resume", permitIssue, resumePermit],
  ["post", "/hse/permits/:id/extend", permitCreate, extendPermit, 201],
  ["post", "/hse/permits/:id/extend/decide", permitView, decideExtension],
  ["post", "/hse/permits/:id/hand-back", permitCreate, handBack],
  ["post", "/hse/permits/:id/close", permitIssue, closePermit],
];
