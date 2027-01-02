// One permit as its page shows it: the work, the crew with a word for each worker, the
// answers and photos, the steps with who, when and where, the log of its work, and what
// this person may do now.
import {
  extensionType,
  permitCreate,
  permitIssue,
  permitNow,
  permitRules,
  permitType,
  permitWaiting,
} from "../../../shared/hse.js";
import { workflow } from "../../platform/workflow/service.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf } from "../site/service.js";
import { instant } from "../updates/store.js";
import { machineFaults, scaffoldFaults } from "./checks.js";
import { jsaFor } from "./jsa.js";
import { logRows } from "./permitGate.js";
import { againOf, crewOf, permitRow } from "./permits.js";
import { indiaDay } from "./service.js";
// Does a step of this paper wait for this person?
const waitsForMe = (g, docType, docId) =>
  workflow(g.deps).protocol(g.actor, { docType, docId })?.canAct?.includes("approve") ?? false;
export const openExtension = (g, id) =>
  g.s.one(
    "SELECT * FROM hse_permit_extensions WHERE company_id=? AND permit_id=? AND state='REQUESTED' AND deleted_at IS NULL",
    g.s.c,
    id,
  ) ?? null;
// What this person may do with the permit at this moment. The server asks the same again
// at the step itself.
export function permitCan(g, row) {
  const me = g.actor.userId,
    now = permitNow(row, instant(g.deps)),
    issues = may(g, permitIssue),
    own = may(g, permitCreate) && [row.supervisor_id, row.created_by].includes(me),
    decides = permitWaiting.includes(row.state) && waitsForMe(g, permitType, row.id),
    more = openExtension(g, row.id);
  return {
    issue: row.state === "REQUESTED" && decides && issues && !own && [null, me].includes(row.issuer_id),
    authorise: row.state === "ISSUED" && decides,
    refuse: decides,
    gasTest: issues && ["REQUESTED", "ISSUED", "APPROVED", "SUSPENDED"].includes(row.state) && now !== "EXPIRED",
    suspend: issues && ["ACTIVE", "SCHEDULED"].includes(now),
    resume: issues && row.state === "SUSPENDED" && row.supervisor_id !== me,
    extend: own && now === "ACTIVE" && !more && row.extensions < permitRules.maxExtensions,
    decideTime: !!more && waitsForMe(g, extensionType, more.id),
    handBack: own && ["APPROVED", "SUSPENDED"].includes(row.state) && now !== "SCHEDULED",
    close: issues && row.state === "HANDED_BACK" && row.handed_back_by !== me,
    again: own && row.state === "REFUSED" && !againOf(g, row.id),
  };
}
// Requested, Issued, Authorised, Active, Closed: who, when, and from where.
function stepsOf(g, row) {
  const now = permitNow(row, instant(g.deps)),
    who = (id) => ({ by: nameOf(g.s, id), designation: id ? (g.s.person(id)?.designation ?? null) : null }),
    signed = row.authorised_at ?? row.issued_at,
    begun = row.handback_due_at && (signed > row.valid_from ? signed : row.valid_from);
  return [
    { key: "REQUESTED", label: "Requested", at: row.made_at ?? row.created_at, ...who(row.created_by), online: !row.raised_offline, place: row.location },
    { key: "ISSUED", label: "Issued", at: row.issued_at, ...who(row.issued_by), online: true, metres: row.geo_distance_m },
    ...(row.high_risk ? [{ key: "AUTHORISED", label: "Authorised", at: row.authorised_at, ...who(row.authorised_by), online: true }] : []),
    { key: "ACTIVE", label: "Active", at: begun && begun <= instant(g.deps) ? begun : null, until: row.valid_to, now: now === "ACTIVE" },
    ...(row.handed_back_at ? [{ key: "HANDED_BACK", label: "Handed back", at: row.handed_back_at, ...who(row.handed_back_by), online: true }] : []),
    { key: "CLOSED", label: "Closed", at: row.closed_at, ...who(row.closed_by), online: true },
  ];
}
export function permitPage(g, row) {
  const day = indiaDay(row.valid_to),
    type = g.s.find("hse_permit_types", row.type_id),
    item = row.work_item_id ? g.s.find("site_work_items", row.work_item_id) : null,
    activity = row.activity_id ? g.s.find("plan_activities", row.activity_id) : null,
    jsa = row.jsa_id ? g.s.find("hse_jsa", row.jsa_id) : null,
    own = row.work_item_id && permitWaiting.includes(row.state) ? jsaFor(g, { workItemId: row.work_item_id }) : null,
    more = openExtension(g, row.id),
    again = againOf(g, row.id),
    person = (w) => ({ id: w.id, code: w.code, name: w.name, trade: w.trade });
  return {
    ...permitRow(g, row),
    now: instant(g.deps),
    typeTitle: type.title,
    gasTest: !!type.gas_test,
    isolation: !!type.isolation,
    maxHours: type.max_hours,
    ppe: JSON.parse(type.ppe_json),
    workItem: item?.reference ?? null,
    activity: activity ? { id: activity.id, code: activity.code, title: activity.title } : null,
    wbsCode: row.wbs_code,
    activityId: row.activity_id,
    workOrderId: row.work_order_id,
    workOrder: (row.work_order_id && g.s.find("ctr_work_orders", row.work_order_id)?.reference) || null,
    jsaId: row.jsa_id,
    jsa: own ?? jsa ? { id: (own ?? jsa).id, reference: (own ?? jsa).reference, title: (own ?? jsa).title } : null,
    urgentReason: row.urgent_reason,
    lines: JSON.parse(row.lines_json),
    answers: JSON.parse(row.answers_json),
    lineValues: JSON.parse(row.line_values_json),
    gasTests: JSON.parse(row.gas_tests_json).map((x) => ({ ...x, name: nameOf(g.s, x.by) })),
    isolations: JSON.parse(row.isolations_json),
    photoIds: JSON.parse(row.photo_ids_json),
    issuePhotoIds: JSON.parse(row.issue_photo_ids_json),
    closePhotoIds: JSON.parse(row.close_photo_ids_json),
    photos: photosShown(g, JSON.parse(row.photo_ids_json)),
    issuePhotos: photosShown(g, JSON.parse(row.issue_photo_ids_json)),
    closePhotos: photosShown(g, JSON.parse(row.close_photo_ids_json)),
    machineIds: JSON.parse(row.machine_ids_json),
    machines: JSON.parse(row.machine_ids_json).map((id) => {
      const m = g.s.find("plant_machines", id);
      return { id, tag: m.site_tag, name: m.name, words: machineFaults(g, [id], day) };
    }),
    scaffoldTags: JSON.parse(row.scaffold_tags_json),
    scaffolds: JSON.parse(row.scaffold_tags_json).map((tag) => ({ tag, words: scaffoldFaults(g, [tag]) })),
    requestedBy: nameOf(g.s, row.created_by),
    requestedAt: row.created_at,
    issuer: nameOf(g.s, row.issuer_id),
    issuedBy: nameOf(g.s, row.issued_by),
    issuedAt: row.issued_at,
    authorisedBy: nameOf(g.s, row.authorised_by),
    authorisedAt: row.authorised_at,
    suspendedReason: row.suspended_reason,
    handbackDueAt: row.handback_due_at,
    handedBackAt: row.handed_back_at,
    handbackNote: row.handback_note,
    closedAt: row.closed_at,
    extensions: row.extensions,
    moreTime: more && { to: more.valid_to, reason: more.reason },
    again,
    raisedOffline: !!row.raised_offline,
    workers: crewOf(g, row.id).map(person),
    refusedWorkers: crewOf(g, row.id, "REFUSED").map((w) => ({ ...person(w), reason: w.reason })),
    drawings: shownRefs({
      deps: g.deps,
      actor: g.actor,
      projectId: g.projectId,
      refs: JSON.parse(row.drawing_refs_json),
    }),
    steps: stepsOf(g, row),
    log: logRows(g, "(l.permit_id=? OR l.work_item_id=?)", row.id, row.work_item_id ?? "").slice(0, 30),
    can: permitCan(g, row),
  };
}
