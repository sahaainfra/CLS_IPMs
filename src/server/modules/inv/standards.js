import {
  damagedBin,
  issueType,
  returnType,
  wastageLimit,
  wastageLimits,
} from "../../../shared/stores.js";
import { materialQuantities } from "../bud/ledger.js";
import { entries } from "../plant/entries.js";
import { needs } from "../rmc/weights.js";
import { categoryOf } from "./holds.js";
import { share } from "./posting.js";
import { setting } from "./transferGst.js";
// What a material should have been used for: the production of the plant and its
// mix design, the progress of the work and the budget, the hours of a machine
// and its norm. Without one of them there is no figure, only the word for it.

// The share of a material that may be lost, in hundredths of a percent.
export function wastageOf(g, itemId) {
  const { s } = g,
    category = categoryOf(g, s.find("mdm_items", itemId))?.code ?? "",
    read = (key) => {
      const v = Number(
        setting(s, g.projectId, wastageLimit + (key && "." + key)) ??
          wastageLimits[key] ??
          NaN,
      );
      return v >= 0 && v <= 100 ? Math.round(v * 100) : null;
    };
  return (category ? read(category) : null) ?? read("") ?? 0;
}
// What went out on slips and came back, by plant, machine or work.
export function usedBy(g, storeIds, itemId, from, to) {
  const { s } = g;
  return s.all(
    `SELECT d.kind,d.plant_id,d.machine_id,coalesce(d.subcontractor_id,f.partner_id) subcontractor_id,l.wbs_code,sum(x.out_milli-x.in_milli) AS milli FROM (
      SELECT m.line_id AS issue_line,m.out_milli,m.in_milli FROM inv_stock_moves m WHERE m.company_id=? AND m.doc_type='${issueType}' AND m.item_id=?
       AND m.store_id IN (SELECT value FROM json_each(?)) AND m.moved_on BETWEEN ? AND ? AND coalesce(m.bin,'')<>'${damagedBin}'
      UNION ALL SELECT r.issue_line_id,m.out_milli,m.in_milli FROM inv_stock_moves m JOIN inv_return_lines r ON r.id=m.line_id WHERE m.company_id=? AND m.doc_type='${returnType}'
       AND m.item_id=? AND m.store_id IN (SELECT value FROM json_each(?)) AND m.moved_on BETWEEN ? AND ? AND coalesce(m.bin,'')<>'${damagedBin}'
     ) x JOIN inv_issues l ON l.id=x.issue_line JOIN inv_issue_slips d ON d.id=l.slip_id
     LEFT JOIN ctr_material_links k ON k.slip_id=d.id AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL LEFT JOIN ctr_work_orders o ON o.id=k.work_order_id LEFT JOIN ctr_subcontractors f ON f.id=o.subcontractor_id
     GROUP BY d.kind,d.plant_id,d.machine_id,coalesce(d.subcontractor_id,f.partner_id),l.wbs_code ORDER BY d.kind,l.wbs_code,d.plant_id,d.machine_id`,
    ...Array(2)
      .fill([s.c, itemId, JSON.stringify(storeIds), from, to])
      .flat(),
  );
}
// The mix designs are in kilograms.
const kilograms = { kg: 1, t: 1000, mt: 1000 };
// ---------- the batching plant ----------
function ofPlant(g, plantId, item, from, to) {
  const { s } = g,
    each = kilograms[item.unit.toLowerCase()],
    material =
      s.one(
        "SELECT material FROM rmc_silos WHERE company_id=? AND plant_id=? AND item_id=? AND deleted_at IS NULL",
        s.c,
        plantId,
        item.id,
      )?.material ??
      // Cement in bags and cement in bulk are one material of the mix.
      (categoryOf(g, item)?.code === "CEM" ? "cement" : null);
  if (!material || !each) return { why: "NONE" };
  const batches = s.all(
    `SELECT b.quantity_milli,m.id AS mix,m.cement,m.stone20,m.stone10,m.sand,m.admixture,m.water FROM rmc_batches b
     LEFT JOIN rmc_mix_designs m ON m.id=b.mix_id AND m.deleted_at IS NULL
     WHERE b.company_id=? AND b.project_id=? AND b.plant_id=? AND b.day BETWEEN ? AND ?
     AND coalesce(b.approval,'APPROVED')='APPROVED' AND b.deleted_at IS NULL`,
    s.c,
    g.projectId,
    plantId,
    from,
    to,
  );
  if (!batches.length) return { why: "PRODUCTION" };
  if (batches.some((b) => !b.mix || b[material] == null))
    return { why: "NONE" };
  const kg = batches.reduce(
    (n, b) => n + needs(b, b.quantity_milli)[material],
    0,
  );
  return {
    milli: share(kg, 1, each),
    how: {
      kind: "MIX",
      doneMilli: batches.reduce((n, b) => n + b.quantity_milli, 0),
      unit: "m³",
    },
  };
}
// ---------- the work ----------
const same = (a, b) =>
  a.replace("³", "3").toLowerCase() === b.replace("³", "3").toLowerCase();
