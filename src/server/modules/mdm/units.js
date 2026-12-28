import { today } from "../updates/store.js";
// The units an item is counted in. Each other unit has a factor: how many of
// the item's base unit are in one of it. A factor is a whole number of
// millionths, so nothing here uses a floating point figure.
export const one = 1000000;
const round = (top, under) => Number((2n * top + under) / (2n * under));
// "0.05" as millionths, or null when it is not a factor.
export function factorFrom(text) {
  const m = /^(\d{1,9})(?:\.(\d{1,6}))?$/.exec(String(text ?? "").trim());
  if (!m) return null;
  const n = Number(m[1] + (m[2] ?? "").padEnd(6, "0"));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
export const factorText = (micro) =>
  String(Math.floor(micro / one)) +
  ("." + String(micro % one).padStart(6, "0")).replace(/\.?0+$/, "");
const same = (a, b) =>
  String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
// The unit the factors of an item count in: the one Stores keeps it in, or else
// its approved unit.
export function baseUnit(s, itemId) {
  const p = s.find("mdm_item_profiles", itemId);
  return p?.stock_unit ?? p?.unit ?? null;
}
export const unitsOf = (s, itemId) =>
  s.all(
    "SELECT * FROM mdm_item_units WHERE company_id=? AND item_id=? AND replaced_on IS NULL AND deleted_at IS NULL ORDER BY unit",
    s.c,
    itemId,
  );
// How many millionths of the base unit are in one of this unit, or null when
// the item does not say.
export function factorOf(s, itemId, unit) {
  if (same(baseUnit(s, itemId), unit)) return one;
  return unitsOf(s, itemId).find((u) => same(u.unit, unit))?.factor_micro ?? null;
}
// A quantity by a factor, and back. Rounded once, to the thousandth.
export const toBase = (milli, factor) =>
  round(BigInt(milli) * BigInt(factor), BigInt(one));
export const fromBase = (milli, factor) =>
  round(BigInt(milli) * BigInt(one), BigInt(factor));
// Rounded up, for what has to be enough.
export const fromBaseUp = (milli, factor) => {
  const under = BigInt(factor);
  return Number((BigInt(milli) * BigInt(one) + under - 1n) / under);
};
// The rate of one unit as the rate of the base unit.
export const rateToBase = (paise, factor) =>
  round(BigInt(paise) * BigInt(one), BigInt(factor));
// A quantity of an item in another unit, or null when the item has no factor
// for one of the two.
export function convert(s, itemId, milli, from, to) {
  if (same(from, to)) return milli;
  const a = factorOf(s, itemId, from),
    b = factorOf(s, itemId, to);
  return a && b ? round(BigInt(milli) * BigInt(a), BigInt(b)) : null;
}
// The rate of one `from` as the rate of one `to`, or null.
export function convertRate(s, itemId, paise, from, to) {
  if (same(from, to)) return paise;
  const a = factorOf(s, itemId, from),
    b = factorOf(s, itemId, to);
  return a && b ? round(BigInt(paise) * BigInt(b), BigInt(a)) : null;
}
// Writes the units of an item. A factor that changes stays as history.
export function saveUnits(deps, s, item, list) {
  const now = unitsOf(s, item.id),
    keeps = (u) =>
      list.some((x) => same(x.unit, u.unit) && x.factor === u.factor_micro);
  for (const u of now)
    if (!keeps(u)) s.save("mdm_item_units", { replaced_on: today(deps) }, u);
  for (const x of list)
    if (
      !now.some((u) => same(x.unit, u.unit) && x.factor === u.factor_micro)
    )
      s.save("mdm_item_units", {
        item_id: item.id,
        unit: x.unit,
        factor_micro: x.factor,
      });
}
