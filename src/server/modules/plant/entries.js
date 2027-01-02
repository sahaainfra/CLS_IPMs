import { classFor, activateMaster } from "./master.js";
import { saveReceipt, deliveries, matchStoreIssue } from "./diesel.js";
import {
  meterPhotos,
  machineUnits,
  shiftFields,
  checkShift,
  checkReviewer,
} from "./shifts.js";
import { fleetPage } from "../../../shared/fleet.js";
import { writeAction } from "./actions.js";
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { forms, operation } from "../../../shared/plantPages.js";
import { plantView } from "../../../shared/plant.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store } from "../updates/store.js";
import { stopLift } from "../hse/permitDays.js";
import { plantScope } from "./service.js";

const series = {
  equipment: "machine:EQ",
  requisitions: "EQR",
  allocations: "EQA",
  logs: "LOG",
  "fuel-issue": "FUEL",
  "fuel-dip": "DIP",
};
const view = (kind) =>
  operation(kind.startsWith("fuel-") ? "fuel-issues" : kind);
export const partEnabled = (deps, a, page) =>
  isEnabled(deps.db, page.flag, deps.config.mode, a.companyId);
export function pageScope(deps, a, page, projectId) {
  check(page, 422, "Invalid machinery page");
  const scope = plantScope(
    deps,
    a,
    projectId,
    false,
    page.permission === "plant.fleet.costs" ? page.permission : plantView,
  );
  check(partEnabled(deps, a, page), 404, "Page unavailable");
  const projects = scope.projects.filter((p) =>
    can(a, page.permission, { projectId: p.code }),
  );
  check(projects.length, 403, "Page access denied");
  return { s: scope.s, projects };
}
export function writeScope(deps, a, kind, body) {
  const fleet = fleetPage(kind);
  check(fleet?.series || Object.hasOwn(forms, kind), 422, "Unknown entry type");
  const page = fleet || operation(forms[kind]);
  const { s } = pageScope(deps, a, page, body?.projectId);
  check(
    valid(body?.projectId) && body.projectId !== "all",
    422,
    "Select one project",
  );
  if (fleet)
    check(
      (kind !== "hire-bill" ||
        can(a, "plant.hire_bill.create", { projectId: body.projectId })) &&
        can(a, "plant.machine.create", { projectId: body.projectId }),
      403,
      "Entry access denied",
    );
  return s;
}
export function entries(s, p) {
  return s.all(
    `SELECT e.*,COALESCE(w.status,'DRAFT') AS state, w.id AS instance,w.doc_type,sd.working_milli,sd.idle_milli,sd.diesel_milli,sd.idle_diesel_milli,sd.wbs_code,mu.meter,
 m.site_tag AS tag,m.name AS machine, t.name AS depot, u.name AS maker, r.number AS requisition
 FROM plant_entries e LEFT JOIN wf_instances w ON w.company_id=e.company_id AND w.project_id=e.project_id AND w.doc_type IN ('PLANT_ENTRY','PLANT_LOG') AND w.doc_id=e.id AND w.deleted_at IS NULL
 LEFT JOIN plant_shift_details sd ON sd.id=e.id LEFT JOIN plant_machine_units mu ON mu.id=e.machine_id
 LEFT JOIN plant_machines m ON m.id=e.machine_id AND m.company_id=e.company_id
 LEFT JOIN proj_stores t ON t.id=e.store_id AND t.company_id=e.company_id
 LEFT JOIN iam_users u ON u.id=e.created_by AND u.company_id=e.company_id
 LEFT JOIN plant_entries r ON r.id=e.request_id AND r.company_id=e.company_id
 WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL ORDER BY e.day,e.created_at,e.id`,
    s.c,
    p,
  );
}
export function field(ok, key, message) {
  if (!ok)
    throw Object.assign(Error(message), {
      status: 422,
      fieldErrors: { [key]: message },
    });
}
export function milli(b, key, zero = false) {
  const v = b[key];
  field(
    typeof v === "string" &&
      /^\d{1,9}(?:\.\d{1,3})?$/.test(v) &&
      (zero || Number(v) > 0),
    key,
    "Enter litres or hours with up to three decimals",
  );
  return Math.round(Number(v) * 1000);
}
function parse(s, kind, b) {
  const p = b.projectId;
  field(date(b.day), "day", "Choose a valid date");
  field(valid(b.note), "note", "Enter up to 200 characters");
  const r = { project_id: p, kind, day: b.day, note: b.note.trim() };
  if (kind === "equipment") {
    field(
      valid(b.tag) && /^[A-Z0-9][A-Z0-9-]{0,23}$/.test(b.tag),
      "tag",
      "Use capital letters, numbers or hyphens",
    );
    field(
      ["Owned", "Hired"].includes(b.ownership),
      "ownership",
      "Choose ownership",
    );
    r.site_tag = b.tag;
    r.hired = +(b.ownership === "Hired");
  }
  if (["requisitions", "allocations"].includes(kind)) {
    field(
      date(b.through) && b.through >= b.day,
      "through",
      "End date precedes start",
    );
    r.through_on = b.through;
  }
  if (["allocations", "logs", "fuel-issue"].includes(kind)) {
    const m = valid(b.machineId) && s.find("plant_machines", b.machineId);
    field(
      m?.project_id === p && m.on_site,
      "machineId",
      "Choose a machine on this project",
    );
    r.machine_id = m.id;
  }
  if (kind === "allocations") {
    r.request_id = b.requestId || null;
    field(
      !r.request_id ||
        entries(s, p).some(
          (e) =>
            e.id === r.request_id &&
            e.kind === "requisitions" &&
            e.state === "APPROVED" &&
            r.day >= e.day &&
            r.through_on <= e.through_on,
        ),
      "requestId",
      "Choose an approved request covering these dates",
    );
  }
  if (kind === "logs") {
    field(["Day", "Night"].includes(b.shift), "shift", "Choose a shift");
    r.shift = b.shift;
    r.opening_milli = milli(b, "opening", true);
    r.closing_milli = milli(b, "closing", true);
    r.available_milli = milli(b, "available");
    field(r.available_milli <= 24000, "available", "Enter at most 24 hours");
    field(
      r.closing_milli >= r.opening_milli &&
        (machineUnits(s, r.machine_id).meter === "KM" ||
          r.closing_milli - r.opening_milli <= r.available_milli),
      "closing",
      "Check meter readings against available hours",
    );
  }
  if (kind.startsWith("fuel-")) {
    field(
      valid(b.storeId) && s.find("proj_stores", b.storeId)?.project_id === p,
      "storeId",
      "Choose a store on this project",
    );
    r.store_id = b.storeId;
    r.litres_milli = milli(b, "litres", kind === "fuel-dip");
  }
  return r;
}
// A dip is the closing observation. Issues for that day precede the dip.
// A measured balance resets the book stock and preserves the discrepancy for review.
export function ledger(rows) {
  let stock = null,
    issued = 0;
  const movements = [];
  for (const r of [...rows].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      ["receipt", "fuel-issue", "fuel-dip"].indexOf(a.kind) -
        ["receipt", "fuel-issue", "fuel-dip"].indexOf(b.kind),
  )) {
    if (r.kind === "receipt") stock = (stock ?? 0) + r.litres_milli;
    else if (r.kind === "fuel-issue") {
      field(
        stock !== null && stock >= r.litres_milli,
        "litres",
        "Check available fuel and the opening dip",
      );
      stock -= r.litres_milli;
      issued += r.litres_milli;
    } else {
      movements.push({
        ...r,
        expected: stock,
        variance: stock === null ? null : r.litres_milli - stock,
      });
      stock = r.litres_milli;
    }
  }
  return { stock, issued, movements };
}
function validate(s, r) {
  const active = entries(s, r.project_id).filter(
    (e) => e.id !== r.id && ["SUBMITTED", "APPROVED"].includes(e.state),
  );
  if (r.kind === "equipment")
    field(
      !s.one(
        "SELECT id FROM plant_machines WHERE company_id=? AND project_id=? AND site_tag=?",
        s.c,
        r.project_id,
        r.site_tag,
      ) && !active.some((e) => e.site_tag === r.site_tag),
      "tag",
      "Tag already in use",
    );
  if (r.kind === "allocations") {
    const repair = s.one(
      `SELECT r.id FROM plant_records r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='PLANT_RECORD' AND w.doc_id=r.id AND w.deleted_at IS NULL
    WHERE r.company_id=? AND r.machine_id=? AND r.kind='repair' AND r.deleted_at IS NULL AND r.due_on<=? AND COALESCE(w.status,'') NOT IN ('APPROVED','WITHDRAWN','REJECTED')`,
      s.c,
      r.machine_id,
      r.through_on,
    );
    field(!repair, "machineId", "Machine under repair");
  }
  if (r.kind === "allocations")
    field(
      !active.some(
        (e) =>
          e.kind === r.kind &&
          e.machine_id === r.machine_id &&
          e.day <= r.through_on &&
          e.through_on >= r.day,
      ),
      "day",
      "Machine already allocated for these dates",
    );
  if (r.kind === "logs") {
    const shifts = active.filter(
      (e) => e.kind === r.kind && e.machine_id === r.machine_id,
    );
    field(
      !shifts.some((e) => e.day === r.day && e.shift === r.shift),
      "shift",
      "Shift already recorded",
    );
    field(
      !shifts.some(
        (e) => e.day === r.day && e.available_milli + r.available_milli > 24000,
      ),
      "available",
      "Total shifts exceed 24 hours",
    );
    const earlier = s.one(
      "SELECT MAX(meter_milli) AS meter FROM plant_records WHERE company_id=? AND machine_id=? AND kind='shift' AND deleted_at IS NULL AND due_on<?",
      s.c,
      r.machine_id,
      r.day,
    );
    field(
      earlier.meter === null || r.opening_milli >= earlier.meter,
      "opening",
      "Meter readings overlap another shift",
    );
    for (const e of shifts)
      field(
        e.day + e.shift < r.day + r.shift
          ? e.closing_milli <= r.opening_milli
          : r.closing_milli <= e.opening_milli,
        "opening",
        "Meter readings overlap another shift",
      );
  }
  if (r.store_id) {
    const movements = active.filter((e) => e.store_id === r.store_id);
    if (r.kind === "fuel-dip")
      field(
        !movements.some((e) => e.kind === r.kind && e.day === r.day),
        "day",
        "Closing dip already recorded",
      );
    ledger([
      ...deliveries(s, r.project_id).filter((e) => e.store_id === r.store_id),
      ...movements.filter(
        (e) => e.state === "APPROVED" || e.kind === "fuel-issue",
      ),
      r,
    ]);
  }
}
// A crane that worked in this shift lifted under an active permit (ERP-118).
const craneGate = (deps, a, r, detail) =>
  stopLift(deps, a, {
    projectId: r.project_id,
    machineId: r.machine_id,
    day: r.day,
    shift: r.shift,
    workingMilli: detail?.working_milli ?? r.closing_milli - r.opening_milli,
  });
