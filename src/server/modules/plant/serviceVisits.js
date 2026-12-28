// Visits of outside service engineers: the call, the work, the proof and the
// certificate. A visit can always be recorded. The authorisation of the call
// and the certificate of the work are two separate approvals.
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  callType,
  certificateType,
  faultGroups,
  fileKinds,
  fileSources,
  oldParts,
  partConditions,
  partSources,
  payers,
  reasons,
  results,
  visitEntity,
  visitFlag,
  visitLink,
  visitRecord,
  visitView,
  waitingFor,
} from "../../../shared/serviceVisits.js";
import { equipmentLink } from "../../../shared/fleet.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { instant, store, today } from "../updates/store.js";
import { field } from "./entries.js";
import { plantScope } from "./service.js";

const table = "plant_service_visits",
  costs = "plant.fleet.costs";
const needed = { BEFORE: "before", AFTER: "after", REPORT: "report" };
const istDay = (at) =>
  at && new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const enabled = (deps, a) =>
  isEnabled(deps.db, visitFlag, deps.config.mode, a.companyId);
export function visitScope(deps, a, projectId, permission = visitView) {
  const scope = plantScope(deps, a, projectId, false, permission);
  check(enabled(deps, a), 404, "Page unavailable");
  return scope;
}
export const stateOf = (s, type, id) =>
  s.one(
    "SELECT id,status FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    type,
    id,
  );
const open = (state) => !state || state.status === "RETURNED";
const select = `SELECT v.*,m.site_tag AS tag,m.name AS machine,u.name AS maker,
 COALESCE(p.operator_name,'')<>'' AS has_operator,
 c.id AS call_instance,c.status AS call_state,w.id AS certificate_instance,w.status AS certificate_state
 FROM plant_service_visits v JOIN plant_machines m ON m.id=v.machine_id AND m.company_id=v.company_id
 LEFT JOIN plant_profiles p ON p.company_id=v.company_id AND p.machine_id=v.machine_id AND p.project_id=v.project_id AND p.deleted_at IS NULL
 LEFT JOIN iam_users u ON u.id=v.created_by AND u.company_id=v.company_id
 LEFT JOIN wf_instances c ON c.company_id=v.company_id AND c.doc_type='${callType}' AND c.doc_id=v.id AND c.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=v.company_id AND w.doc_type='${certificateType}' AND w.doc_id=v.id AND w.deleted_at IS NULL
 WHERE v.company_id=? AND v.deleted_at IS NULL`;
export const visitRow = (s, id) => s.one(select + " AND v.id=?", s.c, id);
export const visitsOf = (s, column, value) =>
  s.all(
    select +
      ` AND v.${column}=? ORDER BY COALESCE(v.arrived_at,v.called_at,v.planned_on,v.created_at) DESC,v.number DESC`,
    s.c,
    value,
  );
export const visitDay = (v) =>
  istDay(v.left_at ?? v.arrived_at ?? v.called_at) ??
  v.planned_on ??
  istDay(v.created_at);

// --- Who checks as the operator -------------------------------------------
export const holdersOf = (s, role, projectId) =>
  s.all(
    "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments r ON r.company_id=u.company_id AND r.user_id=u.id WHERE u.company_id=? AND u.deleted_at IS NULL AND r.deleted_at IS NULL AND r.role_code=? AND (r.project_id IS NULL OR r.project_id=?) ORDER BY u.name",
    s.c,
    role,
    projectId,
  );
function operatorStep(s, v, operators = new Map()) {
  const step = (state, more = {}) => ({ state, names: [], ...more });
  if (v.operator_at)
    return step("CHECKED", {
      works: !!v.operator_works,
      by: v.operator_name,
      at: v.operator_at,
    });
  if (!operators.has(v.project_id))
    operators.set(v.project_id, holdersOf(s, "PLANTOP", v.project_id));
  const people = operators.get(v.project_id);
  if (people.some((p) => p.id === v.created_by))
    return step("SKIPPED", { reason: "The operator made the record" });
  if (!v.has_operator || !people.length)
    return v.operator_skip
      ? step("SKIPPED", { reason: v.operator_skip })
      : step("NONE");
  return step("WAITING", { names: people.map((p) => p.name), people });
}

// --- What the certificate still needs -------------------------------------
export const linkedFiles = (s, id, entity = visitEntity) =>
  s.all(
    "SELECT r.kind,f.mime FROM core_record_files r JOIN core_files f ON f.id=r.file_id AND f.company_id=r.company_id WHERE r.company_id=? AND r.entity_type=? AND r.entity_id=? AND r.deleted_at IS NULL AND f.deleted_at IS NULL",
    s.c,
    entity,
    id,
  );
