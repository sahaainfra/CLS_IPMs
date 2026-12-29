import { projectRegister, plantEnabled } from "../plant/service.js";
import { plansFor } from "../plant/maintenance.js";
import { instant } from "../updates/store.js";
import { pourGate } from "../core/pourGate.js";
import { check, valid } from "../eng/validators.js";
import { approved, needs, recordFor, validTime } from "./operations.js";

export function batchPlan(plant, mix, quantity) {
  return {
    loads: Math.ceil(quantity / plant.mixer_milli),
    minutes: Math.ceil((quantity * 60) / plant.output_milli),
    materials: needs(mix, quantity),
  };
}
export function fleet(g, r) {
  const { s, deps, actor } = g;
  check(plantEnabled(deps, actor), 404, "Machinery unavailable");
  const register = projectRegister(deps, s, { code: r.project_id }),
    plans = plansFor(s, register);
  const picked = s
    .all(
      "SELECT equipment_id FROM rmc_pour_machines WHERE company_id=? AND pour_id=? AND deleted_at IS NULL",
      s.c,
      r.id,
    )
    .map((v) => v.equipment_id);
  return register.lists.machinesOnSite
    .filter((m) => ["TMX", "CPM"].includes(m.machineType))
    .map((m) => {
      const profile = s.find("plant_profiles", m.id);
      const papers = register.papers
        .filter((v) => v.machineId === m.id)
        .sort((a, b) => a.due.localeCompare(b.due));
      const service = plans.filter((v) => v.machineId === m.id);
      const warnings = papers
        .filter((v) => v.due < r.day)
        .map((v) => v.type + " ends " + v.due);
      const overdue = service.some((v) => v.overdue);
      if (overdue) warnings.push("Service overdue");
      return {
        id: m.id,
        type: m.machineType,
        truckNo: m.fleetNo,
        driver: profile?.operator_name || "",
        size: profile?.capacity || "Size unavailable",
        paper: papers.length
          ? papers[0].type + " · " + papers[0].due
          : "No papers recorded",
        service: overdue
          ? "Service overdue"
          : service.length
            ? "Service current"
            : "No service plan",
        warnings,
        picked: picked.includes(m.id),
      };
    });
}
export function plan(g, id) {
  const r = recordFor(g, "rmc_pours", id);
  check(r.plant_id && r.mix_id, 422, "Link a plant and mix first");
  const plant = recordFor(g, "rmc_plants", r.plant_id),
    mix = recordFor(g, "rmc_mix_designs", r.mix_id);
  return {
    id,
    plant: plant.name,
    mix: mix.number,
    output: plant.output_milli,
    mixer: plant.mixer_milli,
    ...batchPlan(plant, mix, r.quantity_milli),
    machines: fleet(g, r),
  };
}
export function assignMachines(g, r, ids) {
  const { s } = g;
  check(
    Array.isArray(ids) && ids.every(valid) && new Set(ids).size === ids.length,
    422,
    "Choose machines",
  );
  const machines = fleet(g, r).filter((m) => ids.includes(m.id));
  check(machines.length === ids.length, 422, "Choose on-site mixers or pumps");
  const old = s.all(
    "SELECT * FROM rmc_pour_machines WHERE company_id=? AND pour_id=?",
    s.c,
    r.id,
  );
  for (const row of old) {
    const selected = ids.includes(row.equipment_id);
    if (selected === !!row.deleted_at)
      s.save(
        "rmc_pour_machines",
        { deleted_at: selected ? null : instant(g.deps) },
        row,
      );
  }
  for (const equipment_id of ids)
    if (!old.some((m) => m.equipment_id === equipment_id))
      s.save("rmc_pour_machines", {
        project_id: r.project_id,
        pour_id: r.id,
        equipment_id,
      });
  return machines.find((m) => m.type === "TMX")?.id ?? null;
}
export function production(g, id, b, action) {
  const { s } = g,
    r = approved(g, "requisitions", id);
  check(
    r.version === b.version &&
      !["CLOSED", "FULFILLED"].includes(r.production_state),
    409,
    "Plan changed. Reload the request.",
  );
  const fields = {};
  if (action === "close") {
    check(
      !s.one(
        "SELECT id FROM rmc_tickets WHERE company_id=? AND pour_id=? AND state IN ('ARRIVED','DISPATCHED') AND deleted_at IS NULL",
        s.c,
        id,
      ),
      409,
      "Receive the open tickets first",
    );
    fields.production_state = "CLOSED";
  } else {
    if (action === "machines" || b.equipmentIds)
      fields.equipment_id = assignMachines(g, r, b.equipmentIds);
    if (action === "schedule") {
      check(r.production_state === "PENDING", 409, "Already released");
      check(
        b.plantId === r.plant_id && validTime(b.slot),
        422,
        "Check plant and time slot",
      );
      // No concrete before the OK: the pour card is read again at this moment.
      const { stop } = pourGate.gate(g, r);
      check(!stop, 409, stop);
      approved(g, "plants", b.plantId);
      approved(g, "mix-designs", r.mix_id);
      Object.assign(fields, { production_state: "SCHEDULED", slot: b.slot });
    }
  }
  s.save("rmc_pours", fields, r);
  return { id };
}
