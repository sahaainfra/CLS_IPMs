// The people and machines that stood still because of a hindrance, and what they
// cost. A rate is only ever one that is approved already: the wage rates of the
// project, the hire agreement of a hired machine, or the rate library for our own
// machines. Where there is none the line has no amount, and the page says so.
import { check, valid } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { actions } from "../plant/actions.js";
import { datedRates, rateOn } from "../plant/rent.js";
import { wageRate } from "./labour.js";
import { wholeOf } from "./service.js";
export const idleTable = "site_hindrance_idle";
const machineSql =
  "SELECT id,code,name,site_tag,hired FROM plant_machines WHERE company_id=? AND project_id=? AND deleted_at IS NULL";
export const machinesOf = (g) =>
  g.s.all(machineSql + " ORDER BY name,site_tag", g.s.c, g.projectId);
const perDay = (g) =>
  g.s.one(
    "SELECT available_hours_per_day hours,working_days days FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
    g.s.c,
  );
function hireRate(g, machineId, day) {
  const hire = actions(g.s, g.projectId).find(
    (r) =>
      r.kind === "hire-agreements" &&
      r.state === "APPROVED" &&
      r.machine_id === machineId &&
      r.day <= day &&
      r.through_on >= day,
  );
  if (!hire) return null;
  const basis = g.s.find("plant_hire_terms", hire.id)?.basis ?? "DAY",
    rate = rateOn(datedRates(g.s, hire), day),
    norm = perDay(g);
  if (basis !== "DAY" && !norm) return null;
  return {
    id: hire.id,
    source: "HIRE",
    paise: {
      DAY: rate,
      HOUR: rate * (norm?.hours ?? 0),
      MONTH: Math.round(rate / (norm?.days ?? 1)),
    }[basis],
  };
}
// The last approved rate of our own machine that was in force on the day.
function libraryRate(g, machineId, day) {
  const row = g.s.one(
    `SELECT c.id,c.rate_paise,c.details FROM plant_library_rates l JOIN mdm_catalog c ON c.id=l.id AND c.state='APPROVED' AND c.deleted_at IS NULL
     WHERE l.company_id=? AND l.machine_id=? AND c.effective_on<=? AND l.deleted_at IS NULL ORDER BY l.period DESC LIMIT 1`,
    g.s.c,
    machineId,
    day,
  );
  if (!row?.rate_paise) return null;
  const { unit } = JSON.parse(row.details),
    norm = perDay(g);
  // A rate for each kilometre says nothing about a machine that stands.
  if (unit !== "DAY" && !(unit === "HOUR" && norm)) return null;
  return {
    id: row.id,
    source: "RATE_LIBRARY",
    paise: unit === "DAY" ? row.rate_paise : row.rate_paise * norm.hours,
  };
}
// The approved rate of a day of a trade or a machine, or null. Quality prices a repair
// with it too.
export function dayRate(g, x, day) {
  if (x.kind === "PLANT")
    return x.hired
      ? hireRate(g, x.machine_id, day)
      : libraryRate(g, x.machine_id, day);
  const wage = wageRate(g, x.trade, day, x.skill, x.contractor);
  return wage && { id: wage.id, source: "WAGE_RATE", paise: wage.daily_paise };
}
export function idleLines(g, list) {
  if (list === undefined) return undefined;
  check(Array.isArray(list) && list.length <= 40, 422, "Check the idle labour");
  const machines = new Set(machinesOf(g).map((m) => m.id)),
    seen = new Set();
  return list.map((x, position) => {
    const plant = x?.kind === "PLANT",
      row = plant
        ? { machine_id: x.machineId, headcount: 1 }
        : {
            trade: textOf(x?.trade, "Choose the trade", {
              needed: true,
              most: 80,
            }),
            skill: textOf(x.skill, "Choose the trade", { most: 80 }),
            contractor: textOf(x.contractor, "Check the name", { most: 120 }),
            headcount: wholeOf(x.count, "Check the idle labour", {
              needed: true,
              most: 5000,
            }),
          },
      days = wholeOf(x?.daysMilli, "Check the idle days", { most: 400000 }),
      key = plant
        ? row.machine_id
        : [row.trade, row.skill, row.contractor].join("|").toLowerCase();
    check(plant || x?.kind === "LABOUR", 422, "Check the idle labour");
    check(
      !plant || (valid(x.machineId) && machines.has(x.machineId)),
      422,
      "Choose a machine of this project",
    );
    check(row.headcount > 0, 422, "Check the idle labour");
    check(days === null || days % 500 === 0, 422, "Check the idle days");
    check(!seen.has(key), 422, "One line for each trade and each machine");
    seen.add(key);
    return {
      kind: plant ? "PLANT" : "LABOUR",
      position,
      ...row,
      days_milli: days || null,
    };
  });
}
export const readIdle = (g, id) =>
  g.s.all(
    `SELECT i.*,m.name machine,m.site_tag tag,m.hired FROM ${idleTable} i LEFT JOIN plant_machines m ON m.id=i.machine_id
     WHERE i.company_id=? AND i.hindrance_id=? AND i.deleted_at IS NULL ORDER BY i.position`,
    g.s.c,
    id,
  );
// The lines with their rate of the day on which the work stopped. A closed
// hindrance keeps what was written on closing. Nobody is idle for longer than the
// working days that were lost.
export function idleCost(g, row, day, workingMilli) {
  const closed = row.state === "CLOSED",
    lines = readIdle(g, row.id).map((x) => {
      const days = closed
          ? (x.days_milli ?? 0)
          : Math.min(x.days_milli ?? workingMilli, workingMilli),
        rate = closed
          ? x.rate_paise && {
              id: x.rate_id,
              source: x.rate_source,
              paise: x.rate_paise,
            }
          : dayRate(g, x, day);
      return {
        ...x,
        days,
        rate: rate || null,
        amount: closed
          ? x.amount_paise
          : rate
            ? Math.round((rate.paise * x.headcount * days) / 1000)
            : null,
      };
    });
  return {
    lines,
    amount: lines.reduce((n, x) => n + (x.amount ?? 0), 0),
    missing: lines.filter((x) => !x.rate).length,
  };
}
// The trades that a person can pick, with whether a rate stands behind them.
export const idleChoices = (g) => ({
  trades: g.s.all(
    `SELECT DISTINCT r.trade,r.skill,r.contractor FROM hr_wages r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE r.company_id=? AND r.project_id=? AND r.effective_on<=? AND r.deleted_at IS NULL ORDER BY r.trade,r.skill,r.contractor`,
    g.s.c,
    g.projectId,
    g.day,
  ),
  machines: machinesOf(g).map((m) => ({
    id: m.id,
    name: m.name,
    tag: m.site_tag,
  })),
});