const missingWord = {
  arrived: "Arrival time",
  work: "Work done",
  result: "Result",
  BEFORE: "Before photo",
  AFTER: "After photo",
  REPORT: "Engineer's report",
  operator: waitingFor.OPERATOR,
};
// Photos and the report that the settings ask for and that are not there.
export function missingFiles(s, v) {
  const list = [],
    linked = linkedFiles(s, v.id);
  for (const [kind, code] of Object.entries(needed))
    if (
      s.option("plant.service.need_" + code) &&
      !linked.some(
        (f) =>
          f.kind === kind &&
          (f.mime.startsWith("image/") ||
            (kind === "REPORT" && f.mime === "application/pdf")),
      )
    )
      list.push(kind);
  return list;
}
function missingParts(s, v) {
  const list = [];
  if (!v.arrived_at) list.push("arrived");
  if (!v.work_done) list.push("work");
  if (!v.result) list.push("result");
  list.push(...missingFiles(s, v));
  if (["WAITING", "NONE"].includes(operatorStep(s, v).state))
    list.push("operator");
  return list.map((key) => missingWord[key]);
}

// --- Came again, warranty and the breakdown -------------------------------
export const cameAgainDays = (s) =>
  s.one(
    "SELECT came_again_days AS n FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  )?.n ?? 30;
export function cameAgain(s, v, days = cameAgainDays(s)) {
  const day = istDay(v.arrived_at ?? v.called_at);
  if (!day) return null;
  for (const r of s.all(
    select +
      " AND v.machine_id=? AND v.fault_group=? AND v.id<>? AND v.result='COMPLETED' AND w.status='APPROVED' AND v.arrived_at<? ORDER BY v.arrived_at DESC",
    s.c,
    v.machine_id,
    v.fault_group,
    v.id,
    v.arrived_at ?? v.called_at,
  )) {
    const gap = (Date.parse(day) - Date.parse(visitDay(r))) / 86400000;
    if (gap >= 0 && gap <= days)
      return {
        id: r.id,
        number: r.number,
        days: gap,
        link: visitLink(r.project_id, r.id),
      };
  }
  return null;
}
export const coverOf = (s, machineId, day) =>
  s
    .all(
      "SELECT type,issuer,valid_to FROM plant_documents WHERE company_id=? AND machine_id=? AND type IN ('WARRANTY','AMC') AND current_paper=1 AND issued<=? AND valid_to>=? AND deleted_at IS NULL ORDER BY type DESC",
      s.c,
      machineId,
      day,
      day,
    )
    .map((r) => ({ type: r.type, issuer: r.issuer, till: r.valid_to }));

// --- Files ----------------------------------------------------------------
export function visitFiles(deps) {
  return {
    [visitEntity](a, id) {
      const s = store(deps, a),
        v = s.find(table, id);
      if (!v) return null;
      const projectId = v.project_id,
        certificate = stateOf(s, certificateType, id),
        own = v.created_by === s.me && can(a, visitRecord, { projectId });
      return {
        projectId,
        name: v.number,
        link: visitLink(projectId, id),
        canView: enabled(deps, a) && can(a, visitView, { projectId }),
        // After submit a better file is added. None is taken away.
        canAttach:
          own &&
          (!certificate ||
            ["SUBMITTED", "RETURNED"].includes(certificate.status)),
        canRemove: own && !certificate,
        attachmentKinds: Object.keys(fileKinds),
      };
    },
  };
}
export function filesOf(deps, a, id, entity = visitEntity) {
  if (!isEnabled(deps.db, "ff.core.files", deps.config.mode, a.companyId))
    return [];
  return files(deps)
    .listFiles(a, entity, id)
    .map((f) => ({
      id: f.id,
      linkId: f.linkId,
      kind: f.kind,
      name: f.name,
      source: Object.hasOwn(fileSources, f.caption) ? f.caption : null,
      by: f.uploadedBy,
      at: f.received_at,
      image: f.mime.startsWith("image/"),
      previewUrl: f.previewUrl,
      downloadUrl: f.downloadUrl,
      canRemove: f.canRemove,
    }));
}
export function addFile(deps, a, id, b, key) {
  const { v } = visitOf(deps, a, id, b?.projectId, visitRecord);
  check(v.created_by === a.userId, 403, "Only the maker can add files");
  field(
    typeof b.kind === "string" && Object.hasOwn(fileKinds, b.kind),
    "kind",
    "Choose what the photo shows",
  );
  field(
    typeof b.source === "string" && Object.hasOwn(fileSources, b.source),
    "source",
    "Say camera or gallery",
  );
  check(valid(b.fileId), 422, "Choose a photo or PDF");
  const service = files(deps),
    f = service.get(a, b.fileId);
  check(
    f.mime.startsWith("image/") ||
      (b.kind === "REPORT" && f.mime === "application/pdf"),
    422,
    b.kind === "REPORT" ? "Choose a photo or PDF" : "Choose a photo",
  );
  return service.attach(
    a,
    {
      entityType: visitEntity,
      entityId: id,
      fileId: b.fileId,
      kind: b.kind,
      caption: b.source,
      purpose: "OTHER",
    },
    key,
  );
}

// --- Write ----------------------------------------------------------------
const texts = {
  fault: ["fault", 200],
  firmName: ["firm_name", 200],
  firmPhone: ["firm_phone", 20],
  engineerName: ["engineer_name", 200],
  engineerPhone: ["engineer_phone", 20],
  urgentReason: ["urgent_reason", 200],
  workDone: ["work_done", 1000],
  remaining: ["remaining", 500],
  operatorSkip: ["operator_skip", 200],
};
const choices = {
  reason: ["reason", reasons],
  faultGroup: ["fault_group", faultGroups],
  payer: ["payer", payers],
  result: ["result", results],
};
const times = {
  calledAt: "called_at",
  arrivedAt: "arrived_at",
  leftAt: "left_at",
};
const links = {
  repairId: ["repair_id", "plant_records"],
  planId: ["plan_id", "plant_pm_plans"],
  jobId: ["job_id", "plant_actions"],
  previousId: ["previous_id", table],
};
// What the Project Manager authorised does not change afterwards.
const authorised = [
  "reason",
  "fault_group",
  "fault",
  "payer",
  "estimate_paise",
  "urgent",
  "urgent_reason",
];
const moment = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(v) &&
  Number.isFinite(Date.parse(v));
function linkedRow(s, key, id, v) {
  const row = s.find(links[key][1], id);
  if (!row) return false;
  if (key === "planId") {
    const plan = s.find("plant_actions", id);
    return (
      plan?.project_id === v.project_id &&
      (plan.machine_id === v.machine_id ||
        (row.class_id &&
          row.class_id ===
            s.find("plant_machine_units", v.machine_id)?.class_item_id))
    );
  }
  return (
    row.project_id === v.project_id &&
    row.machine_id === v.machine_id &&
    (key !== "repairId" || row.kind === "repair") &&
    (key !== "jobId" || row.kind === "job-cards") &&
    id !== v.id
  );
}
function parse(deps, s, b, old) {
  const r = {},
    given = (key) => Object.hasOwn(b, key),
    blank = (v) => v === null || v === "";
  for (const [key, [column, max]] of Object.entries(texts))
    if (given(key)) {
      field(
        blank(b[key]) ||
          (typeof b[key] === "string" && b[key].trim().length <= max),
        key,
        "Enter up to " + max + " characters",
      );
      r[column] = blank(b[key]) ? null : b[key].trim() || null;
    }
  for (const [key, [column, list]] of Object.entries(choices))
    if (given(key)) {
      const cleared = key === "result" && blank(b[key]);
      field(
        cleared || (typeof b[key] === "string" && Object.hasOwn(list, b[key])),
        key,
        "Choose from the list",
      );
      r[column] = cleared ? null : b[key];
    }
  for (const [key, column] of Object.entries(times))
    if (given(key)) {
      field(blank(b[key]) || moment(b[key]), key, "Choose a date and time");
      r[column] = blank(b[key]) ? null : new Date(b[key]).toISOString();
      field(
        !r[column] || r[column] <= instant(deps),
        key,
        "The time cannot be in the future",
      );
    }
  if (given("nextOn")) {
    field(
      blank(b.nextOn) || date(b.nextOn),
      "nextOn",
      "Choose the next visit date",
    );
    r.next_on = blank(b.nextOn) ? null : b.nextOn;
  }
  if (given("firmGstin")) {
    const code = blank(b.firmGstin)
      ? null
      : String(b.firmGstin).trim().toUpperCase();
    field(
      !code || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(code),
      "firmGstin",
      "Check the GSTIN",
    );
    r.firm_gstin = code;
  }
  for (const [key, column] of [
    ["estimatePaise", "estimate_paise"],
    ["meterMilli", "meter_milli"],
  ])
    if (given(key)) {
      field(
        b[key] === null || (Number.isSafeInteger(b[key]) && b[key] >= 0),
        key,
        "Enter a number",
      );
      r[column] = b[key];
    }
  if (given("urgent")) {
    field(typeof b.urgent === "boolean", "urgent", "Choose Yes or No");
    r.urgent = Number(b.urgent);
  }
  const v = { payer: "WE", urgent: 0, ...old, ...r };
  field(v.reason, "reason", "Choose the reason");
  field(v.fault_group, "faultGroup", "Choose the fault group");
  field(v.fault, "fault", "Say what is wrong");
  field(
    !v.urgent || v.urgent_reason,
    "urgentReason",
    "Give the reason for the urgent call",
  );
  field(
    !v.left_at || (v.arrived_at && v.left_at >= v.arrived_at),
    "leftAt",
    "The leaving time is before the arrival",
  );
  if (v.result === "COMPLETED") {
    r.remaining = null;
    r.next_on = null;
  } else if (v.result) {
    field(v.remaining, "remaining", "Say what is left");
    field(v.next_on, "nextOn", "Choose the next visit date");
    field(
      !v.arrived_at || v.next_on >= istDay(v.arrived_at),
      "nextOn",
      "The next visit is before this visit",
    );
  }
  for (const [key, [column]] of Object.entries(links))
    if (given(key)) {
      field(
        blank(b[key]) || (valid(b[key]) && linkedRow(s, key, b[key], v)),
        key,
        "Choose a record of this machine",
      );
      r[column] = blank(b[key]) ? null : b[key];
    }
  return r;
}
function parseParts(list) {
  field(Array.isArray(list) && list.length <= 30, "parts", "Check the parts");
  return list.map((p) => {
    field(
      typeof p?.name === "string" &&
        p.name.trim() &&
        p.name.trim().length <= 200,
      "parts",
      "Enter the part name",
    );
    field(
      Number.isSafeInteger(p.quantityMilli) && p.quantityMilli > 0,
      "parts",
      "Enter the quantity",
    );
    for (const [value, options] of [
      [p.condition, partConditions],
      [p.oldPart, oldParts],
      [p.source, partSources],
    ])
      field(
        typeof value === "string" && Object.hasOwn(options, value),
        "parts",
        "Choose from the list",
      );
    return {
      name: p.name.trim(),
      quantity_milli: p.quantityMilli,
      condition: p.condition,
      old_part: p.oldPart,
      source: p.source,
    };
  });
}
const partRows = (s, id) =>
  s.all(
    "SELECT * FROM plant_service_parts WHERE company_id=? AND visit_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
function saveParts(deps, s, id, parts) {
  const old = partRows(s, id);
  for (const [position, part] of parts.entries()) {
    const prior = old[position];
    if (!prior || Object.keys(part).some((k) => part[k] !== prior[k]))
      s.save(
        "plant_service_parts",
        { ...part, visit_id: id, position },
        prior ?? null,
      );
  }
  for (const prior of old.slice(parts.length))
    s.save("plant_service_parts", { deleted_at: instant(deps) }, prior);
}
export function visitOf(deps, a, id, projectId, permission = visitView) {
  check(valid(id), 422, "Choose a visit");
  const { s, projects } = visitScope(deps, a, projectId ?? "all", permission);
  const v = visitRow(s, id);
  check(v, 404, "Visit not found");
  check(
    projects.some((p) => p.code === v.project_id),
    403,
    "Visit access denied",
  );
  return { s, v };
}
function insertVisit(deps, s, a, projectId, fields, id = randomUUID()) {
  ensureSeries(deps.db, {
    series: "MSV",
    companyId: s.c,
    createPermission: "plant.machine.create",
    userId: s.me,
  });
  // The visit right was checked by the caller; the series belongs to machinery.
  const number = issueNumber(deps.db, {
    companyId: s.c,
    series: "MSV",
    projectId,
    requestKey: id,
  });
  s.save(table, { ...fields, project_id: projectId, number }, null, id);
  return id;
}
// The open task of a person on this visit, under one name for each round.
function finishTasks(s, name, id) {
  for (const row of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND deleted_at IS NULL AND completed_at IS NULL AND substr(id,1,?)=?",
    s.c,
    name.length + id.length + 2,
    name + ":" + id + ":",
  ))
    s.finish(row.id);
}
const machineTitle = (v) => v.machine + " " + v.tag;
function askOperator(deps, s, id) {
  const v = visitRow(s, id),
    step = operatorStep(s, v);
  if (!v.result || step.state !== "WAITING") {
    finishTasks(s, "plant-operator", id);
    return;
  }
  const pending = s.one(
    "SELECT id FROM ui_work_items WHERE company_id=? AND deleted_at IS NULL AND completed_at IS NULL AND substr(id,1,?)=?",
    s.c,
    id.length + 16,
    "plant-operator:" + id + ":",
  );
  if (pending) return;
  for (const person of step.people)
    s.assign(
      ["plant-operator", id, v.version, person.id].join(":"),
      person.id,
      v.project_id,
      "plant",
      "Check the machine after service",
      v.number + " · " + machineTitle(v),
      today(deps),
      visitLink(v.project_id, id),
      visitRecord,
    );
}
function planNext(deps, s, a, v) {
  const next = s.one(
      "SELECT * FROM plant_service_visits WHERE company_id=? AND previous_id=? AND planned_on IS NOT NULL AND deleted_at IS NULL ORDER BY created_at LIMIT 1",
      s.c,
      v.id,
    ),
    untouched =
      next &&
      !next.arrived_at &&
      !stateOf(s, callType, next.id) &&
      !stateOf(s, certificateType, next.id) &&
      !linkedFiles(s, next.id).length;
  if (v.result === "COMPLETED") {
    if (untouched) {
      s.save(table, { deleted_at: instant(deps) }, next);
      finishTasks(s, "plant-visit", next.id);
    }
    return;
  }
  let id = next?.id;
  if (!next)
    id = insertVisit(deps, s, a, v.project_id, {
      machine_id: v.machine_id,
      reason: v.reason,
      fault_group: v.fault_group,
      fault: v.remaining.slice(0, 200),
      repair_id: v.repair_id,
      plan_id: v.plan_id,
      job_id: v.job_id,
      previous_id: v.id,
      firm_name: v.firm_name,
      firm_phone: v.firm_phone,
      firm_gstin: v.firm_gstin,
      engineer_name: v.engineer_name,
      engineer_phone: v.engineer_phone,
      payer: v.payer,
      planned_on: v.next_on,
    });
  else if (untouched && next.planned_on !== v.next_on)
    s.save(table, { planned_on: v.next_on }, next);
  else if (!untouched) return;
  s.assign(
    ["plant-visit", id, "due"].join(":"),
    s.me,
    v.project_id,
    "plant",
    "Next visit due",
    visitRow(s, id).number + " · " + machineTitle(v),
    v.next_on,
    visitLink(v.project_id, id),
    visitRecord,
  );
}
export function createVisit(deps, a, b) {
  const { s } = visitScope(deps, a, b?.projectId, visitRecord);
  check(b.projectId !== "all", 422, "Select one project");
  field(
    b.id === undefined ||
      (typeof b.id === "string" && /^[0-9a-f-]{36}$/.test(b.id)),
    "id",
    "Check the record key",
  );
  const machine = valid(b.machineId) && s.find("plant_machines", b.machineId);
  field(
    machine?.project_id === b.projectId,
    "machineId",
    "Choose a machine on this project",
  );
  const id = b.id ?? randomUUID();
  check(
    !s.one("SELECT id FROM plant_service_visits WHERE id=?", id),
    409,
    "Already saved",
  );
  const parts = b.parts && parseParts(b.parts),
    base = { project_id: b.projectId, machine_id: machine.id, id },
    fields = parse(deps, s, b, base);
  insertVisit(
    deps,
    s,
    a,
    b.projectId,
    { ...fields, machine_id: machine.id },
    id,
  );
  if (parts) saveParts(deps, s, id, parts);
  askOperator(deps, s, id);
  return brief(visitRow(s, id));
}
const brief = (v) => ({ id: v.id, number: v.number, version: v.version });
export function changeVisit(deps, a, id, b) {
  const { s, v } = visitOf(deps, a, id, b?.projectId, visitRecord);
  check(v.created_by === s.me, 403, "Only the maker can edit");
  check(
    open(v.certificate_state && { status: v.certificate_state }),
    409,
    "The visit is with the approvers",
  );
  check(b.version === v.version, 409, "Record changed");
  const old = s.find(table, id),
    fields = parse(deps, s, b, old);
  check(
    open(v.call_state && { status: v.call_state }) ||
      authorised.every((k) => !(k in fields) || fields[k] === old[k]),
    409,
    "The call is already sent for authorisation",
  );
  // The operator looked at the earlier work, so the check is asked again.
  if (
    old.operator_at &&
    ["work_done", "result", "remaining", "arrived_at"].some(
      (k) => k in fields && fields[k] !== old[k],
    )
  )
    Object.assign(fields, {
      operator_works: null,
      operator_id: null,
      operator_name: null,
      operator_at: null,
    });
  const parts = b.parts && parseParts(b.parts);
  s.save(table, fields, old);
  if (parts) saveParts(deps, s, id, parts);
  if (fields.arrived_at) finishTasks(s, "plant-visit", id);
  askOperator(deps, s, id);
  return brief(visitRow(s, id));
}
export function operatorCheck(deps, a, id, b) {
  const { s, v } = visitOf(deps, a, id, b?.projectId, visitRecord),
    step = operatorStep(s, v);
  check(v.created_by !== s.me, 403, "The maker cannot check their own record");
  check(
    holdersOf(s, "PLANTOP", v.project_id).some((p) => p.id === s.me),
    403,
    "Only the operator can check",
  );
  check(v.result && step.state === "WAITING", 409, "Nothing to check now");
  field(typeof b.works === "boolean", "works", "Say if the machine works");
  s.save(
    table,
    {
      operator_works: Number(b.works),
      operator_id: s.me,
      operator_name: a.name,
      operator_at: instant(deps),
    },
    s.find(table, id),
  );
  finishTasks(s, "plant-operator", id);
  return brief(visitRow(s, id));
}
function send(deps, a, s, v, type, key) {
  const old = stateOf(s, type, v.id),
    flow = workflow(deps);
  check(open(old), 409, "Already sent");
  if (old) flow.transition(a, old.id, "resubmit", {}, key);
  else
    flow.submit(
      a,
      {
        projectId: v.project_id,
        docType: type,
        docNo: v.number,
        docId: v.id,
        amount: 0,
      },
      key,
    );
  return { ...brief(visitRow(s, v.id)), state: "SUBMITTED" };
}
export function submitCall(deps, a, id, b, key) {
  const { s, v } = visitOf(deps, a, id, b?.projectId, visitRecord);
  check(v.created_by === s.me, 403, "Only the maker can submit");
  field(
    !v.arrived_at || v.urgent_reason,
    "urgentReason",
    "Say why the engineer came before the authorisation",
  );
  return send(deps, a, s, v, callType, key);
}
export function submitVisit(deps, a, id, b, key) {
  const { s, v } = visitOf(deps, a, id, b?.projectId, visitRecord);
  check(v.created_by === s.me, 403, "Only the maker can submit");
  const missing = missingParts(s, v);
  check(!missing.length, 409, "Still needed: " + missing.join(", "));
  const outcome = send(deps, a, s, v, certificateType, key);
  planNext(deps, s, a, v);
  return outcome;
}

// --- Approval -------------------------------------------------------------
export function visitResolvers(deps, decided = () => {}) {
  const resolver = (type) => ({
    chain: type,
    submitContext(a, projectId) {
      const roles = a.roles
          .filter((r) => r.projectId === null || r.projectId === projectId)
          .map((r) => r.code),
        makerIsPm = roles.includes("PM"),
        makerIsSupervisor = roles.includes("PMSUP");
      return {
        makerIsPm,
        makerIsSupervisor,
        noApproverLeft: makerIsPm && makerIsSupervisor,
      };
    },
    canViewPage(a, page) {
      if (!enabled(deps, a)) return false;
      const s = store(deps, a);
      const visits = new Map(s.all(
        "SELECT id,project_id FROM plant_service_visits WHERE company_id=? AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))",
        s.c, JSON.stringify(page.map((doc) => doc.doc_id)),
      ).map((row) => [row.id, row.project_id]));
      return page.every((doc) => visits.get(doc.doc_id) === doc.project_id &&
        can(a, visitView, { projectId: doc.project_id }));
    },
    canView(a, id, projectId) {
      return (
        enabled(deps, a) &&
        can(a, visitView, { projectId }) &&
        store(deps, a).find(table, id)?.project_id === projectId
      );
    },
    beforeAction(a, d) {
      check(
        store(deps, a).find(table, d.doc_id).created_by !== a.userId,
        403,
        "The maker cannot approve",
      );
    },
    // No estimate here: every viewer of the approval reads these lines.
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        v = visitRow(s, d.doc_id),
        step = operatorStep(s, v);
      return {
        plant: [
          machineTitle(v),
          reasons[v.reason] + " · " + faultGroups[v.fault_group],
          v.fault,
          [v.firm_name, v.engineer_name].filter(Boolean).join(" · "),
          v.urgent && "Urgent · " + v.urgent_reason,
          cameAgain(s, v) && "Came again",
          ...(type === certificateType
            ? [
                results[v.result],
                v.work_done,
                v.remaining && "Left: " + v.remaining,
                v.next_on && "Next visit " + v.next_on,
                step.state === "CHECKED"
                  ? "Operator: " +
                    (step.works ? "works" : "does not work") +
                    " · " +
                    step.by
                  : step.reason && "Operator: " + step.reason,
              ]
            : [v.estimate_paise != null && "Estimate is on the visit page"]),
        ].filter(Boolean),
      };
    },
    onDecision(a, d) {
      if (d.status !== "APPROVED") return;
      const s = store(deps, a);
      s.save(
        table,
        {
          [type === callType ? "authorised_at" : "certified_at"]: instant(deps),
        },
        s.find(table, d.doc_id),
      );
      decided(deps, a, d.doc_id);
    },
  });
  return {
    [callType]: resolver(callType),
    [certificateType]: resolver(certificateType),
  };
}

