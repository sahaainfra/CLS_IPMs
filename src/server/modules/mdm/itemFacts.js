import { check } from "../eng/validators.js";
import {

  factorFrom,
  factorText,
  saveUnits,
  unitsOf,
} from "./units.js";
// What Stores needs to know of an item: the unit it is kept in, its other
// units, how long it lasts and what its cut pieces are called.
export const factFields = ["stockUnit", "otherUnits", "shelfLife", "scrapItem"];
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export function factsOf(s, id) {
  const p = s.find("mdm_item_profiles", id);
  return {
    stockUnit: p?.stock_unit ?? "",
    otherUnits: unitsOf(s, id)
      .map((u) => u.unit + " = " + factorText(u.factor_micro))
      .join("\n"),
    shelfLife: p?.shelf_life_days ? String(p.shelf_life_days) : "",
    scrapItem:
      (p?.scrap_item_id && s.find("mdm_items", p.scrap_item_id)?.code) || "",
  };
}
// "bag = 0.05", one unit on each line.
function readUnits(text) {
  return text
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean)
    .map((row) => {
      const at = row.lastIndexOf("="),
        unit = row.slice(0, at).trim(),
        factor = factorFrom(row.slice(at + 1));
      check(
        at > 0 && unit && factor,
        422,
        "Write each other unit on its own line, like bag = 0.05",
      );
      return { unit, factor };
    });
}
const moved = (s, id) =>
  !!s.one(
    "SELECT 1 FROM inv_stock_moves WHERE company_id=? AND item_id=? AND deleted_at IS NULL LIMIT 1",
    s.c,
    id,
  );
export function scrapOf(s, projectId, code, self = "") {
  if (!code) return null;
  const item = s.one(
    "SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND code=? COLLATE NOCASE AND in_use=1 AND deleted_at IS NULL",
    s.c,
    projectId,
    code,
  );
  check(
    item && item.id !== self,
    422,
    "Choose another item of this project for the scrap",
  );
  return item.id;
}
// Checks these facts for an item, and answers what would be written.
export function readFacts(s, projectId, f, unitOk, itemId = "") {
  const kept = itemId && s.find("mdm_item_profiles", itemId)?.stock_unit;
  check(
    !f.stockUnit || unitOk(f.stockUnit),
    422,
    "Choose an approved stock unit",
  );
  check(
    !kept || same(kept, f.stockUnit) || !moved(s, itemId),
    409,
    "Stores has moves of this item in " + kept + ". The stock unit stays",
  );
  const base = f.stockUnit || f.unit,
    units = readUnits(f.otherUnits);
  check(units.length <= 20, 422, "Use at most 20 other units");
  for (const [i, u] of units.entries())
    check(
      unitOk(u.unit) &&
        !same(u.unit, base) &&
        !units.slice(0, i).some((x) => same(x.unit, u.unit)),
      422,
      "Choose different approved units, without the stock unit",
    );
  check(
    /^\d{0,5}$/.test(f.shelfLife),
    422,
    "Enter the shelf life in whole days",
  );
  return {
    profile: {
      stock_unit: f.stockUnit || null,
      shelf_life_days: Number(f.shelfLife) || null,
      scrap_item_id: scrapOf(s, projectId, f.scrapItem, itemId),
    },
    units,
  };
}
// The final approval of a new item. Its own unit is the stock unit.
export const requestFacts = (s, projectId, f) => ({
  profile: {
    stock_unit: f.stock ? f.unit : null,
    shelf_life_days: Number(f.shelfLife) || null,
    scrap_item_id: scrapOf(s, projectId, f.scrapItem),
  },
  units: f.conversions.map((x) => ({
    unit: x.unit,
    factor: factorFrom(x.factor),
  })),
});
export function writeFacts(deps, s, id, { profile, units }) {
  const old = s.find("mdm_item_profiles", id);
  if (Object.entries(profile).some(([k, v]) => (old[k] ?? null) !== v))
    s.save("mdm_item_profiles", profile, old);
  saveUnits(deps, s, { id }, units);
}
