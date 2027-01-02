import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import {
  entries,
  field,
  milli,
  pageScope,
  partEnabled,
  writeScope,
} from "./entries.js";
import { operation } from "../../../shared/plantPages.js";
import { plantEnabled } from "./service.js";
import { workOf } from "./works.js";

export function machineUnits(s, id) {
  return (
    s.one(
      "SELECT u.meter,u.idle_limit_milli,p.limit_milli,p.operator_name FROM plant_machines m LEFT JOIN plant_machine_units u ON m.id=u.id AND u.deleted_at IS NULL LEFT JOIN plant_profiles p ON m.id=p.machine_id AND p.deleted_at IS NULL WHERE m.company_id=? AND m.id=?",
      s.c,
      id,
    ) || {}
  );
}
export function shiftFields(s, r, b) {
  const km = machineUnits(s, r.machine_id).meter === "KM";
  const work =
    km || (b.working !== undefined && b.working !== "")
      ? milli(b, "working", true)
      : r.closing_milli - r.opening_milli;
  field(
    km || work === r.closing_milli - r.opening_milli,
    "working",
    "Hours must equal closing minus opening",
  );
  const value = (k) =>
    milli({ [k]: b[k] == null || b[k] === "" ? "0" : b[k] }, k, true);
  const idle = value("idle"),
    down = value("breakdown"),
    diesel = value("diesel"),
    idleFuel = value("idleDiesel");
  field(
    idle + down <= r.available_milli && work + idle + down <= r.available_milli,
    "idle",
    "Working, idle and breakdown exceed shift hours",
  );
  field(!idle || valid(b.idleReason), "idleReason", "Enter the idle reason");
  field(
    idleFuel <= diesel && (!idleFuel || idle) && (!(diesel - idleFuel) || work),
    "idleDiesel",
    "Check diesel against running and idle hours",
  );
  field(!diesel || valid(b.slip), "slip", "Enter the diesel slip");
  const operator = b.operator ?? s.person(s.me).name;
  field(valid(operator), "operator", "Enter the operator");
  return {
    wbs_code: workOf(s, r.project_id, b.wbsCode),
    operator: operator.trim(),
    working_milli: work,
    idle_milli: idle,
    idle_reason: idle ? b.idleReason.trim() : null,
    breakdown_milli: down,
    diesel_milli: diesel,
    idle_diesel_milli: idleFuel,
    slip: diesel ? b.slip.trim() : null,
  };
}
export function detailFields(s, r) {
  const d = s.find("plant_shift_details", r.id);
  return d
    ? {
        operator: d.operator,
        working: d.working_milli / 1000,
        idle: d.idle_milli / 1000,
        idleReason: d.idle_reason,
        breakdown: d.breakdown_milli / 1000,
        diesel: d.diesel_milli / 1000,
        idleDiesel: d.idle_diesel_milli / 1000,
        slip: d.slip,
        wbsCode: d.wbs_code,
      }
    : {};
}
export function meterRule(deps, a, id) {
  const s = store(deps, a),
    photo = s.find("plant_meter_photos", id);
  if (!photo) return null;
  const r = s.find("plant_entries", photo.entry_id);
  if (!r) return null;
  const projectId = r.project_id,
    log = r.kind === "logs",
    page = operation(log ? "logs" : "fuel-tanks");
  return {
    projectId,
    purpose: "METER",
    name: r.number,
    link: page.path + "?project=" + projectId + "&id=" + r.id,
    canView:
      plantEnabled(deps, a) &&
      partEnabled(deps, a, page) &&
      (can(a, page.permission, { projectId }) ||
        (s.me === r.created_by && can(a, "plant.log.create", { projectId }))),
    canRemove: false,
    attachmentKinds: ["PROOF"],
    canAttach:
      r.created_by === s.me &&
      can(a, "plant.log.create", { projectId }) &&
      !s.one(
        "SELECT id FROM core_record_files WHERE entity_id=? AND entity_type='plant_meter'",
        id,
      ),
  };
}
export function attachMeter(deps, a, kind, id, b, key) {
  const s = writeScope(deps, a, kind, b);
  const r = entries(s, b.projectId).find((e) => e.id === id && e.kind === kind);
  check(r, 404, "Entry unavailable");
  check(r.created_by === s.me, 403, "Only the maker can attach a photo");
  check(["DRAFT", "RETURNED"].includes(r.state), 409, "Entry locked");
  const position = kind === "logs" ? (b.position ?? "opening") : "dip";
  check(
    (kind !== "logs" || ["opening", "closing"].includes(position)) &&
      valid(b.fileId),
    422,
    "Choose a meter photo",
  );
  const service = files(deps),
    f = service.get(a, b.fileId);
  check(
    f.meta.purpose === "METER" && f.mime.startsWith("image/"),
    422,
    "Choose a METER photo",
  );
  check(
    !s.one(
      "SELECT id FROM plant_meter_photos WHERE (entry_id=? AND position=?) OR file_id=?",
      id,
      position,
      f.id,
    ),
    409,
    "Meter photo already attached",
  );
  const photoId = s.save("plant_meter_photos", {
    entry_id: id,
    position,
    file_id: f.id,
  });
  service.attach(
    a,
    {
      entityType: "plant_meter",
      entityId: photoId,
      fileId: f.id,
      kind: "PROOF",
      purpose: "METER",
    },
    key,
  );
  return { id, fileId: f.id, position };
}
export function meterPhotos(s, id) {
  return s.all(
    "SELECT position,file_id FROM plant_meter_photos WHERE company_id=? AND entry_id=? AND deleted_at IS NULL",
    s.c,
    id,
  );
}
export function checkShift(deps, a, d, r) {
  const s = store(deps, a);
  check(
    r.kind === "logs" &&
      d.submitted_by === r.created_by &&
      d.project_id === r.project_id &&
      d.doc_no === r.number,
    403,
    "Only the operator can attest this shift",
  );
  check(
    meterPhotos(s, r.id).some((f) => f.position === "opening"),
    422,
    "Attach the opening meter photo",
  );
  if (d.status === "APPROVED") {
    const pm = s.role("PM", r.project_id);
    check(pm, 422, "Assign a project manager");
    s.assign(
      "plant-log:" + r.id,
      pm.id,
      r.project_id,
      "plant",
      "Shift certified",
      r.number + " · " + r.day,
      today(deps),
      "/plant/logs?project=" + r.project_id + "&id=" + r.id,
      "plant.register.view",
    );
  }
}
export function checkReviewer(deps, a, d, t, action) {
  const s = store(deps, a);
  if (t.seq === 2 && action === "approve")
    check(
      !s.one(
        "SELECT id FROM wf_history WHERE instance_id=? AND seq=1 AND created_by=? AND action='approve'",
        d.id,
        s.me,
      ),
      403,
      "You verified this shift; someone else must certify it",
    );
  check(
    can(a, "plant.log.approve", { projectId: d.project_id }),
    403,
    "Shift approval denied",
  );
}
export function logHistory(deps, a, id, q) {
  const { s, projects } = pageScope(deps, a, operation("logs"), q.projectId);
  const row = s.find("plant_entries", id);
  check(
    row?.kind === "logs" && projects.some((p) => p.code === row.project_id),
    403,
    "Shift access denied",
  );
  const r = entries(s, row.project_id).find((e) => e.id === id);
  check(r.instance || s.me === r.created_by, 403, "Draft is private");
  const pm = s.find("ui_work_items", "plant-log:" + id);
  const protocol = r.instance
    ? workflow(deps).protocol(a, { docType: r.doc_type, docId: id })
    : null;
  const attested = protocol?.history
    .filter((h) => h.seq === 0 && ["submit", "resubmit"].includes(h.action))
    .at(-1);
  const steps = [
    {
      code: "OPERATOR",
      label: "Operator attested",
      by: attested?.by,
      at: attested?.at,
      state: attested ? "Attested" : "Pending",
    },
    ...(protocol?.steps ?? []),
  ];
  if (r.doc_type === "PLANT_LOG")
    steps.push({
      code: "PM",
      label: "Project manager told",
      by: pm ? s.person(pm.user_id)?.name : null,
      at: pm?.created_at,
      state: pm ? "Told" : "Pending",
    });
  return {
    steps,
    history: protocol?.history ?? [],
    taskId: protocol?.taskId,
    canAct: protocol?.canAct ?? [],
    details: detailFields(s, r),
    photos: meterPhotos(s, id).map((f) => ({
      position: f.position,
      url: files(deps).get(a, f.file_id).downloadUrl,
    })),
  };
}