// --- Read -----------------------------------------------------------------
function waitingKey(s, v, operators) {
  if (v.certificate_state === "SUBMITTED") return "CERTIFICATE";
  if (["APPROVED", "REJECTED", "WITHDRAWN"].includes(v.certificate_state))
    return v.call_state === "SUBMITTED" ? "CALL" : null;
  if (v.result && operatorStep(s, v, operators).state === "WAITING")
    return "OPERATOR";
  if (v.call_state === "SUBMITTED" && !v.arrived_at) return "CALL";
  return "RECORDER";
}
function pageApprovers(deps, a, s, visits, operators) {
  const ids = [];
  for (const v of visits) {
    if (!can(a, "workflow.protocol.view", { projectId: v.project_id })) continue;
    const key = waitingKey(s, v, operators);
    if (key === "CALL") ids.push(v.call_instance);
    if (key === "CERTIFICATE") ids.push(v.certificate_instance);
  }
  return ids.length ? workflow(deps).waitingForPage(a, ids) : new Map();
}
function waitingWith(deps, a, s, v, operators = new Map(), pending = null) {
  const key = waitingKey(s, v, operators);
  if (!key) return null;
  if (key === "RECORDER")
    return { key, step: waitingFor[key], names: [v.maker] };
  if (key === "OPERATOR")
    return {
      key,
      step: waitingFor[key],
      names: operatorStep(s, v, operators).names,
    };
  const id = key === "CALL" ? v.call_instance : v.certificate_instance;
  const who = can(a, "workflow.protocol.view", { projectId: v.project_id })
    ? pending ? pending.get(id) : workflow(deps).describe(a, id).waitingWith
    : null;
  return { key, step: who?.step ?? waitingFor[key], names: who?.names ?? [] };
}
// Index approved visits before applying list filters, so a hidden earlier
// repair can still flag a repeat on the requested page.
function repeatFlags(history, days) {
  const byMachine = Map.groupBy(
    history.filter(
      (r) =>
        r.result === "COMPLETED" &&
        r.certificate_state === "APPROVED" &&
        r.arrived_at,
    ),
    (r) => r.machine_id,
  );
  return (v) => {
    const at = v.arrived_at ?? v.called_at;
    const previous = byMachine.get(v.machine_id);
    if (!at || !previous || !v.fault_group) return false;
    const day = Date.parse(istDay(at));
    return previous.some((r) => {
      if (
        r.id === v.id ||
        r.fault_group !== v.fault_group ||
        r.arrived_at >= at
      )
        return false;
      const gap = (day - Date.parse(visitDay(r))) / 86400000;
      return gap >= 0 && gap <= days;
    });
  };
}
const summary = (v, repeated) => ({
  id: v.id,
  number: v.number,
  projectId: v.project_id,
  machineId: v.machine_id,
  machine: machineTitle(v),
  date: visitDay(v),
  planned: !v.arrived_at && !v.called_at && !!v.planned_on,
  firm: v.firm_name,
  engineer: v.engineer_name,
  faultGroup: v.fault_group,
  fault: v.fault,
  result: v.result,
  nextOn: v.next_on,
  callState: v.call_state,
  certificateState: v.certificate_state,
  cameAgain: repeated,
  link: visitLink(v.project_id, v.id),
});
export function listVisits(deps, a, q) {
  const { s, projects } = visitScope(deps, a, q.projectId),
    days = cameAgainDays(s);
  const one = (key, list) => {
    if (!q[key]) return "";
    check(Object.hasOwn(list, q[key]), 422, "Invalid filter");
    return q[key];
  };
  const result = one("result", results),
    waiting = one("waiting", waitingFor),
    { machineId = "", search = "", page = "1", size = "50" } = q;
  check(
    [machineId, search].every(
      (x) => typeof x === "string" && x.length <= 250,
    ) &&
      /^[1-9]\d{0,5}$/.test(page) &&
      /^[1-9]\d?$|^100$/.test(size),
    422,
    "Invalid filter",
  );
  const word = search.trim().toLowerCase();
  const operators = new Map();
  const history = projects.flatMap((p) => visitsOf(s, "project_id", p.code));
  const repeated = repeatFlags(history, days);
  const rows = history
    .filter(
      (v) =>
        (!machineId || v.machine_id === machineId) &&
        (!result || v.result === result) &&
        (!waiting || waitingKey(s, v, operators) === waiting) &&
        (!word ||
          [v.number, v.machine, v.tag, v.firm_name, v.engineer_name, v.fault]
            .join(" ")
            .toLowerCase()
            .includes(word)),
    )
    .sort(
      (x, y) =>
        visitDay(y).localeCompare(visitDay(x)) ||
        y.number.localeCompare(x.number),
    );
  const first = (+page - 1) * +size;
  const visible = rows.slice(first, first + +size);
  const pending = pageApprovers(deps, a, s, visible, operators);
  return {
    rows: visible.map((v) => ({
      ...summary(v, repeated(v)),
      waiting: waitingWith(deps, a, s, v, operators, pending),
    })),
    page: +page,
    size: +size,
    total: rows.length,
    machines: projects.flatMap((p) =>
      s
        .all(
          "SELECT id,name,site_tag FROM plant_machines WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name,site_tag",
          s.c,
          p.code,
        )
        .map((m) => ({
          id: m.id,
          projectId: p.code,
          title: m.name + " " + m.site_tag,
        })),
    ),
    canRecord: projects
      .filter((p) => can(a, visitRecord, { projectId: p.code }))
      .map((p) => p.code),
  };
}
export function machineVisits(deps, a, id, projectId) {
  const { s, projects } = visitScope(deps, a, projectId ?? "all");
  const m = valid(id) && s.find("plant_machines", id);
  check(
    m && projects.some((p) => p.code === m.project_id),
    403,
    "Machine access denied",
  );
  const operators = new Map();
  const history = visitsOf(s, "machine_id", id);
  const repeated = repeatFlags(history, cameAgainDays(s));
  const pending = pageApprovers(deps, a, s, history, operators);
  return {
    rows: history.map((v) => ({
      ...summary(v, repeated(v)),
      waiting: waitingWith(deps, a, s, v, operators, pending),
    })),
    cover: coverOf(s, id, today(deps)),
    canRecord: can(a, visitRecord, { projectId: m.project_id }),
  };
}
// Records of the same machine that the visit can be linked to.
function linkChoices(s, v) {
  const rows = (sql, ...more) =>
    s.all(sql, s.c, v.project_id, v.machine_id, ...more);
  return {
    repairs: rows(
      "SELECT id,number||' · '||fault AS label FROM plant_records WHERE company_id=? AND project_id=? AND machine_id=? AND kind='repair' AND deleted_at IS NULL ORDER BY due_on DESC",
    ),
    jobs: rows(
      "SELECT id,number||' · '||note AS label FROM plant_actions WHERE company_id=? AND project_id=? AND machine_id=? AND kind='job-cards' AND deleted_at IS NULL ORDER BY day DESC",
    ),
    plans: rows(
      "SELECT a.id,a.number||' · '||a.note AS label FROM plant_actions a JOIN plant_pm_plans t ON t.id=a.id WHERE a.company_id=? AND a.project_id=? AND a.machine_id=? AND a.deleted_at IS NULL ORDER BY a.day DESC",
    ),
    visits: rows(
      "SELECT id,number||' · '||fault AS label FROM plant_service_visits WHERE company_id=? AND project_id=? AND machine_id=? AND id<>? AND deleted_at IS NULL ORDER BY created_at DESC",
      v.id,
    ),
  };
}
export function readVisit(deps, a, id, projectId) {
  const { s, v } = visitOf(deps, a, id, projectId),
    p = { projectId: v.project_id },
    days = cameAgainDays(s),
    step = operatorStep(s, v),
    own = v.created_by === s.me && can(a, visitRecord, p),
    certificateOpen = open(
      v.certificate_state && { status: v.certificate_state },
    ),
    callOpen = open(v.call_state && { status: v.call_state }),
    choices = linkChoices(s, v),
    label = (list, key) => {
      const row = list.find((x) => x.id === key);
      return row ? { id: row.id, label: row.label } : null;
    };
  const repair = v.repair_id && stateOf(s, "PLANT_RECORD", v.repair_id);
  const history = visitsOf(s, "machine_id", v.machine_id);
  const repeated = repeatFlags(history, days);
  const cameAgainOf = cameAgain(s, v, days);
  return {
    ...summary(v, !!cameAgainOf),
    version: v.version,
    maker: v.maker,
    madeAt: v.created_at,
    reason: v.reason,
    firmPhone: v.firm_phone,
    firmGstin: v.firm_gstin,
    engineerPhone: v.engineer_phone,
    calledAt: v.called_at,
    plannedOn: v.planned_on,
    hasEstimate: v.estimate_paise != null,
    ...(can(a, costs, p) ? { estimatePaise: v.estimate_paise } : {}),
    payer: v.payer,
    urgent: !!v.urgent,
    urgentReason: v.urgent_reason,
    arrivedAt: v.arrived_at,
    leftAt: v.left_at,
    meterMilli: v.meter_milli,
    meterUnit: s.find("plant_machine_units", v.machine_id)?.meter ?? "HOUR",
    workDone: v.work_done,
    remaining: v.remaining,
    parts: partRows(s, id).map((r) => ({
      name: r.name,
      quantityMilli: r.quantity_milli,
      condition: r.condition,
      oldPart: r.old_part,
      source: r.source,
    })),
    files: filesOf(deps, a, id),
    operator: {
      state: step.state,
      names: step.names,
      works: step.works,
      by: step.by,
      at: step.at,
      reason: step.reason,
    },
    operatorSkip: v.operator_skip,
    authorisedAt: v.authorised_at,
    authorisedAfter: !!(
      v.authorised_at &&
      v.arrived_at &&
      v.authorised_at > v.arrived_at
    ),
    certifiedAt: v.certified_at,
    cameAgainOf,
    cover: coverOf(s, v.machine_id, visitDay(v)),
    waiting: waitingWith(deps, a, s, v),
    missing: certificateOpen ? missingParts(s, v) : [],
    links: {
      repair: label(choices.repairs, v.repair_id),
      job: label(choices.jobs, v.job_id),
      plan: label(choices.plans, v.plan_id),
      previous: label(choices.visits, v.previous_id),
    },
    choices: own && certificateOpen ? choices : null,
    machineLink: can(a, "plant.register.view", p)
      ? equipmentLink(v.project_id, v.machine_id)
      : null,
    // The breakdown closes only through its own approval.
    closeBreakdown:
      v.certified_at &&
      v.result === "COMPLETED" &&
      repair?.status === "SUBMITTED" &&
      can(a, "plant.register.view", p)
        ? v.repair_id
        : null,
    canEdit: own && certificateOpen,
    canEditCall: own && certificateOpen && callOpen,
    canSendCall: own && callOpen,
    canSubmit: own && certificateOpen,
    canCheck:
      !!v.result &&
      step.state === "WAITING" &&
      certificateOpen &&
      v.created_by !== s.me &&
      step.people.some((x) => x.id === s.me),
    canRecord: can(a, visitRecord, p),
    earlier: history
      .filter((x) => x.id !== id)
      .slice(0, 10)
      .map((x) => summary(x, repeated(x))),
  };
}
