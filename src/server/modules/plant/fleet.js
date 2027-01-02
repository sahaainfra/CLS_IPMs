import { needsWork, worksOf } from "./works.js";
import { datedRates } from "./rent.js";
import { fleetPage } from "../../../shared/fleet.js";
import { can } from "../../platform/authz/index.js";
import { offset } from "../updates/store.js";
import { actions, money, countDays, hourly } from "./actions.js";
import { entries, partEnabled } from "./entries.js";
import { projectRegister } from "./service.js";
import { warning } from "./documents.js";

export function actionRow(r, s) {
  const editable =
    r.created_by === s.me && ["DRAFT", "RETURNED"].includes(r.state);
  const split = r.kind === "owning-cost" && s.find("plant_cost_splits", r.id);
  const terms =
    r.kind === "hire-agreements" && s.find("plant_hire_terms", r.id);
  const mapping = split || terms;
  const item =
    mapping?.class_item_id && s.find("mdm_items", mapping.class_item_id);
  const facts = {};
  const rules =
    r.kind === "hire-agreements" && s.find("plant_rent_rules", r.id);
  const history = r.kind === "hire-agreements" ? datedRates(s, r) : [];
  const rent =
    r.kind === "hire-bill"
      ? JSON.parse(s.find("plant_rent_drafts", r.id)?.calculation ?? "null")
      : null;
  if (history.length) {
    facts["Hire basis"] = terms?.basis ?? "DAY";
    facts["Rate history"] = history
      .map((h) => h.effective_from + " · " + money(h.rate_paise))
      .join(" / ");
    if (rules) {
      facts["Minimum guarantee"] = rules.minimum_milli / 1000;
      facts.Mobilisation = money(rules.mobilisation_paise);
      facts.Deductions = money(rules.deductions_paise);
      facts["Idle paid"] = rules.paid_idle ? "Yes" : "No";
      facts["Breakdown paid"] = rules.paid_breakdown ? "Yes" : "No";
    }
  }
  if (item) facts["Machine class item"] = item.code;
  if (terms) {
    facts["Fuel included"] = terms.fuel_included ? "Yes" : "No";
    facts["Operator included"] = terms.operator_included ? "Yes" : "No";
    if (terms.gst_code) facts["GST code"] = terms.gst_code;
  }
  if (r.rate_paise)
    facts[
      (rent?.basis || terms?.basis || "DAY") === "DAY"
        ? "Daily rate"
        : rent?.basis || terms.basis
    ] = money(r.rate_paise);
  if (r.kind === "hire-bill") {
    facts["Hire days"] = rent?.days ?? countDays(r.day, r.through_on);
    const works = new Set([...(rent?.certified ?? []).map((c) => c.wbs), r.wbs_code]);
    facts["Work (WBS)"] = [...works].filter(Boolean).join(", ") || "—";
  }
  if (r.kind === "owning-cost") {
    facts.Owning = money(r.owning_paise);
    facts.Operating = money(r.operating_paise);
    if (split) {
      facts["Operator cost"] = money(split.operator_paise);
      facts.Repairs = money(split.repairs_paise);
      facts["Diesel cost"] = money(split.diesel_paise);
    }
    facts[split?.meter === "KM" ? "Distance" : "Hours"] = (
      r.hours_milli / 1000
    ).toLocaleString("en-IN");
    facts[split?.meter === "KM" ? "Per km" : "Cost per hour"] = money(
      hourly(r),
    );
  }
  if (r.required_units)
    facts.Required = r.required_units.toLocaleString("en-IN");
  if (r.amount_paise != null) facts.Total = money(r.amount_paise);
  const period = r.day + (r.through_on ? " – " + r.through_on : "");
  return {
    id: r.id,
    projectId: r.project_id,
    kind: r.kind,
    day: r.day,
    title: r.machine + " " + r.tag,
    machineId: r.machine_id,
    state: r.state,
    owner: r.maker,
    number: r.number,
    note: r.note,
    facts,
    rent,
    // Approved without its work: the maker of hire bills names it once.
    needsWork: r.kind === "hire-bill" && r.state === "APPROVED" && needsWork(s, r),
    meta: [
      facts["Hire basis"],
      facts["Rate history"],
      period,
      r.note,
      facts.Total || facts["Daily rate"],
      facts.Required && facts.Required + " units",
    ]
      .filter(Boolean)
      .join(" · "),
    docType: r.instance ? "PLANT_ACTION" : undefined,
    editable,
    version: r.version,
    fields: editable
      ? {
          machineId: r.machine_id,
          day: r.day,
          through: r.through_on,
          note: r.note,
          agreementId: r.agreement_id,
          wbsCode: r.wbs_code,
          machineClass: item?.code,
          meter: mapping?.meter,
          rate: r.rate_paise / 100,
          ...(terms
            ? {
                basis: terms.basis,
                changes: history
                  .slice(1)
                  .map((h) => h.effective_from + " " + h.rate_paise / 100)
                  .join(", "),
                minimum: rules ? rules.minimum_milli / 1000 : 0,
                mobilisation: rules ? rules.mobilisation_paise / 100 : 0,
                deductions: rules ? rules.deductions_paise / 100 : 0,
                paidIdle: rules?.paid_idle ? "Yes" : "No",
                paidBreakdown: rules?.paid_breakdown ? "Yes" : "No",
                fuelIncluded: terms.fuel_included ? "Yes" : "No",
                operatorIncluded: terms.operator_included ? "Yes" : "No",
                gstCode: terms.gst_code,
              }
            : {}),
          ...(split
            ? {
                operator: split.operator_paise / 100,
                repairs: split.repairs_paise / 100,
                dieselCost: split.diesel_paise / 100,
                idleHours: split.idle_milli / 1000,
              }
            : {}),
          owning: r.owning_paise / 100,
          operating: r.operating_paise / 100,
          hours: r.hours_milli / 1000,
          units: r.required_units,
        }
      : undefined,
  };
}
export function nextService(all, id, day) {
  return all
    .filter(
      (r) => r.kind === "pm-schedule" && r.machine_id === id && r.day >= day,
    )
    .at(-1);
}
export const deployed = (rows, id, day) =>
  rows.find(
    (r) =>
      r.kind === "allocations" &&
      r.machine_id === id &&
      r.day <= day &&
      r.through_on >= day,
  );
