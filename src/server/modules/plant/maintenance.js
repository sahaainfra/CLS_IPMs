import { submitSchedule } from "./planRevisions.js";
import { actions } from "./actions.js";
import { entries, field, milli, writeEntry } from "./entries.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { offset } from "../updates/store.js";
import { files } from "../core/files/service.js";

export function savePlan(s, id, b) {
  const m = s.find("plant_machines", b.machineId),
    units = s.find("plant_machine_units", b.machineId);
  field(
    m?.project_id === b.projectId && (!b.byClass || units?.class_item_id),
    "machineId",
    "Choose a machine and class",
  );
  field(
    ["DAY", units?.meter ?? "HOUR"].includes(b.unit),
    "unit",
    "Choose days or the machine meter",
  );
  const interval = Number(b.interval),
    warning = Number(b.warning ?? 0);
  field(
    Number.isInteger(interval) &&
      interval > 0 &&
      interval <= 100000 &&
      Number.isInteger(warning) &&
      warning >= 0 &&
      warning < interval,
    "interval",
    "Check the interval and warning",
  );
  field(valid(b.checklist), "checklist", "Enter the service checklist");
  const days = b.unit === "DAY";
  if (days)
    field(
      date(b.lastDay) && b.lastDay < "9700-01-01",
      "lastDay",
      "Choose the last service date",
    );
  const values = {
    class_id: b.byClass ? units.class_item_id : null,
    unit: b.unit,
    interval_count: interval,
    warning,
    last_milli: days ? null : milli({ last: String(b.last) }, "last", true),
    last_day: days ? b.lastDay : null,
    critical: +!!b.critical,
    checklist: b.checklist.trim(),
  };
  s.save("plant_pm_plans", values, s.find("plant_pm_plans", id), id);
}
export function submitPlan(deps, a, b, key) {
  const row = writeEntry(
    deps,
    a,
    "pm-schedule",
    { ...b, note: b.checklist },
    "create",
    key,
  );
  submitSchedule(deps, a, row, b);
  return { ...row, state: "SUBMITTED" };
}
const format = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
export function plansFor(s, g) {
  const rows = s.all(
    `SELECT t.*,a.number,a.machine_id,a.day FROM plant_pm_plans t JOIN plant_actions a ON a.id=t.id JOIN wf_instances w ON w.company_id=a.company_id AND w.doc_id=a.id AND w.doc_type='PLANT_ACTION' WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL AND t.deleted_at IS NULL AND w.status='APPROVED' AND w.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM core_revisions v WHERE v.company_id=a.company_id AND v.entity_type='PLANT_ACTION' AND v.record_id=t.id AND v.status<>'APPROVED_IN_FORCE' AND v.deleted_at IS NULL) ORDER BY t.created_at DESC,t.id DESC`,
    s.c,
    g.projectId,
  );
  const readings = new Map();
  const read = (id, n) =>
    readings.set(id, Math.max(readings.get(id) ?? 0, n ?? 0));
  for (const p of s.all(
    "SELECT machine_id,opening_milli FROM plant_profiles WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    s.c,
    g.projectId,
  ))
    read(p.machine_id, p.opening_milli);
  for (const r of g.observations)
    if (r.kind === "shift" && r.approval === "APPROVED")
      read(r.machineId, r.meterMilli);
  for (const r of entries(s, g.projectId))
    if (r.kind === "logs" && r.state === "APPROVED")
      read(r.machine_id, r.closing_milli);
  return g.lists.machinesOnSite.flatMap((m) => {
    const seen = new Set();
    return rows.flatMap((r) => {
      if (r.class_id ? r.class_id !== m.classId : r.machine_id !== m.id)
        return [];
      const key = [r.class_id, r.unit, r.checklist].join(":");
      if (seen.has(key)) return [];
      seen.add(key);
      const days = r.unit === "DAY",
        unit = days ? "days" : r.unit === "KM" ? "km" : "h";
      const next = days
        ? offset(r.last_day, r.interval_count)
        : r.last_milli / 1000 + r.interval_count;
      const remaining = days
        ? (Date.parse(next) - Date.parse(g.day)) / 86400000
        : Math.round(next * 1000 - (readings.get(m.id) ?? 0)) / 1000;
      const text = format(Math.abs(remaining)) + " " + unit;
      return [
        {
          id: r.id,
          number: r.number,
          projectId: g.projectId,
          machineId: m.id,
          sourceMachine: r.machine_id,
          code: m.code,
          tag: m.tag,
          classId: r.class_id,
          day: r.day,
          unit: r.unit,
          interval: r.interval_count,
          warning: r.warning,
          critical: !!r.critical,
          checklist: r.checklist,
          last: days ? r.last_day : r.last_milli / 1000,
          next,
          remaining,
          overdue: remaining < 0,
          due: remaining <= r.warning,
          label: remaining < 0 ? "Overdue " + text : text + " left",
        },
      ];
    });
  });
}
export function jobFile(deps, a, s, id, b, key) {
  const row = actions(s, b.projectId).find(
    (r) => r.kind === "job-cards" && r.id === id,
  );
  check(
    row && (row.created_by === s.me || row.state === "APPROVED"),
    403,
    "Job card unavailable",
  );
  check(valid(b.fileId), 422, "Select a bill");
  const f = files(deps),
    doc = f.get(a, b.fileId);
  check(
    doc.meta.purpose === "OTHER" &&
      (doc.mime.startsWith("image/") || doc.mime === "application/pdf"),
    422,
    "Choose a photo or PDF",
  );
  return f.attach(
    a,
    {
      entityType: "plant_job",
      entityId: id,
      kind: "BILL",
      fileId: doc.id,
      purpose: "OTHER",
    },
    key,
  );
}
