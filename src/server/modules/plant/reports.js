import { checklist, rulesFor } from "./master.js";
import { plansFor } from "./maintenance.js";
import { catalog } from "./reportCatalog.js";
import { machineRate } from "../../../shared/machineRate.js";
import { datedRates } from "./rent.js";
import { offset } from "../updates/store.js";
import { plantScope, projectRegister } from "./service.js";
import { entries, partEnabled } from "./entries.js";
import { actions } from "./actions.js";
import { fuelRead } from "./diesel.js";
import { projectRates, rateSettings } from "./rates.js";
import { billReportRows } from "./serviceBills.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { createHash } from "node:crypto";

const labels = {
  effective: "From",
  through: "To",
  tag: "Machine",
  machine: "Type",
  hours: "Running h",
  available: "Available h",
  idle: "Idle h",
  breakdown: "Breakdown h",
  use: "Use %",
  opening: "Opening L",
  received: "Received L",
  issued: "Issued L",
  book: "Book L",
  dip: "Dip L",
  litres: "Litres",
  variance: "Gap %",
  running: "Run L/h",
  limit: "Limit",
  idleRate: "Idle L/h",
  idleLimit: "Idle limit",
  store: "Store L",
  pmv: "PMV L",
  storeSign: "Stores check",
  pmvSign: "PMV check",
  rate: "Rate ₹",
  daily: "Day ₹",
  storeId: "Store",
  expiry: "Valid to",
  missing: "Waiting for",
  person: "With",
};
const ownerOf = (m) => (m.hired ? "Hired" : "Own");
const add = (list, k) => list.reduce((n, r) => n + (r[k] ?? 0), 0);
const decimal = (n) => (n == null ? null : n / 1000);
const value = (n, t) =>
  n == null
    ? null
    : t === "h"
      ? decimal(n)
      : ["p", "m"].includes(t)
        ? n / 100
        : n;
const work = (r) => r.working_milli ?? r.closing_milli - r.opening_milli;
const hours = (rows) => rows.reduce((n, r) => n + work(r), 0);
function columns(report) {
  return ("project " + report.fields).split(" ").map((field) => {
    const [key, scale] = field.split(":");
    return {
      key,
      label: labels[key] ?? key[0].toUpperCase() + key.slice(1),
      width: [
        "details",
        "machine",
        "operator",
        "storeSign",
        "pmvSign",
        "supplier",
      ].includes(key)
        ? 24
        : 15,
      type: ["p", "m"].includes(scale) ? "money" : scale ? "number" : "text",
      scale,
    };
  });
}
function scopeFor(deps, a, q) {
  const { s, projects, available } = plantScope(deps, a, q.projectId);
  const owner = String(q.owner ?? "all").toLowerCase();
  check(["all", "own", "hired"].includes(owner), 422, "Check ownership");
  const data = projects.map((p) => projectRegister(deps, s, p));
  const day = data[0].day;
  const from = q.from ?? day.slice(0, 7) + "-01",
    to = q.to ?? day;
  check(
    date(from) &&
      date(to) &&
      from <= to &&
      from >= "1900-01-01" &&
      to < "9999-12-01",
    422,
    "Choose a valid period",
  );
  const enabled = (part) =>
    partEnabled(deps, a, { flag: "ff.plant.p170" + part });
  const allowed = catalog.filter(
    (r) =>
      partEnabled(deps, a, r) &&
      projects.every((p) => can(a, r.permission, { projectId: p.code })) &&
      (r.key !== "hire-vs-own" || enabled(7)),
  );
  return { s, day, from, to, owner, available, data, enabled, allowed };
}
function context(s, g, from, to, owner) {
  const p = g.projectId,
    period = (r) => r.day >= from && r.day <= to;
  const machines = g.lists.machinesOnSite.filter(
    (m) => owner === "all" || ownerOf(m).toLowerCase() === owner,
  );
  const ids = new Set(machines.map((m) => m.id));
  const rows = entries(s, p).filter(
    (r) => ids.has(r.machine_id) && r.state === "APPROVED" && period(r),
  );
  const logs = rows.filter((r) => r.kind === "logs"),
    issues = rows.filter((r) => r.kind === "fuel-issue");
  return { s, g, p, from, to, owner, ids, machines, period, logs, issues };
}
export function reportMenu(deps, a, q) {
  const { s, day, from, to, owner, available, data, enabled, allowed } =
    scopeFor(deps, a, q);
  const list = data.map((g) => context(s, g, from, to, owner));
  const chart = new Map();
  if (enabled(3))
    for (const { logs } of list)
      for (const r of logs)
        chart.set(r.machine, (chart.get(r.machine) ?? 0) + work(r));
  const sum = (fn) => list.reduce((n, c) => n + fn(c), 0);
  return {
    day,
    from,
    to,
    projects: available,
    reports: allowed.map(({ key, title, group }) => ({ key, title, group })),
    tiles: {
      machines: sum((c) => c.machines.length),
      hours: enabled(3) ? decimal(sum((c) => hours(c.logs))) : null,
      diesel: allowed.some((r) => r.key === "diesel-issues")
        ? decimal(sum((c) => add(c.issues, "litres_milli")))
        : null,
      due: enabled(2)
        ? sum(
            (c) =>
              c.g.lists.documentsDue.filter((d) => c.ids.has(d.machineId))
                .length,
          )
        : null,
    },
    chart: [...chart]
      .map(([label, n]) => ({ label, hours: decimal(n) }))
      .sort((a, b) => b.hours - a.hours),
  };
}
const group = (list, fn) => [...Map.groupBy(list, fn).values()];
const source = (r) =>
  r.state === "APPROVED"
    ? { docId: r.id, docType: r.doc_type || "PLANT_ACTION" }
    : {};
