import { store } from "../../src/server/modules/updates/store.js";
import {
  access,
  approved,
  needs,
} from "../../src/server/modules/rmc/operations.js";
import { importIssue } from "../../src/server/modules/inv/index.js";
import { materials } from "../../src/shared/rmcPages.js";
export const bulkItems = [
  "Bulk cement",
  "20 mm aggregate",
  "10 mm aggregate",
  "M-sand",
  "Concrete admixture",
];
export function seedMaterials(deps, actor, projectId, day) {
  const s = store(deps, actor),
    lake = projectId === "LVR-A";
  const plantId = s.c + ":" + projectId + ":rmc:plants";
  if (s.find("rmc_silos", plantId + ":cement")) return;
  const g = access(deps, actor, "consumption", projectId, "rmc.batch.create");
  approved(g, "plants", plantId);
  const common = { project_id: projectId, plant_id: plantId };
  const issued = lake
    ? [67000, 126500, 78250, 141500, 660]
    : [88500, 153750, 95000, 172000, 800];
  const storeId = s.one(
    "SELECT id FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id",
    s.c,
    projectId,
  ).id;
  for (const [i, material] of Object.keys(materials).entries()) {
    const item =
      bulkItems[i] &&
      s.one(
        "SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
        s.c,
        projectId,
        bulkItems[i],
      );
    if (!item) continue;
    const id = plantId + ":" + material;
    s.save(
      "rmc_silos",
      {
        ...common,
        material,
        name: materials[material] + " · S" + (i + 1),
        item_id: item.id,
        stock_milli: [12800, 22000, 13200, 23800, 395][i] * 1000,
        measured_on: day,
      },
      null,
      id,
    );
    s.save(
      "rmc_scales",
      {
        ...common,
        material,
        name: "WS-" + (lake ? "1" : "2") + (i + 1),
        calibrated_on: "2026-06-18",
        due_on: i ? "2027-01-20" : day,
      },
      null,
      id,
    );
    // Two independent cement issues and one unrelated withdrawal from the same store.
    for (const [part, kg] of (i
      ? [issued[i]]
      : [40000, issued[i] - 40000, 500]
    ).entries()) {
      importIssue(deps, actor, id + ":" + part, {
        ...common,
        store_id: storeId,
        item_id: item.id,
        day,
        plant_id: part === 2 ? null : plantId,
        quantity_milli: kg * 1000,
        unit: "kg",
      });
    }
  }
  // Upgrade only original, untouched 094 demo loads. Keep the dashboard's three exceptions.
  const mix = s.find(
    "rmc_mix_designs",
    s.c + ":" + projectId + ":rmc:mix-designs" + (lake ? "M30" : "M35"),
  );
  if (mix.water == null && mix.created_by === s.me && mix.version === 1) {
    s.save("rmc_mix_designs", { water: 175000 }, mix);
    mix.water = 175000;
  }
  const batches = s.all(
    "SELECT * FROM rmc_batches WHERE company_id=? AND project_id=? AND plant_id=? AND day=? AND mix_id=? AND deleted_at IS NULL ORDER BY source_code",
    s.c,
    projectId,
    plantId,
    day,
    mix.id,
  );
  for (const r of batches) {
    if (
      r.created_by !== s.me ||
      r.version !== 2 ||
      r.approval ||
      !r.source_code.startsWith("B-")
    )
      continue;
    const actual = JSON.parse(r.actual_json);
    if (actual.water != null) continue;
    const target = needs(mix, r.quantity_milli);
    actual.water = target.water;
    // At the 2% boundary for ordinary loads. Concentrate the remaining 0.5% in the flagged loads.
    const excess =
      lake && r.source_code === "B-2310"
        ? 325500
        : !lake && r.source_code === "B-2291"
          ? 37240
          : !lake && r.source_code === "B-2292"
            ? 392160
            : 0;
    actual.cement = Math.round(target.cement * 1.02) + excess;
    s.save(
      "rmc_batches",
      {
        actual_json: JSON.stringify(actual),
        cement_variance_milli: Math.round(
          ((actual.cement - target.cement) * 100000) / target.cement,
        ),
        material_milli: Object.values(actual).reduce((n, v) => n + v, 0),
      },
      r,
    );
  }
}
