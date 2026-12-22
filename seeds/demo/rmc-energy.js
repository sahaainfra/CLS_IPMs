import { readFileSync } from "node:fs";
import { files } from "../../src/server/modules/core/files/service.js";
import { access } from "../../src/server/modules/rmc/operations.js";
import {
  chosen,
  saveReading,
  periodAction,
  costing,
  sendPlant,
} from "../../src/server/modules/rmc/energy.js";
export function seedPower(deps, actor, projectId) {
  const g = access(deps, actor, "cost-report", projectId, "rmc.cost.create"),
    { s } = g;
  const lake = projectId === "LVR-A",
    plantId = s.c + ":" + projectId + ":rmc:plants",
    id = plantId + ":energy";
  if (s.find("rmc_plant_settings", id)) return;
  const base = { project_id: projectId, plant_id: plantId },
    site = s.c + ":" + projectId + "-SITE",
    machine = s.c + ":" + projectId + ":machine:";
  const dg = machine + (lake ? "EQ-18" : "EQ-15");
  s.save(
    "rmc_plant_settings",
    {
      ...base,
      code: lake ? "BP-1" : "BP-2",
      region: lake ? "TS" : "AP",
      site_id: site,
      dg_id: dg,
      dg_kva_milli: 125000,
      load_pct_milli: 60000,
    },
    null,
    id,
  );
  for (const [code, value] of [
    ["rmc.cost.power_rate_paise", "850"],
    ["rmc.cost.power_share_pct", "100"],
  ]) {
    if (
      !s.one(
        "SELECT id FROM core_parameters WHERE company_id=? AND project_id=? AND code=?",
        s.c,
        projectId,
        code,
      )
    )
      s.save("core_parameters", {
        project_id: projectId,
        code,
        setting_value: value,
        state: "Live",
      });
  }
  const ids = ["001", "002", "010"].map(
    (n) => s.c + ":" + projectId + ":E" + (lake ? 1 : 2) + n,
  );
  for (const [i, employee_id] of ids.entries())
    s.save("hr_employee_plants", {
      ...base,
      employee_id,
      role: ["Operator", "Supervisor", "Helper"][i],
      from_day: "2026-11-01",
    });
  const p = chosen(g, plantId);
  for (const [i, day] of [
    "2026-11-01",
    "2026-11-30",
    "2026-12-10",
    "2026-12-18",
  ].entries()) {
    const value = [2280, 2286, 2292, 2298][i],
      key = id + ":" + day;
    const file = files(deps).generatedMeter(
      actor,
      { projectId, name: "grid-" + value + ".png" },
      readFileSync(new URL("./meter-" + value + ".png", import.meta.url)),
      key,
    );
    saveReading(
      g,
      {
        plantId,
        day,
        meterKind: "GRID",
        meterValue: String(value),
        fileId: file.id,
      },
      key,
    );
  }
  const pour = s.one(
    "SELECT id FROM rmc_pours WHERE company_id=? AND plant_id=? AND production_state='IN_PROGRESS' AND deleted_at IS NULL",
    s.c,
    plantId,
  );
  for (const month of ["2026-11", "2026-12"]) {
    const day = month + "-18",
      nov = month === "2026-11";
    s.save("rmc_machine_hours", {
      ...base,
      machine_id: dg,
      day,
      kind: "DGS",
      hours_milli: nov ? 40000 : lake ? 3200 : 4000,
    });
    if (!nov)
      s.save("rmc_machine_hours", {
        ...base,
        machine_id: machine + (lake ? "CP-1" : "EQ-14"),
        day,
        kind: "PUMP",
        pour_id: pour.id,
        hours_milli: lake ? 5200 : 6200,
      });
    const period_id = s.save("rmc_cost_periods", {
      ...base,
      month,
      state: "OPEN",
    });
    function line(kind, amount_paise, extra = {}) {
      s.save("rmc_cost_lines", {
        project_id: projectId,
        period_id,
        kind,
        amount_paise,
        source: "Plant ledger " + month,
        ...extra,
      });
    }
    line("LABOUR", 1850000, { employee_id: ids[2] });
    line("MAINTENANCE", 655000);
    line("DEPRECIATION", 1700000);
    line("OVERHEAD", 420000);
    line("FUEL", 300000);
    if (nov) {
      const data = costing(g, p, month);
      const shared =
        data.people.amountPaise + data.energy.amountPaise + 3075000;
      const grades = lake
        ? [
            ["M30", 1000, 486000],
            ["M40", 200, 549000],
          ]
        : [["M35", 1200, 512000]];
      let left = shared;
      for (const [i, [grade, volume, rate]] of grades.entries()) {
        const allocation =
          i === grades.length - 1 ? left : Math.round((shared * volume) / 1200);
        left -= allocation;
        line("MATERIAL", rate * volume - allocation, {
          grade,
          volume_milli: volume * 1000,
          source: "November production summary",
        });
      }
      periodAction(g, { plantId, month, version: 1 }, "close");
      sendPlant(g, { plantId, month });
    }
  }
}