function build(deps, a, key, c) {
  const { s, g, p, from, to, owner, ids, machines, period, logs, issues } = c;
  const approved = () =>
    actions(s, p).filter(
      (r) => ids.has(r.machine_id) && r.state === "APPROVED" && period(r),
    );
  const read = (kind) =>
    fuelRead(deps, a, kind, { projectId: p, from, to }).rows;
  switch (key) {
    case "equipment-register":
      return machines.map((m) => ({
        tag: m.tag,
        code: m.code,
        machine: m.name,
        owner: ownerOf(m),
        status: m.state,
      }));
    case "by-project-status":
      return group(machines, (m) => ownerOf(m) + m.state).map((list) => ({
        owner: ownerOf(list[0]),
        status: list[0].state,
        machines: list.length,
      }));
    case "machine-papers": {
      const rules = rulesFor(s);
      return machines.flatMap((m) =>
        checklist(s, g, m, rules).map((r) => ({
          tag: m.tag,
          code: m.code,
          paper: r.label,
          number: r.number,
          expiry: r.expiry,
          fileName: r.fileName,
          status: r.status,
          action: r.action,
          hired: m.hired,
          machineType: m.machineType,
        })),
      );
    }
    case "daily-shift-log":
      return logs.map((r) => ({
        ...source(r),
        day: r.day,
        tag: r.tag,
        shift: r.shift,
        operator: s.find("plant_shift_details", r.id)?.operator ?? r.maker,
        hours: work(r),
        idle: r.idle_milli,
        breakdown: s.find("plant_shift_details", r.id)?.breakdown_milli,
      }));
    case "monthly-hours":
    case "use-idle":
    case "operator-attendance": {
      const byDay = key === "monthly-hours",
        byPerson = key === "operator-attendance";
      const details = logs.map((r) => ({
        ...r,
        ...s.find("plant_shift_details", r.id),
        month: r.day.slice(0, 7),
      }));
      return group(details, (r) =>
        JSON.stringify([
          r.machine_id,
          byDay && r.month,
          byPerson && (r.operator ?? r.maker),
        ]),
      ).map((list) => {
        const r = list[0],
          available = add(list, "available_milli"),
          running = hours(list);
        return {
          month: r.month,
          tag: r.tag,
          machine: r.machine,
          operator: r.operator ?? r.maker,
          days: new Set(list.map((x) => x.day)).size,
          shifts: list.length,
          hours: running,
          idle: add(list, "idle_milli"),
          breakdown: add(list, "breakdown_milli"),
          available,
          use: available ? Math.round((running * 1000) / available) / 10 : null,
        };
      });
    }
    case "diesel-issues":
      return issues.map((r) => {
        const f = s.find("plant_fuel_receipts", r.id);
        return {
          ...source(r),
          day: r.day,
          tag: r.tag,
          tank: r.depot,
          slip: f ? f.slip + "/" + f.line : r.number,
          litres: r.litres_milli,
        };
      });
    case "tank-book":
      return read("reconciliation")
        .filter(
          (r) => owner === "all" || issues.some((i) => i.store_id === r.tankId),
        )
        .map((r) => ({
          tank: r.name,
          opening: r.openingMilli,
          received: r.receivedMilli,
          issued: r.issuedMilli,
          book: r.bookMilli,
          dip: r.dipMilli,
          difference: r.differenceMilli,
          variance: r.differencePercent,
        }));
    case "running-idle-limit":
      return read("consumption")
        .filter(
          (r) =>
            ids.has(r.machineId) &&
            (r.runningRate != null || r.idleRate != null || r.issuedMilli),
        )
        .map((r) => ({
          tag: r.tag,
          hours: r.runningMilli,
          idle: r.idleMilli,
          litres: r.litresMilli,
          running: decimal(r.runningRate),
          limit: decimal(r.limit),
          idleRate: decimal(r.idleRate),
          idleLimit: decimal(r.idleLimit),
          status: r.overLimit
            ? "Over limit"
            : r.runningRate == null && r.idleRate == null
              ? "Unmeasured"
              : "Within limit",
        }));
    case "store-vs-pmv":
      return read("matching")
        .filter((r) => machines.some((m) => m.tag === r.tag))
        .map((r) => ({
          day: r.day,
          tag: r.tag,
          slip: r.slip + "/" + r.line,
          store: r.storeMilli,
          pmv: r.machineMilli,
          difference: r.differenceMilli,
          storeSign: r.storeCertifiedBy ?? r.reason,
          pmvSign: r.machineCertifiedBy ?? "Pending",
        }));
    case "owning-operating-cost":
      return approved()
        .filter((r) => r.kind === "owning-cost")
        .map((r) => ({
          ...source(r),
          month: r.day.slice(0, 7),
          tag: r.tag,
          owning: r.owning_paise,
          operating: r.operating_paise,
          total: r.amount_paise,
        }));
    case "machine-rates": {
      const rows = [];
      const terms = rateSettings(s);
      const dates = new Set(
        approved()
          .filter(
            (r) =>
              r.kind === "owning-cost" && r.day.slice(0, 7) < g.day.slice(0, 7),
          )
          .map((r) => r.day.slice(0, 7)),
      );
      if (partEnabled(deps, a, { flag: "ff.plant.p1706" })) {
        for (const ag of actions(s, p)) {
          if (
            ag.kind !== "hire-agreements" ||
            ag.state !== "APPROVED" ||
            !ids.has(ag.machine_id) ||
            ag.day > to ||
            ag.through_on < from
          )
            continue;
          const setup = s.find("plant_hire_terms", ag.id),
            rates = datedRates(s, ag);
          for (const [i, item] of rates.entries()) {
            const effective = item.effective_from;
            const through = rates[i + 1]
              ? offset(rates[i + 1].effective_from, -1)
              : ag.through_on;
            if (through < from || effective > to) continue;
            const input = {
              ...terms,
              agreedPaise: item.rate_paise,
              hireBasis: setup?.basis ?? "DAY",
            };
            rows.push({
              effective,
              through,
              tag: ag.tag,
              owner: "Hired",
              unit: "HOUR",
              rate: machineRate(input, { basis: "HOUR" }),
              daily: machineRate(input, { basis: "DAY" }),
              diesel: setup?.fuel_included ? "Included" : "Excluded",
            });
          }
        }
      }
      for (const month of dates) {
        const current = g.day.slice(0, 7);
        const values = projectRates(s, p, {
          ...terms,
          month,
          months: [month],
          basis: "HOUR",
          current,
          asOf: g.day,
          withDiesel: false,
        });
        for (const m of values)
          if (ids.has(m.machineId) && !m.hired)
            rows.push({
              effective: month + "-01",
              through: new Date(
                Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
              )
                .toISOString()
                .slice(0, 10),
              tag: m.tag,
              owner: ownerOf(m),
              unit: m.unit,
              rate: m.ratePaise,
              daily: m.dayPaise,
              diesel: m.fuelIncluded ? "Included" : "Excluded",
            });
      }
      return rows;
    }
    case "hire-bills":
      return actions(s, p)
        .filter(
          (r) =>
            ids.has(r.machine_id) &&
            period(r) &&
            r.kind === "hire-bill" &&
            (r.state !== "DRAFT" ||
              r.created_by === s.me ||
              can(a, "plant.hire_bill.create", { projectId: p })),
        )
        .map((r) => ({
          ...source(r),
          month: r.day.slice(0, 7),
          tag: r.tag,
          number: r.number,
          supplier: s.find("plant_actions", r.agreement_id)?.note,
          status: r.state,
          days: JSON.parse(
            s.find("plant_rent_drafts", r.id)?.calculation ?? "null",
          )?.days,
          total: r.amount_paise,
        }));
    case "hire-vs-own":
      return group(
        approved().filter((r) => ["owning-cost", "hire-bill"].includes(r.kind)),
        (r) => r.day.slice(0, 7),
      ).map((list) => {
        const hired = add(
            list.filter((r) => r.hired),
            "amount_paise",
          ),
          owned = add(
            list.filter((r) => !r.hired),
            "amount_paise",
          );
        return {
          month: list[0].day.slice(0, 7),
          hired,
          owned,
          difference: hired - owned,
        };
      });
    case "breakdowns":
      return [
        ...approved()
          .filter((r) => r.kind === "job-cards")
          .map((r) => ({
            ...source(r),
            tag: r.tag,
            number: r.number,
            day: r.day,
            details: r.note,
            status: r.state,
          })),
        ...g.lists.repairs
          .filter((r) => ids.has(r.machineId) && r.due >= from && r.due <= to)
          .map((r) => ({
            day: r.due,
            tag: r.tag,
            number: r.number,
            details: r.reference,
            status: r.approval ?? r.state,
          })),
        ...(partEnabled(deps, a, { flag: "ff.plant.p1703" })
          ? logs.flatMap((r) => {
              const breakdown = s.find(
                "plant_shift_details",
                r.id,
              )?.breakdown_milli;
              return breakdown
                ? [
                    {
                      ...source(r),
                      day: r.day,
                      tag: r.tag,
                      number: r.number,
                      details: r.note,
                      breakdown,
                      status: "Certified",
                    },
                  ]
                : [];
            })
          : []),
      ];
    case "service-register":
    case "service-payments":
      return billReportRows(deps, a, s, p, key, { from, to, ids });
    case "service-due": {
      const plans = plansFor(s, g).filter((r) => ids.has(r.machineId));
      return [
        ...approved()
          .filter(
            (r) => r.kind === "pm-schedule" && !s.find("plant_pm_plans", r.id),
          )
          .map((r) => ({
            ...source(r),
            tag: r.tag,
            number: r.number,
            day: r.day,
            details: r.note,
            status: r.day < g.day ? "Past scheduled date" : "Scheduled",
          })),
        ...plans
          .filter((r) => period(r) || r.due)
          .map((r) => ({
            tag: r.tag,
            number: r.number,
            day: r.day,
            details: r.checklist,
            status: r.label,
          })),
      ];
    }
  }
}
export function plantReport(deps, a, key, q) {
  const { s, from, to, owner, data, allowed } = scopeFor(deps, a, q);
  const report = allowed.find((r) => r.key === key);
  check(report, 403, "Report access denied");
  const cols = columns(report);
  let raw = data.flatMap((g) =>
    build(deps, a, key, context(s, g, from, to, owner)).map((r) => ({
      ...r,
      project: g.projectId,
    })),
  );
  const matrix = new Map();
  if (key === "machine-papers") {
    for (const r of raw) {
      if (!matrix.has(r.code))
        matrix.set(r.code, {
          code: r.code,
          tag: r.tag,
          project: r.project,
          machineType: r.machineType,
          hired: r.hired,
          papers: [],
          ending: false,
          missing: false,
        });
      const m = matrix.get(r.code);
      m.papers.push({ paper: r.paper, status: r.status });
      m.ending ||= r.status.startsWith("Ends ");
      m.missing ||= ["Missing", "Ended"].includes(r.status);
    }
    check(!q.action || q.action === "due", 422, "Invalid paper filter");
    if (q.action === "due")
      raw = raw.filter(
        (r) => matrix.get(r.code).ending || matrix.get(r.code).missing,
      );
  }
  const rows = raw.map((r) =>
    Object.fromEntries(cols.map((c) => [c.key, value(r[c.key], c.scale)])),
  );
  const totals = { project: "Total", count: rows.length };
  for (const { key, scale } of cols)
    if (["h", "p", "n"].includes(scale))
      totals[key] =
        raw.length && !raw.some((r) => r[key] != null)
          ? null
          : value(add(raw, key), scale);
  const single =
    raw.length === 1 && raw[0].docType
      ? {
          projectId: raw[0].project,
          docId: raw[0].docId,
          docType: raw[0].docType,
        }
      : null;
  const digest = createHash("sha256")
    .update(JSON.stringify([from, to, owner, rows, single]))
    .digest("hex");
  return {
    key,
    title: report.title,
    from,
    to,
    owner,
    columns: cols,
    rows,
    totals,
    single,
    digest,
    ...(key === "machine-papers"
      ? { matrix: [...matrix.values()], action: q.action }
      : {}),
  };
}