function capacity(plans, g, allocations, start, key) {
  const rows = [],
    p = g.projectId;
  const machines = g.lists.machinesOnSite;
  const scenarios = Map.groupBy(plans, (r) =>
    JSON.stringify([r.note, r.machine]),
  );
  for (const group of scenarios.values()) {
    const r = group[0],
      title = r.note + " · " + r.machine;
    const pool = machines.filter(
      (m) =>
        m.name === r.machine &&
        !g.lists.repairs.some(
          (x) => x.machineId === m.id && x.approval !== "APPROVED",
        ),
    );
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const day = offset(start, i);
      const required = group.reduce(
        (sum, x) =>
          sum + (day >= x.day && day <= x.through_on ? x.required_units : 0),
        0,
      );
      const available = pool.filter(
        (m) => !deployed(allocations, m.id, day),
      ).length;
      const gap = available - required;
      const state = gap < 0 ? "Shortage" : gap > 0 ? "Surplus" : "Balanced";
      cells.push({ day, state, required, available, gap });
      if (key === "shortage-surplus" && gap)
        rows.push({
          id: r.id + "-" + day,
          projectId: p,
          day,
          title,
          state,
          meta:
            day +
            " · " +
            available +
            " available / " +
            required.toLocaleString("en-IN") +
            " required",
          facts: {
            Available: available,
            Required: required.toLocaleString("en-IN"),
            Balance: gap.toLocaleString("en-IN"),
          },
        });
    }
    if (key === "capacity")
      rows.push({
        id: r.id,
        projectId: p,
        day: start,
        title,
        cells,
        state: cells.some((c) => c.gap < 0) ? "Shortage" : "Covered",
        meta: cells
          .map(
            (c) =>
              c.day +
              " " +
              c.available +
              "/" +
              c.required.toLocaleString("en-IN"),
          )
          .join(" · "),
      });
  }
  return { rows };
}
export function fleetData(deps, a, s, p, key, q) {
  const g = projectRegister(deps, s, p),
    projectId = p.code,
    day = g.day;
  const all = actions(s, projectId),
    approved = all.filter((r) => r.state === "APPROVED");
  const fleet = g.lists.machinesOnSite,
    rows = [];
  if (fleetPage(key).series) {
    const canCreate =
      (key !== "hire-bill" ||
        can(a, "plant.hire_bill.create", { projectId })) &&
      can(a, "plant.machine.create", { projectId });
    const choices = canCreate
      ? {
          projectId,
          day,
          machines: fleet
            .filter((m) =>
              key.startsWith("hire-")
                ? m.hired
                : key === "owning-cost"
                  ? !m.hired
                  : true,
            )
            .map((m) => ({
              id: m.id,
              name: m.title,
              code: m.code,
              machineType: m.machineType,
            })),
          works: key === "hire-bill" ? worksOf(s, projectId) : [],
          agreements:
            key === "hire-bill"
              ? approved
                  .filter((r) => r.kind === "hire-agreements")
                  .map((r) => ({
                    machineId: r.machine_id,
                    from: r.day,
                    to: r.through_on,
                    tag: r.tag,
                    id: r.id,
                    name: [r.number, r.note, r.day, r.through_on, r.tag].join(
                      " · ",
                    ),
                  }))
              : [],
        }
      : null;
    for (const r of all)
      if (
        r.kind === key &&
        (r.state !== "DRAFT" ||
          r.created_by === s.me ||
          (key === "hire-bill" && canCreate))
      )
        rows.push(actionRow(r, s));
    if (key === "job-cards")
      for (const r of g.lists.repairs)
        rows.push({
          ...r,
          day: r.due,
          meta: r.reference,
          docType: r.instanceId ? "PLANT_RECORD" : undefined,
        });
    return { rows, choices };
  }
  const costs = approved.filter((r) => r.kind === "owning-cost");
  if (key === "replacement") {
    for (const r of costs)
      if (r.operating_paise > r.owning_paise)
        rows.push({
          ...actionRow(r, s),
          state: "Review",
          meta:
            r.day.slice(0, 7) +
            " · Operating above owning by " +
            money(r.operating_paise - r.owning_paise),
        });
  } else if (key === "hire-comparison") {
    const bills = approved.filter((r) => r.kind === "hire-bill");
    for (const month of new Set(
      [...costs, ...bills].map((r) => r.day.slice(0, 7)),
    )) {
      const total = (list) =>
        list.reduce(
          (n, r) => n + (r.day.startsWith(month) ? r.amount_paise : 0),
          0,
        );
      const owned = total(costs),
        hire = total(bills);
      rows.push({
        id: projectId + "-" + month,
        projectId,
        day: month,
        title: month + " · " + p.name,
        state:
          hire > owned
            ? "Hire higher"
            : hire < owned
              ? "Owned higher"
              : "Equal",
        meta: "Hire " + money(hire) + " · Owned " + money(owned),
        facts: {
          Hire: money(hire),
          Owned: money(owned),
          Difference: money(Math.abs(owned - hire)),
        },
      });
    }
  } else {
    const allocations = entries(s, projectId).filter(
      (r) => r.state === "APPROVED",
    );
    if (key !== "fleet-tower")
      return capacity(
        approved.filter((r) => r.kind === "resource-plans"),
        g,
        allocations,
        q.from || day,
        key,
      );
    for (const m of fleet) {
      const location = deployed(allocations, m.id, day)?.note || p.name;
      const service =
        partEnabled(deps, a, fleetPage("pm-schedule")) &&
        nextService(approved, m.id, day)?.day;
      const count = g.lists.documentsDue.filter(
        (d) => d.machineId === m.id,
      ).length;
      rows.push({
        ...m,
        day,
        meta: [
          location,
          count + " papers due",
          warning(g, m.id),
          service && "Service " + service,
        ]
          .filter(Boolean)
          .join(" · "),
        facts: {
          Deployment: location,
          "Documents due": count,
          "Next service": service || "Unscheduled",
        },
      });
    }
  }
  return { rows };
}