export function writeEntry(deps, a, kind, b, action, key) {
  const s = writeScope(deps, a, kind, b),
    p = b.projectId;
  if (fleetPage(kind)) return writeAction(deps, a, s, kind, b, action, key);
  const old =
    action === "create"
      ? null
      : entries(s, p).find((e) => e.id === b.id && e.kind === kind);
  if (action !== "create") {
    check(old, 404, "Entry not found");
    check(old.created_by === a.userId, 403, "Only the maker can edit");
    check(
      ["DRAFT", "RETURNED"].includes(old.state) && old.version === b.version,
      409,
      "Entry changed or locked",
    );
  }
  if (kind === "equipment" && old && s.find("plant_master_details", old.id))
    check(action === "submit", 409, "Master details are locked");
  if (action === "submit") {
    if (kind === "logs")
      field(
        meterPhotos(s, old.id).some((f) => f.position === "opening"),
        "opening",
        "Attach the opening meter photo",
      );
    validate(s, old);
    if (kind === "logs")
      craneGate(deps, a, old, s.find("plant_shift_details", old.id));
    const flow = workflow(deps);
    if (old.instance) flow.transition(a, old.instance, "resubmit", {}, key);
    else
      flow.submit(
        a,
        {
          docType: kind === "logs" ? "PLANT_LOG" : "PLANT_ENTRY",
          docNo: old.number,
          docId: old.id,
          projectId: p,
          amount: 0,
        },
        key,
      );
    return { id: old.id, number: old.number, state: "SUBMITTED" };
  }
  const r = parse(s, kind, b),
    id = old?.id ?? randomUUID();
  const detail = kind === "logs" ? shiftFields(s, r, b) : null;
  validate(s, { ...r, id });
  if (detail) craneGate(deps, a, r, detail);
  if (!old) {
    const code =
      kind === "equipment" && b.classId
        ? "machine:" + classFor(s, b).machine_type
        : series[kind];
    ensureSeries(deps.db, {
      companyId: s.c,
      userId: s.me,
      series: code,
      createPermission: operation(forms[kind]).permission,
    });
    r.number = issueNumber(deps.db, {
      companyId: s.c,
      projectId: p,
      actor: a,
      series: code,
      requestKey: id,
    });
  }
  s.save("plant_entries", r, old ? s.find("plant_entries", id) : null, id);
  if (kind === "fuel-issue") saveReceipt(s, id, b, r.number ?? old.number);
  if (detail)
    s.save(
      "plant_shift_details",
      detail,
      s.find("plant_shift_details", id),
      id,
    );
  return {
    id,
    number: r.number ?? old.number,
    version: (old?.version ?? 0) + 1,
    state: old?.state ?? "DRAFT",
  };
}
export function entryResolver(deps, log = false) {
  return {
    chain: log ? "PLANT_LOG" : "STANDARD_PROJECT_NO_MONEY",
    beforeAction: log ? (...args) => checkReviewer(deps, ...args) : undefined,
    canView(a, id, projectId) {
      const row = store(deps, a).find("plant_entries", id);
      if (row?.project_id !== projectId || (log && row.kind !== "logs"))
        return false;
      const page = view(row.kind);
      return (
        isEnabled(
          deps.db,
          "ff.plant.register",
          deps.config.mode,
          a.companyId,
        ) &&
        partEnabled(deps, a, page) &&
        can(a, plantView, { projectId }) &&
        (can(a, page.permission, { projectId }) ||
          (row.kind.startsWith("fuel-") &&
            row.created_by === a.userId &&
            can(a, "plant.log.create", { projectId })))
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id });
      const r = entries(s, d.project_id).find((e) => e.id === d.doc_id);
      return {
        plant: [
          r.number,
          r.note,
          r.hired == null ? null : r.hired ? "Hired" : "Owned",
          r.day,
          r.through_on,
          r.tag || r.site_tag,
          r.requisition,
          r.depot,
          r.shift,
          r.litres_milli != null
            ? (r.litres_milli / 1000).toLocaleString("en-IN") + " L"
            : null,
          r.shift
            ? (r.opening_milli / 1000).toLocaleString("en-IN") +
              " – " +
              (r.closing_milli / 1000).toLocaleString("en-IN") +
              (r.meter === "KM" ? " km" : " h")
            : null,
        ].filter(Boolean),
      };
    },
    onDecision(a, d) {
      if (!["SUBMITTED", "APPROVED"].includes(d.status)) return;
      const s = store(deps, a),
        r = s.find("plant_entries", d.doc_id);
      if (log) checkShift(deps, a, d, r);
      else if (r.kind === "logs")
        check(
          !s.find("plant_shift_details", r.id),
          403,
          "Use equipment log verification",
        );
      validate(s, r);
      if (d.status === "APPROVED" && r.kind === "fuel-issue")
        matchStoreIssue(s, r.project_id, r.id);
      if (d.status === "APPROVED" && r.kind === "equipment")
        s.save(
          "plant_machines",
          {
            project_id: r.project_id,
            code: r.number,
            name: r.note,
            site_tag: r.site_tag,
            fleet_no: r.site_tag,
            hired: r.hired,
            on_site: 1,
            working: 0,
          },
          null,
          r.id,
        );
      if (d.status === "APPROVED" && r.kind === "equipment")
        activateMaster(s, r);
    },
  };
}
