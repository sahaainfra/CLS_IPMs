import { can } from "../../platform/authz/index.js";
import { fleetPage } from "../../../shared/fleet.js";
import { operation } from "../../../shared/plantPages.js";
import { check, valid } from "../eng/validators.js";
import { offset } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { actions } from "./actions.js";
import { entries, partEnabled } from "./entries.js";
import { actionRow, deployed, nextService } from "./fleet.js";
import { canAdd, documents } from "./documents.js";
import { plantScope, projectRegister } from "./service.js";

const qty = (n) =>
  (n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const hours = (n) => (n == null ? null : qty(n) + " h");
const byDate = (a, b) => b.day.localeCompare(a.day);
export function machineScope(deps, a, id, projectId, write = false) {
  const { s, projects } = plantScope(deps, a, projectId);
  check(valid(id), 422, "Choose a machine");
  const m = s.find("plant_machines", id);
  const p = projects.find((x) => x.code === m?.project_id);
  check(p && (!write || canAdd(a, p.code)), 403, "Machine access denied");
  return { s, m, p };
}
function details(m, profile, g, active, observations) {
  const measure = (n) =>
    profile.meter === "KM" && n != null ? qty(n) + " km" : hours(n);
  const last = active.filter((r) => r.kind === "logs").at(-1);
  const shift = observations.filter((r) => r.kind === "shift").at(-1);
  const meter =
    last && (!shift || last.day >= shift.due)
      ? last.closing_milli
      : shift?.meterMilli;
  return {
    Identity: {
      "Equipment code": m.code,
      "Site tag": m.site_tag,
      Machine: m.name,
      Make: profile.make,
      Model: profile.model,
      ...(profile.chassis ||
      profile.registration ||
      profile.capacity ||
      profile.engine
        ? {
            Chassis: profile.chassis,
            Registration: profile.registration,
            Capacity: profile.capacity,
            Engine: profile.engine,
          }
        : {}),
    },
    Ownership: {
      Ownership: m.hired ? "Hired" : "Owned",
      Owner: profile.owner_name,
      Supplier: profile.supplier,
      "Acquired on": profile.acquired_on,
      "Year built": profile.built_year,
    },
    Meter: {
      "Serial number": profile.serial,
      "Opening meter": measure(profile.opening_milli),
      "Latest meter": measure(meter ?? profile.opening_milli),
      "Last reading": [last?.day, shift?.due].filter(Boolean).sort().at(-1),
      "Diesel limit": profile.limit_milli
        ? qty(profile.limit_milli) + " L/h"
        : null,
    },
    Operator: {
      Operator: profile.operator_name,
      "Employee code": profile.employee_code,
      Licence: profile.licence,
      "Licence expiry": profile.licence_end,
      "Machine category": profile.category,
    },
    Location: {
      Project: g.name,
      "Home base": profile.home_base,
      Site: profile.site,
      Zone: profile.zone,
      Deployment: deployed(active, m.id, g.day)?.note,
    },
  };
}
function history(s, m, allowed) {
  const linked = new Map([[m.id, m.site_tag]]);
  for (const table of [
    "plant_profiles",
    "plant_documents",
    "plant_records",
    "plant_entries",
    "plant_actions",
    "plant_checks",
  ]) {
    for (const r of s.all(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND machine_id=? AND project_id=?",
      s.c,
      m.id,
      m.project_id,
    )) {
      if (table === "plant_actions" && !allowed(fleetPage(r.kind))) continue;
      if (
        ["plant_actions", "plant_entries"].includes(table) &&
        r.created_by !== s.me &&
        !s.one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_id=? AND deleted_at IS NULL",
          s.c,
          r.id,
        )
      )
        continue;
      linked.set(
        r.id,
        [r.type || r.kind, r.number].filter(Boolean).join(" ") || m.site_tag,
      );
    }
  }
  return s
    .all(
      `SELECT a.entity,a.record_id,a.created_at,a.before_json,a.after_json,u.name FROM core_audit a LEFT JOIN iam_users u ON u.company_id=a.company_id AND u.id=a.created_by
 WHERE a.company_id=? AND a.entity IN ('plant_profiles','plant_documents','plant_machines','plant_records','plant_entries','plant_actions','plant_checks') AND a.record_id IN (${Array.from(linked, () => "?").join()}) ORDER BY a.created_at DESC`,
      s.c,
      ...linked.keys(),
    )
    .map((r) => {
      const before = JSON.parse(r.before_json),
        after = JSON.parse(r.after_json);
      const changed = before
        ? Object.keys(after || {})
            .filter(
              (k) =>
                !["version", "updated_by", "updated_at"].includes(k) &&
                before[k] !== after[k],
            )
            .map((k) => k.replaceAll("_", " "))
            .join(", ")
        : "";
      return {
        title: linked.get(r.record_id),
        state: before ? "Updated" : "Created",
        meta: [
          r.name,
          new Date(r.created_at).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
          }) + " IST",
          r.entity.slice(6),
          changed,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
}
export function equipmentData(deps, a, action, id, q) {
  if (action === "due") {
    const { s, projects } = plantScope(deps, a, q.projectId);
    const days = q.days ?? "30";
    check(
      typeof days === "string" && /^\d{1,3}$/.test(days) && +days <= 365,
      422,
      "Use 0 to 365 days",
    );
    const rows = projects.flatMap((p) => {
      const g = projectRegister(deps, s, p);
      return g.papers.filter((r) => r.due <= offset(g.day, +days));
    });
    return { rows, total: rows.length };
  }
  const { s, m, p } = machineScope(deps, a, id || q.equipmentId, q.projectId);
  const projectId = p.code,
    g = projectRegister(deps, s, p);
  const allowed = (page) =>
    partEnabled(deps, a, page) && can(a, page.permission, { projectId });
  const hasFiles =
    isEnabled(deps.db, "ff.core.files", deps.config.mode, s.c) &&
    can(a, "core.file.view", { projectId });
  const tabs = {
    deployment: operation("allocations"),
    logs: operation("logs"),
    diesel: operation("fuel-reports"),
    maintenance: fleetPage("pm-schedule"),
    cost: fleetPage("owning-cost"),
  };
  const tab = { issues: "diesel", consumption: "diesel" }[action] || action;
  if (tabs[tab]) check(allowed(tabs[tab]), 403, "Tab access denied");
  if (action === "tag") return { code: "plant_machine:" + m.id };
  if (action === "documents") return documents(deps, a, s, m, g.day);
  if (action === "history") return { rows: history(s, m, allowed) };
  const profile =
    s.one(
      "SELECT * FROM plant_profiles WHERE company_id=? AND machine_id=? AND deleted_at IS NULL",
      s.c,
      m.id,
    ) || {};
  profile.meter = s.find("plant_machine_units", m.id)?.meter;
  const records = g.observations.filter((r) => r.machineId === m.id);
  const list = entries(s, p.code).filter(
    (r) =>
      r.machine_id === m.id && (r.state !== "DRAFT" || r.created_by === s.me),
  );
  const active = list.filter((r) => r.state === "APPROVED");
  if (action === "details")
    return {
      id: m.id,
      projectId,
      title: m.name + " " + m.site_tag,
      code: m.code,
      machineType: g.lists.machinesOnSite.find((x) => x.id === m.id)
        ?.machineType,
      day: g.day,
      state: m.working ? "Working" : "Idle",
      alerts: g.lists.documentsDue.filter((r) => r.machineId === m.id),
      groups: details(m, profile, g, active, records),
      tabs: [
        "details",
        ...(hasFiles ? ["documents"] : []),
        ...Object.keys(tabs).filter((k) => allowed(tabs[k])),
        "history",
      ],
    };
  const rows = [];
  if (action === "deployment") {
    let previous;
    for (const r of active.filter((r) => r.kind === "allocations")) {
      rows.push({
        day: r.day,
        title: r.note,
        meta: [r.day + " – " + r.through_on, previous && "From " + previous]
          .filter(Boolean)
          .join(" · "),
        state:
          g.day < r.day ? "Planned" : g.day > r.through_on ? "Past" : "Current",
      });
      previous = r.note;
    }
  } else if (action === "logs") {
    for (const r of list.filter((r) => r.kind === "logs")) {
      const run = r.working_milli ?? r.closing_milli - r.opening_milli;
      rows.push({
        day: r.day,
        title: r.day + " · " + r.shift,
        state: r.state,
        meta:
          hours(run) +
          " running · " +
          hours(r.idle_milli ?? r.available_milli - run) +
          " idle · Meter " +
          (r.meter === "KM"
            ? qty(r.closing_milli) + " km"
            : hours(r.closing_milli)),
      });
    }
    for (const r of records.filter((r) => r.kind === "shift"))
      rows.push({
        day: r.due,
        title: r.due,
        state: r.approval || r.state,
        meta: r.reference,
      });
    return { rows: rows.sort(byDate).slice(0, 30) };
  } else if (action === "issues") {
    for (const r of active.filter((r) => r.kind === "fuel-issue"))
      rows.push({
        day: r.day,
        title: r.day + " · " + r.depot,
        state: r.state,
        meta: qty(r.litres_milli) + " L · " + r.note,
      });
  } else if (action === "consumption") {
    function reading(day, rate, limit, label) {
      rows.push({
        day,
        title: day + " · " + label,
        meta:
          qty(rate) + " L/h" + (limit ? " · Limit " + qty(limit) + " L/h" : ""),
        state: !limit
          ? "No limit"
          : rate > limit
            ? "Over limit"
            : "Within limit",
      });
    }
    for (const r of records.filter((r) => r.litresPerHourMilli != null))
      reading(r.due, r.litresPerHourMilli, r.limitMilli, r.kind);
    for (const [day, group] of Map.groupBy(active, (r) => r.day)) {
      const logged = group.reduce((sum, r) => sum + (r.diesel_milli || 0), 0),
        idle = group.reduce((sum, r) => sum + (r.idle_milli || 0), 0),
        idleFuel = group.reduce(
          (sum, r) => sum + (r.idle_diesel_milli || 0),
          0,
        );
      if (idle)
        reading(
          day,
          Math.round((idleFuel * 1000) / idle),
          s.find("plant_machine_units", m.id)?.idle_limit_milli ??
            profile.limit_milli,
          "Idle",
        );
      const fuel = logged
          ? logged - idleFuel
          : group.reduce((sum, r) => sum + (r.litres_milli || 0), 0),
        run = group.reduce(
          (sum, r) =>
            sum + (r.working_milli ?? (r.closing_milli - r.opening_milli || 0)),
          0,
        );
      if (fuel && run)
        reading(
          day,
          Math.round((fuel * 1000) / run),
          profile.limit_milli,
          "Issues / running hours",
        );
    }
  } else {
    const approved = actions(s, p.code).filter(
      (r) => r.machine_id === m.id && r.state === "APPROVED",
    );
    if (action === "cost")
      return {
        rows: approved
          .filter((r) => r.kind === "owning-cost")
          .map((r) => ({ ...actionRow(r, s), title: r.day.slice(0, 7) })),
      };
    const next = nextService(approved, m.id, g.day);
    for (const r of approved.filter((r) =>
      ["pm-schedule", "job-cards"].includes(r.kind),
    ))
      rows.push({
        day: r.day,
        title: r.day + " · " + r.note,
        meta: r.number,
        state: r === next ? "Next service" : fleetPage(r.kind).label,
      });
    for (const r of records.filter((r) => r.kind === "repair"))
      rows.push({
        day: r.due,
        title: r.reference,
        meta: r.due,
        state: r.approval || r.state,
      });
  }
  return { rows: rows.sort(byDate) };
}
