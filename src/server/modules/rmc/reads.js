import {
  costView,
  powerFlag,
  plants as energyPlants,
  costing,
  visibleCost,
} from "./energy.js";
import { reconcile, plantAssets } from "./reconcile.js";
import { tolerance, overLimit } from "./weights.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { materials } from "../../../shared/rmcPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today, instant } from "../updates/store.js";
import {
  access,
  documents,
  enabled,
  instance,
  needs,
  recipe,
  recordFor,
} from "./operations.js";
import { pourGate } from "../core/pourGate.js";
import { fleet } from "./plan.js";
import { lane, lanes, trips } from "./delivery.js";
const fmt = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const money = (n) => (n == null ? "Cost pending" : "₹" + fmt(n / 100));
const units = (n) => fmt(n / 1000);
const volume = (r) => r.grade + " · " + units(r.quantity_milli) + " m³";
const may = (g, key, p) => can(g.actor, key, { projectId: p });
const byPage = {
  control: "requisitions",
  production: "requisitions",
  receipt: "delivery-tickets",
  costing: "batches",
  consumption: "batches",
  "cost-report": "batches",
};
function rows(g, table) {
  return g.projects.flatMap((p) =>
    g.s.all(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id",
      g.s.c,
      p.code,
    ),
  );
}
function approvedRows(g, k) {
  const [table, type] = documents[k];
  return rows(g, table).filter(
    (r) => instance(g.s, r, type)?.status === "APPROVED",
  );
}
const option = (r, label) => ({ id: r.id, projectId: r.project_id, label });
const permission = (g, key) =>
  g.projects.filter((p) => may(g, key, p.code)).map((p) => p.code);
function choices(g, plants) {
  const { s, key } = g;
  const result = { plants: plants.map((r) => option(r, r.name)) };
  if (key === "batches")
    result.limits = Object.fromEntries(
      g.projects.map((p) => [p.code, tolerance(s, p.code)]),
    );
  if (key === "requisitions") {
    result.cards = permission(g, "rmc.requisition.create").flatMap((code) =>
      pourGate.cards(g, code).map((c) => ({ ...c, projectId: code })),
    );
    result.sites = rows(g, "proj_sites").map((r) => option(r, r.name));
    result.mixes = approvedRows(g, "mix-designs").map((r) => ({
      ...option(r, r.grade + " · " + r.number),
      grade: r.grade,
    }));
  }
  if (
    ["batches", "delivery-tickets"].includes(key) &&
    permission(g, "rmc.batch.create").length
  ) {
    result.pours = approvedRows(g, "requisitions")
      .filter((r) => ["SCHEDULED", "IN_PROGRESS"].includes(r.production_state))
      .map((r) => ({
        ...option(r, r.title + " · " + volume(r)),
        day: r.day,
        machines:
          key === "delivery-tickets"
            ? fleet(g, r).filter((m) => m.picked && m.type === "TMX")
            : [],
        batches:
          key === "delivery-tickets"
            ? s.all(
                "SELECT id,source_code AS label,quantity_milli FROM rmc_batches WHERE company_id=? AND project_id=? AND pour_id=? AND COALESCE(approval,'APPROVED')='APPROVED' AND deleted_at IS NULL ORDER BY source_code",
                s.c,
                r.project_id,
                r.id,
              )
            : [],
      }));
  }
  return result;
}
export function checkMix(body) {
  const mix = recipe(body);
  return {
    totalMilli: Object.values(mix).reduce((x, y) => x + y),
    materials: mix,
  };
}
function base(g, key, r) {
  const { s } = g,
    [, type, create] = documents[key],
    w = instance(s, r, type);
  const state =
    w?.status ??
    (key === "batches" ? r.approval : null) ??
    (["batches", "delivery-tickets"].includes(key) ? "Imported" : "DRAFT");
  const canRead =
    key !== "batches" ||
    (enabled(g.deps, s.c, "costing") && may(g, "rmc.cost.view", r.project_id));
  const editable =
    key === g.key &&
    key !== "delivery-tickets" &&
    r.created_by === s.me &&
    ["DRAFT", "RETURNED"].includes(state) &&
    may(g, create, r.project_id);
  return {
    id: r.id,
    version: r.version,
    number: r.number,
    code: r.source_code,
    projectId: r.project_id,
    plantId: r.plant_id,
    day: r.day,
    state,
    approval: w?.status,
    docType: canRead ? w?.doc_type : null,
    editable,
    grade: r.grade,
    quantity: r.quantity_milli / 1000 || undefined,
  };
}
const recipeFacts = (m) =>
  Object.fromEntries(
    Object.entries(materials)
      .filter(([k]) => m[k] != null)
      .map(([k, label]) => [label, units(m[k]) + " kg"]),
  );
