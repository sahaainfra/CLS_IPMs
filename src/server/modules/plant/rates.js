import {monthlyPlantRates} from "../rmc/energy.js";
import { datedRates, rateOn } from "./rent.js";
import { machineRate } from "../../../shared/machineRate.js";
import { fleetPage } from "../../../shared/fleet.js";
import { actions } from "./actions.js";
import { entries, pageScope, partEnabled } from "./entries.js";
import { valid, check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, store, today, offset } from "../updates/store.js";
import { taxBook } from "../mdm/tax.js";
import { active, scope } from "../mdm/access.js";
import { writer } from "../mdm/catalog.js";
import { can } from "../../platform/authz/index.js";
import { plantEnabled } from "./service.js";

const page = () => fleetPage("owning-cost");
const previous = (month) => offset(month + "-01", -1).slice(0, 7);
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export function rateSettings(s) {
  const row = s.one(
    "SELECT * FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  );
  check(row, 422, "Set plant.log.available_hours_per_day and working days");
  return {
    hoursPerDay: row.available_hours_per_day,
    workingDays: row.working_days,
  };
}
function configs(deps, s, q) {
  const current = today(deps).slice(0, 7),
    month = q.month ?? previous(current),
    basis = q.basis ?? "HOUR",
    withDiesel = q.withDiesel ?? false;
  check(
    typeof month === "string" &&
      date(month + "-01") &&
      month < current &&
      month >= "1900-01" &&
      ["HOUR", "DAY"].includes(basis) &&
      ["true", "false", true, false].includes(withDiesel),
    422,
    "Choose a closed month, basis and diesel option",
  );
  const months = [month];
  if (q.average === "3")
    months.push(previous(month), previous(previous(month)));
  else check(!q.average, 422, "Choose a month or three months");
  return {
    month,
    asOf: today(deps),
    current,
    months,
    basis,
    withDiesel: String(withDiesel) === "true",
    ...rateSettings(s),
  };
}
export function projectRates(s, p, options) {
  const { month, current, months, hoursPerDay, workingDays } = options;
  const approved = actions(s, p).filter((r) => r.state === "APPROVED");
  const pending = entries(s, p).filter(
    (r) =>
      r.kind === "logs" &&
      months.includes(r.day.slice(0, 7)) &&
      ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state),
  );
  const machines = s.all(
    `SELECT m.*,u.meter,i.code AS item,i.name AS class FROM plant_machines m
 LEFT JOIN plant_machine_units u ON u.id=m.id AND u.deleted_at IS NULL
 LEFT JOIN mdm_items i ON i.id=u.class_item_id AND i.company_id=m.company_id AND i.project_id=m.project_id AND i.deleted_at IS NULL
 WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL ORDER BY m.hired,m.site_tag`,
    s.c,
    p,
  );
  const splits = s.all(
    "SELECT d.* FROM plant_cost_splits d JOIN plant_actions a ON a.id=d.id WHERE d.company_id=? AND a.project_id=? AND d.deleted_at IS NULL",
    s.c,
    p,
  );
  return machines
    .flatMap((m) => {
      const group = approved.filter((r) => r.machine_id === m.id);
      const common = {
        assetCode: m.code,
        projectId: p,
        machineId: m.id,
        tag: m.site_tag,
        name: m.name,
        classItem: m.item,
        className: m.class,
        hoursPerDay,
        workingDays,
        pendingLogs: pending.filter((e) => e.machine_id === m.id).length,
      };
      if (m.hired) {
        const hire = group.find(
          (r) =>
            r.kind === "hire-agreements" &&
            r.day.slice(0, 7) <= current &&
            r.through_on.slice(0, 7) >= current,
        );
        if (!hire) return [];
        const terms = s.find("plant_hire_terms", hire.id);
        const gst = terms?.gst_code
          ? taxBook(s, p, hire.day).current.get(terms.gst_code)
          : null;
        return [
          {
            ...common,
            sourceIds: [hire.id],
            hired: true,
            supplier: hire.note,
            hireBasis: terms?.basis ?? "DAY",
            agreedPaise: rateOn(
              datedRates(s, hire),
              options.asOf < hire.day ? hire.day : options.asOf,
            ),
            ends: hire.through_on,
            ending: hire.through_on.startsWith(current),
            operatorIncluded: !!terms?.operator_included,
            fuelIncluded: !!terms?.fuel_included,
            gst: gst && !gst.closed ? gst.rate : null,
          },
        ];
      }
      const costs = group.filter(
        (r) => r.kind === "owning-cost" && months.includes(r.day.slice(0, 7)),
      );
      if (costs.length !== months.length) return [];
      const parts = splits.filter((d) => costs.some((c) => c.id === d.id));
      const hoursMilli = sum(costs, "hours_milli"),
        idleMilli = sum(parts, "idle_milli");
      const owningPaise = sum(costs, "owning_paise"),
        operatorPaise = sum(parts, "operator_paise"),
        repairsPaise = sum(parts, "repairs_paise"),
        dieselPaise = sum(parts, "diesel_paise");
      const missingSplit = parts.length !== costs.length;
      return [
        {
          ...common,
          month,
          sourceIds: costs.map((c) => c.id),
          hired: false,
          meter: m.meter ?? "HOUR",
          hoursMilli,
          idleMilli,
          highIdle: m.meter !== "KM" && idleMilli * 4 >= hoursMilli,
          owningPaise,
          operatorPaise,
          repairsPaise,
          dieselPaise,
          missingSplit,
          totalPaise: sum(costs, "amount_paise"),
        },
      ];
    })
    .map((m) => {
      const km = m.meter === "KM";
      const rate = (basis, withDiesel) =>
        m.missingSplit ? null : machineRate(m, { basis, withDiesel });
      return {
        ...m,
        unit: km ? "KM" : options.basis,
        allInPaise: rate("HOUR", true),
        noDieselPaise: m.hired && m.fuelIncluded ? null : rate("HOUR", false),
        dayPaise: km ? null : rate("DAY", options.withDiesel),
        ratePaise: rate(options.basis, options.withDiesel),
      };
    });
}
export function rateRead(deps, a, q, action) {
  const { s, projects } = pageScope(deps, a, page(), q.projectId);
  const options = configs(deps, s, q);
  if (action === "hire")
    check(
      (!q.direction || q.direction === "IN") &&
        (!q.status || q.status === "APPROVED"),
      422,
      "Choose approved inward agreements",
    );
  const rows = projects.flatMap((p) =>
    projectRates(s, p.code, options)
      .filter((r) =>
        action === "hire" ? r.hired : action === "rates" || !r.hired,
      )
      .map((r) => ({
        ...r,
        maySend:
          active(deps, a) &&
          can(a, writer("rates"), { projectId: p.code }) &&
          can(a, "mdm.analyse.view", { projectId: p.code }),
      })),
  );
  return { ...options, rows, total: rows.length };
}
export function rateAccess(deps, a, b) {
  const { s } = pageScope(deps, a, page(), b?.projectId);
  scope(deps, a, "rates", b?.projectId, true);
  return s;
}
// Only derive from approved source documents. The caller cannot set a price or approval state.
function publish(s, m, options, expected) {
  const { month, withDiesel } = options;
  check(
    m.classItem && m.ratePaise > 0 && !m.missingSplit,
    422,
    "Map a class item and complete the cost split",
  );
  const period = m.hired ? options.current : month;
  const link = s.one(
    "SELECT * FROM plant_library_rates WHERE company_id=? AND machine_id=? AND period=? AND deleted_at IS NULL",
    s.c,
    m.machineId,
    period,
  );
  const old = link ? s.find("mdm_catalog", link.id) : null;
  check(!expected || old?.id === expected, 404, "Library rate unavailable");
  check(
    !link || old?.state === "APPROVED",
    409,
    "Review the current library revision",
  );
  const collision = s.one(
    "SELECT id FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND code=? AND effective_on=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c,
    m.projectId,
    m.classItem,
    period + "-01",
  );
  const code =
    old?.code ?? (collision ? m.classItem + "-" + m.assetCode : m.classItem);
  const details = {
    code,
    classItem: m.classItem,
    name: m.className,
    unit: m.unit,
    price: (m.ratePaise / 100).toFixed(2),
    effective: period + "-01",
    source: "MACHINERY · " + period + " · " + m.tag,
    sourceKind: "MACHINERY",
    resourceType: "EQUIPMENT",
    month: period,
    machineId: m.machineId,
    sourceIds: m.sourceIds,
    withDiesel: m.hired ? m.fuelIncluded : withDiesel,
    operatorIncluded: m.hired ? m.operatorIncluded : true,
  };
  if (old?.details === JSON.stringify(details))
    return { id: old.id, state: "Unchanged" };
  check(
    !s.one(
      "SELECT id FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND code=? AND effective_on=? AND state='APPROVED' AND deleted_at IS NULL AND id<>?",
      s.c,
      m.projectId,
      code,
      details.effective,
      old?.id ?? "",
    ),
    409,
    "A different rate already uses this class and date",
  );
  const id = s.save(
    "mdm_catalog",
    {
      project_id: m.projectId,
      page: "rates",
      code,
      name: m.className,
      details: JSON.stringify(details),
      effective_on: details.effective,
      rate_paise: m.ratePaise,
      state: "APPROVED",
    },
    old,
  );
  if (!link)
    s.save(
      "plant_library_rates",
      { machine_id: m.machineId, period, source_kind: "MACHINERY" },
      null,
      id,
    );
  return { id, state: old ? "Updated" : "Created" };
}
export function sendRates(deps, a, b, id) {
  const s = rateAccess(deps, a, b),
    options = configs(deps, s, b),
    ids = b.machineIds ?? [b.machineId];
  check(
    !b.average &&
      Array.isArray(ids) &&
      ids.length &&
      ids.every(valid) &&
      new Set(ids).size === ids.length &&
      (!id || ids.length === 1),
    422,
    "Select machines for a single month",
  );
  const available = projectRates(s, b.projectId, options);
  return {
    rows: ids.map((mid) => {
      const m = available.find((r) => r.machineId === mid);
      check(m, 422, "Choose an available machine rate");
      return publish(s, m, options, id);
    }),
  };
}
export function scheduledRates(deps) {
  const day = today(deps);
  if (!day.endsWith("-02")) return;
  const month = previous(day.slice(0, 7));
  for (const { company_id: companyId } of deps.db
    .prepare(
      "SELECT company_id FROM ui_options WHERE code='plant.rates.auto_send' AND enabled=1 AND deleted_at IS NULL",
    )
    .all()) {
    const a = { companyId, userId: "scheduler" },
      s = store(deps, a);
    if (
      !plantEnabled(deps, a) ||
      !partEnabled(deps, a, page()) ||
      !active(deps, a)
    )
      continue;
    atomic(deps.db, () => {
      if (
        s.one(
          "SELECT id FROM plant_rate_runs WHERE company_id=? AND period=?",
          s.c,
          month,
        )
      )
        return;
      const options = configs(deps, s, { month });
      let sent = 0;
      for (const { code } of s.all(
        "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      )) {
        for (const m of projectRates(s, code, options)) {
          if (m.hired || m.missingSplit || !m.classItem || !m.ratePaise)
            continue;
          publish(s, m, options);
          sent++;
        }
      }
      monthlyPlantRates(deps,s,month);
      s.save("plant_rate_runs", { period: month, sent });
    });
  }
}
