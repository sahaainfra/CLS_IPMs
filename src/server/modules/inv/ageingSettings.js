import {
  ageingDefaults,
  ageingFlag,
  ageingSettings as right,
  allCategories,
} from "../../../shared/stores.js";
import { check } from "../eng/validators.js";
import { only } from "../mdm/common.js";
// The bands and rates of stock ageing. A category may have its own, all others
// follow the company. Finance changes them through a finance change request.
const columns = {
  slowDays: "slow_days",
  nonMovingDays: "non_moving_days",
  slowRate: "slow_rate",
  nonMovingRate: "non_moving_rate",
  floor: "floor",
};
const percents = ["slowRate", "nonMovingRate", "floor"];
export const settingRow = (s, category) =>
  s.one(
    "SELECT * FROM inv_ageing_settings WHERE company_id=? AND category=? AND deleted_at IS NULL",
    s.c,
    category,
  );
export const valuesOf = (r) =>
  Object.fromEntries(
    Object.entries(columns).map(([key, column]) => [
      key,
      percents.includes(key) ? r[column] / 100 : r[column],
    ]),
  );
// What counts for an item category, and whose rule it is.
export function settingFor(s, category) {
  const own = category && settingRow(s, category),
    row = own || settingRow(s, allCategories);
  return row ? valuesOf(row) : ageingDefaults;
}
export const ageingSetting = {
  flag: ageingFlag,
  right,
  read(s, category) {
    const r = settingRow(s, category);
    return r ? valuesOf(r) : category === allCategories && ageingDefaults;
  },
  write(s, category, v) {
    only(v, Object.keys(columns));
    check(
      category === allCategories ||
        s.one(
          "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='categories' AND code=? AND deleted_at IS NULL",
          s.c,
          category,
        ),
      422,
      "Choose a category of the Item Master",
    );
    const { slowDays, nonMovingDays } = v;
    check(
      [slowDays, nonMovingDays].every(
        (n) => Number.isSafeInteger(n) && n > 0 && n <= 3650,
      ) && nonMovingDays > slowDays,
      422,
      "Non-moving starts after slow-moving, in whole days",
    );
    check(
      percents.every(
        (key) =>
          v[key] >= 0 &&
          v[key] <= 100 &&
          Math.abs(v[key] * 100 - Math.round(v[key] * 100)) < 1e-6,
      ),
      422,
      "A percentage is from 0 to 100, with two decimals",
    );
    s.save(
      "inv_ageing_settings",
      {
        category,
        slow_days: slowDays,
        non_moving_days: nonMovingDays,
        ...Object.fromEntries(
          percents.map((key) => [columns[key], Math.round(v[key] * 100)]),
        ),
      },
      settingRow(s, category),
    );
  },
};