function master(g, key, r) {
  const card = base(g, key, r);
  if (key === "plants")
    return {
      ...card,
      title: r.name,
      meta:
        units(r.output_milli) + " m³/h · " + units(r.mixer_milli) + " m³ mixer",
      fields: {
        name: r.name,
        output: String(r.output_milli / 1000),
        mixer: String(r.mixer_milli / 1000),
      },
    };
  if (key === "mix-designs")
    return {
      ...card,
      title: r.grade,
      meta:
        r.number +
        " · " +
        units(Object.keys(materials).reduce((n, k) => n + (r[k] ?? 0), 0)) +
        " kg/m³",
      facts: recipeFacts(r),
      fields: {
        grade: r.grade,
        ...Object.fromEntries(
          Object.keys(materials).map((k) => [
            k,
            r[k] == null ? "" : String(r[k] / 1000),
          ]),
        ),
      },
    };
  return {
    ...card,
    title: r.grade + " · " + money(r.rate_paise) + "/m³",
    meta: "Effective " + r.day,
    fields: { grade: r.grade, rate: String(r.rate_paise / 100), day: r.day },
  };
}
function pour(g, r) {
  const card = base(g, "requisitions", r),
    time = r.slot || r.pour_time;
  const state =
    card.approval === "APPROVED"
      ? {
          SCHEDULED: "Planned",
          IN_PROGRESS: "Pouring",
          FULFILLED: "Fulfilled",
          CLOSED: "Closed",
        }[r.production_state] || "Approved"
      : card.approval === "SUBMITTED"
        ? "Waiting for approval"
        : card.state;
  const steps =
    card.docType && g.key === "control"
      ? workflow(g.deps)
          .protocol(g.actor, { docType: card.docType, docId: r.id })
          .steps.filter((st) => st.state !== "SKIPPED")
      : [];
  const waits = ["PENDING", "SCHEDULED", "IN_PROGRESS"].includes(r.production_state),
    lock = waits
      ? pourGate.gate(g, r, { started: r.production_state !== "PENDING" })
      : { stop: null };
  return {
    ...card,
    lock,
    title: r.title,
    meta: [r.source_code, volume(r), r.placement, r.day, time]
      .filter(Boolean)
      .join(" · "),
    time,
    state,
    productionState: r.production_state,
    steps,
    facts: {
      Plant: g.s.find("rmc_plants", r.plant_id)?.name,
      Site: g.s.find("proj_sites", r.site_id)?.name,
      Slump: units(r.slump_milli) + " mm",
      Placement: r.placement,
      Slot: time,
    },
    fields: {
      location: r.title,
      siteId: r.site_id,
      plantId: r.plant_id,
      mixId: r.mix_id,
      placement: r.placement,
      day: r.day,
      time: r.pour_time,
      slump: String(r.slump_milli / 1000),
      quantity: String(card.quantity),
    },
    schedule: may(g, "rmc.requisition.schedule", r.project_id),
    make: may(g, "rmc.batch.create", r.project_id),
  };
}
function batch(g, r) {
  const card = base(g, "batches", r),
    cost =
      may(g, "rmc.cost.view", r.project_id) &&
      enabled(g.deps, g.s.c, "costing");
  const actual = JSON.parse(r.actual_json || "{}"),
    mix = g.s.find("rmc_mix_designs", r.mix_id);
  const limit =
    g.key === "consumption"
      ? tolerance(g.s, r.project_id)
      : r.limit_milli / 1000;
  const variance = units(r.cement_variance_milli) + "%";
  const facts = {
    "Cement variance": variance,
    Limit: fmt(limit) + "%",
  };
  if (mix && r.actual_json) {
    const target = needs(mix, r.quantity_milli);
    for (const [k, label] of Object.entries(materials))
      facts[label] =
        [
          target[k],
          actual[k],
          actual[k] != null && target[k] != null ? actual[k] - target[k] : null,
        ]
          .map((n) => (n == null ? "—" : units(n)))
          .join(" / ") + " kg";
  }
  if (cost && g.key !== "consumption")
    Object.assign(facts, {
      Cost: money(r.cost_paise),
      "Cost per m³":
        r.cost_paise == null
          ? "Pending"
          : money(Math.round(r.cost_paise / card.quantity)),
    });
  if (cost && g.key === "costing") {
    const rate = g.s.one(
      "SELECT a.rate_paise,a.day FROM rmc_rates a JOIN wf_instances w ON w.company_id=a.company_id AND w.project_id=a.project_id AND w.doc_type='RMC_RATE' AND w.doc_id=a.id AND w.deleted_at IS NULL AND w.status='APPROVED' WHERE a.company_id=? AND a.project_id=? AND a.grade=? AND a.day<=? AND a.deleted_at IS NULL ORDER BY a.day DESC LIMIT 1",
      g.s.c,
      r.project_id,
      r.grade,
      r.day,
    );
    if (rate) {
      const value = Math.round((rate.rate_paise * r.quantity_milli) / 1000);
      facts["Transfer rate"] = money(rate.rate_paise) + "/m³ · " + rate.day;
      facts["Transfer value"] = money(value);
      if (r.cost_paise != null)
        facts["Transfer less cost"] = money(value - r.cost_paise);
    }
  }
  return {
    ...card,
    title: r.source_code + " · " + volume(r),
    meta:
      r.day + " · " + (g.key === "costing" ? facts.Cost : "Cement " + variance),
    state:
      g.key === "consumption"
        ? overLimit(r, mix, limit)
          ? "Over limit"
          : "In limit"
        : g.key === "costing"
          ? r.cost_paise == null
            ? "Incomplete"
            : "Costed"
          : card.state,
    facts,
    fields:
      card.editable && cost
        ? {
            day: r.day,
            pourId: r.pour_id,
            quantity: String(card.quantity),
            limit: String(r.limit_milli / 1000),
            cost: String(r.cost_paise / 100),
            ...Object.fromEntries(
              Object.entries(actual).map(([k, v]) => [k, String(v / 1000)]),
            ),
          }
        : undefined,
  };
}
function costs(g, list) {
  // Keep the old list contract while sharing the calculation with the period view.
  if (powerFlag(g.deps, g.s.c)) {
    return energyPlants(g).flatMap((plant) => {
      const months = new Set(
        list
          .filter((r) => r.plant_id === plant.id)
          .map((r) => r.day.slice(0, 7)),
      );
      for (const row of g.s.all(
        "SELECT month FROM rmc_cost_periods WHERE company_id=? AND plant_id=? AND project_id=? AND deleted_at IS NULL",
        g.s.c,
        plant.id,
        plant.projectId,
      ))
        months.add(row.month);
      return [...months]
        .sort()
        .reverse()
        .flatMap((month) => {
          const data = visibleCost(g, costing(g, plant, month));
          return data.rows.map((r) => ({
            id: [plant.id, r.grade, month].join("-"),
            projectId: plant.projectId,
            title: [r.grade, plant.code, month].join(" · "),
            day: month + "-01",
            volume: r.volumeMilli,
            total: r.amountPaise,
            missing: r.missing,
            meta: money(r.ratePaise) + "/m³ · " + units(r.volumeMilli) + " m³",
            state: r.provisional
              ? "Provisional"
              : data.state === "CLOSED"
                ? "Closed"
                : "Complete",
            facts: {
              "Total cost": money(r.amountPaise),
              "Uncosted batches": fmt(r.missing),
              ...Object.fromEntries(
                Object.entries(r.perM3).map(([key, v]) => [
                  key[0].toUpperCase() + key.slice(1),
                  money(v) + "/m³",
                ]),
              ),
            },
          }));
        });
    });
  }
  const groups = new Map();
  for (const r of list) {
    const id = [r.project_id, r.grade, r.day.slice(0, 7)].join("-");
    const c = groups.get(id) || {
      id,
      projectId: r.project_id,
      title: r.grade + " · " + r.day.slice(0, 7),
      volume: 0,
      total: 0,
      missing: 0,
    };
    if (r.cost_paise == null) c.missing++;
    else {
      c.total += r.cost_paise;
      c.volume += r.quantity_milli;
    }
    groups.set(id, c);
  }
  return [...groups.values()].map((c) => ({
    ...c,
    meta:
      (c.volume
        ? money(Math.round((c.total * 1000) / c.volume)) + "/m³"
        : "Pending") +
      " · " +
      units(c.volume) +
      " m³ costed",
    state: c.missing ? "Provisional" : "Complete",
    facts: { "Total cost": money(c.total), "Uncosted batches": fmt(c.missing) },
  }));
}
function ticket(g, r, day) {
  const card = base(g, "delivery-tickets", r),
    { s } = g;
  const events = s.all(
    "SELECT e.kind,e.event_at AS at,u.name FROM rmc_ticket_events e JOIN iam_users u ON u.id=e.created_by AND u.company_id=e.company_id WHERE e.company_id=? AND e.ticket_id=? AND e.deleted_at IS NULL ORDER BY e.event_at,e.created_at",
    s.c,
    r.id,
  );
  const location = s.find("rmc_pours", r.pour_id)?.title;
  const last =
    r.returned_at ||
    r.received_at ||
    r.rejected_at ||
    r.unload_end ||
    r.unload_start ||
    r.arrived_at ||
    r.departed_at ||
    events[0]?.at ||
    r.created_at;
  const now =
    g.deps.config.demo &&
    r.day === day &&
    r.source_code !== r.number &&
    last.startsWith(day)
      ? day + "T06:30:00Z"
      : instant(g.deps);
  const age = (at) =>
    Math.max(0, Math.floor((Date.parse(now) - Date.parse(at)) / 60000));
  const noPhoto =
    r.state === "ARRIVED" && !r.site_file_id && age(r.arrived_at) > 45;
  const state = r.state === "CANCELLED" ? "Cancelled" : lane(r);
  const facts = {
    Driver: r.driver || "Unassigned",
    Batch: s.find("rmc_batches", r.batch_id)?.source_code,
    Location: location,
    Date: r.day,
  };
  if (r.cubes != null)
    Object.assign(facts, {
      Slump: units(r.slump_milli) + " mm",
      Cubes: fmt(r.cubes),
      Accepted: units(r.accepted_milli) + " m³",
      Rejected: units(r.rejected_milli) + " m³",
      Returned: units(r.returned_milli) + " m³",
      Wasted: units(r.wasted_milli) + " m³",
      Reason: r.reason,
      Temperature:
        r.temperature_milli == null ? null : units(r.temperature_milli) + " °C",
    });
  return {
    ...card,
    title: r.truck_no + " · " + r.source_code,
    meta: [location, volume(r), fmt(age(last)) + " min", noPhoto && "no photo"]
      .filter(Boolean)
      .join(" · "),
    state,
    events,
    facts,
    truckNo: r.truck_no,
    equipmentId: r.equipment_id,
    noPhoto,
    minutes: age(last),
    lane: lanes.indexOf(state),
    photos: !!r.site_file_id,
    back: !!r.returned_at,
    unloaded: !!r.unload_end,
    receive: may(g, "rmc.ticket.receive", r.project_id),
    dispatch: may(g, "rmc.batch.create", r.project_id),
  };
}
export function readPage(g, q = {}, id, action = "page") {
  const { s, key, deps } = g;
  const type = byPage[key] || key,
    table = documents[type][0];
  if (
    key === "cost-report" &&
    (q.month !== undefined || q.plantId !== undefined)
  ) {
    check(powerFlag(g.deps, g.s.c), 404, "Power and staff unavailable");
    return costView(g, q);
  }
  if (action === "silos" || action === "scales")
    return plantAssets(g, id, action);
  const plants = approvedRows(g, "plants");
  if (key === "consumption" && !id && (!q.id || q.by))
    return { ...reconcile(g, plants, q), choices: choices(g, plants) };
  if (q.plantId)
    check(
      plants.some((r) => r.id === q.plantId),
      422,
      "Choose a plant in this project",
    );
  const snapshot =
    deps.config.demo &&
    rows(g, "rmc_tickets")
      .map((r) => r.day)
      .sort()
      .at(-1);
  const day = snapshot || today(deps);
  check(!q.date || date(q.date), 422, "Choose a valid day");
  const selected = q.date || day;
  let records = id ? [recordFor(g, table, id)] : rows(g, table);
  if (q.plantId) records = records.filter((r) => r.plant_id === q.plantId);
  if (action === "trips") {
    check(enabled(deps, s.c, "receipt"), 404, "Trips disabled");
    return { rows: trips(records, q.from, q.to) };
  }
  if (action === "code") {
    check(valid(q.code), 422, "Scan or enter a ticket number");
    records = records.filter((r) =>
      [r.id, r.number, r.source_code, "rmc_ticket:" + r.id].includes(q.code),
    );
    check(records.length === 1, 404, "Ticket not found");
  }
  if (action === "board")
    records = records.filter(
      (r) => r.day === selected && r.state !== "CANCELLED",
    );
  if (type === "batches" && key !== "batches")
    records = records.filter((r) => !r.approval || r.approval === "APPROVED");
  if (type === "batches")
    records = records.filter(
      (r) =>
        !r.approval ||
        r.approval === "APPROVED" ||
        r.created_by === s.me ||
        may(g, "rmc.cost.view", r.project_id),
    );
  let data =
    key === "cost-report"
      ? costs(g, records)
      : records.map((r) =>
          type === "requisitions"
            ? pour(g, r)
            : type === "batches"
              ? batch(g, r)
              : type === "delivery-tickets"
                ? ticket(g, r, day)
                : master(g, key, r),
        );
  if (key === "control")
    data = data.filter(
      (r) =>
        r.approval &&
        !["Closed", "Fulfilled", "WITHDRAWN", "REJECTED"].includes(r.state),
    );
  if (key === "production")
    data = data.filter((r) => r.approval === "APPROVED");
  if (key === "control" || key === "production")
    data.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
  if (type === "delivery-tickets")
    data.sort(
      (a, b) =>
        Number(b.noPhoto) - Number(a.noPhoto) ||
        b.day.localeCompare(a.day) ||
        a.title.localeCompare(b.title),
    );
  if (id || action === "code") {
    check(data.length, 404, "Record unavailable");
    return data[0];
  }
  if (action === "board")
    return {
      date: selected,
      lanes: lanes
        .slice(0, data.some((r) => r.lane === 5) ? 6 : 5)
        .map((label, i) => ({ label, rows: data.filter((r) => r.lane === i) })),
    };
  const states = [...new Set(data.map((r) => r.state))];
  if (q.sort) {
    const field = { title: "title", project: "projectId", latest: "day" };
    check(Object.hasOwn(field, q.sort), 422, "Unknown order");
    const k = field[q.sort];
    data.sort(
      (a, b) =>
        (q.sort === "latest" ? -1 : 1) *
        String(a[k] || "").localeCompare(String(b[k] || ""), "en-IN", {
          numeric: true,
        }),
    );
  }
  if (q.status) data = data.filter((r) => r.state === q.status);
  if (q.search) {
    check(valid(q.search), 422, "Check search");
    data = data.filter((r) =>
      [r.title, r.meta, r.projectId, r.state]
        .join(" ")
        .toLowerCase()
        .includes(q.search.toLowerCase()),
    );
  }
  if (q.id) data = data.filter((r) => r.id === q.id);
  const create =
    key === "batches" && !enabled(deps, s.c, "costing")
      ? null
      : documents[key]?.[2];
  return {
    rows: data,
    states,
    total: data.length,
    projects: g.projects,
    day,
    choices: choices(g, plants),
    create: create ? permission(g, create) : [],
    delivery: enabled(deps, s.c, "receipt"),
  };
}

// Site-only roles see the same open deliveries on the launchpad as on Plant home.
export function siteSummary(deps, actor, projectId = "all") {
  const g = access(deps, actor, "requisitions", projectId);
  const tickets = enabled(deps, actor.companyId, "receipt")
    ? readPage({ ...g, key: "receipt" }).rows
    : [];
  const byProject = {};
  for (const p of g.projects) {
    const active = tickets.filter(
      (r) => r.projectId === p.code && r.lane >= 0 && r.lane < 4,
    );
    byProject[p.code] = {
      open: active.length,
      late: active.filter((r) => r.noPhoto).length,
    };
  }
  return { byProject };
}