// Work done in the period: what the weekly plans recorded, less what they had
// recorded for the same activity before.
function doneOn(s, projectId, wbsCode, unit, from, to) {
  const rows = s.all(
    `SELECT a.code,a.quantity_milli,c.progress_bp,c.recorded_on FROM plan_commitments c JOIN plan_activities a ON a.id=c.activity_id
     WHERE c.company_id=? AND c.project_id=? AND a.wbs_code=? AND a.unit IS NOT NULL AND a.quantity_milli IS NOT NULL AND c.progress_bp IS NOT NULL
     AND c.recorded_on<=? AND c.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY c.recorded_on,c.rowid`,
    s.c,
    projectId,
    wbsCode,
    to,
  );
  let milli = 0,
    found = false;
  for (const list of Map.groupBy(rows, (r) => r.code).values()) {
    const now = list.filter((r) => r.recorded_on >= from).at(-1);
    if (!now) continue;
    found = true;
    const before =
      list.filter((r) => r.recorded_on < from).at(-1)?.progress_bp ?? 0;
    milli += share(
      now.quantity_milli,
      Math.max(0, now.progress_bp - before),
      10000,
    );
  }
  return found ? milli : null;
}
function ofWork(g, wbsCode, item, from, to) {
  const { s, projectId } = g,
    budget = materialQuantities(g).rows.filter(
      (l) => l.itemId === item.id && l.wbsCode === wbsCode,
    ),
    lines = s.all(
      `SELECT b.quantity_milli,b.unit FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id JOIN proj_wbs w ON w.id=b.wbs_id
       WHERE b.company_id=? AND b.project_id=? AND w.code=? AND r.state='APPROVED' AND b.deleted_at IS NULL AND r.deleted_at IS NULL`,
      s.c,
      projectId,
      wbsCode,
    ),
    work = lines.reduce((n, l) => n + l.quantity_milli, 0),
    planned = budget.reduce((n, l) => n + l.budgetMilli, 0);
  if (
    !planned ||
    budget.some((l) => !same(l.unit, item.unit)) ||
    !work ||
    lines.some((l) => !same(l.unit, lines[0].unit))
  )
    return { why: "NONE" };
  const done = doneOn(s, projectId, wbsCode, lines[0].unit, from, to);
  if (done === null) return { why: "PROGRESS" };
  return {
    milli: share(planned, done, work),
    how: { kind: "WORK", doneMilli: done, unit: lines[0].unit },
  };
}
// ---------- a machine ----------
function ofMachine(g, machineId, item, from, to) {
  const { s, projectId } = g,
    norm = s.one(
      `SELECT p.limit_milli,u.idle_limit_milli FROM plant_profiles p LEFT JOIN plant_machine_units u ON u.id=p.machine_id AND u.deleted_at IS NULL
       WHERE p.company_id=? AND p.machine_id=? AND p.deleted_at IS NULL`,
      s.c,
      machineId,
    );
  if (!norm?.limit_milli || !["l", "ltr"].includes(item.unit.toLowerCase()))
    return { why: "NONE" };
  const shifts = entries(s, projectId).filter(
    (e) =>
      e.machine_id === machineId &&
      e.kind === "logs" &&
      e.state === "APPROVED" &&
      e.day >= from &&
      e.day <= to,
  );
  if (!shifts.length) return { why: "HOURS" };
  const running = shifts.reduce(
      (n, e) => n + (e.working_milli ?? e.closing_milli - e.opening_milli),
      0,
    ),
    idle = shifts.reduce((n, e) => n + (e.idle_milli ?? 0), 0);
  return {
    milli:
      share(norm.limit_milli, running, 1000) +
      share(norm.idle_limit_milli ?? norm.limit_milli, idle, 1000),
    how: {
      kind: "HOURS",
      doneMilli: running + idle,
      unit: shifts[0].meter ?? "hours",
    },
  };
}
// Every place a material went to in a period, with what it should have taken.
export function standardsOf(g, storeIds, item, from, to) {
  const { s } = g,
    nameOf = (table, id) => s.find(table, id)?.name ?? "",
    key = (r) => r.plant_id ?? r.machine_id ?? r.wbs_code ?? "";
  return [...Map.groupBy(usedBy(g, storeIds, item.id, from, to), key)].map(
    ([id, rows]) => {
      const [r] = rows,
        kind = r.plant_id ? "PLANT" : r.machine_id ? "MACHINE" : "WORK",
        found =
          kind === "PLANT"
            ? ofPlant(g, id, item, from, to)
            : kind === "MACHINE"
              ? ofMachine(g, id, item, from, to)
              : ofWork(g, id, item, from, to);
      return {
        kind,
        id,
        name:
          kind === "PLANT"
            ? nameOf("rmc_plants", id)
            : kind === "MACHINE"
              ? nameOf("plant_machines", id)
              : id,
        netMilli: rows.reduce((n, x) => n + x.milli, 0),
        shouldMilli: found.milli ?? null,
        why: found.why ?? null,
        how: found.how ?? null,
        subcontractors: rows
          .filter((x) => x.subcontractor_id)
          .map((x) => ({
            id: x.subcontractor_id,
            name: nameOf("mdm_catalog", x.subcontractor_id),
            netMilli: x.milli,
          })),
      };
    },
  );
}
