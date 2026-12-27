import {
  ageingPath,
  homeChips,
  homePath,
  receiptsPath,
  reorderPath,
  requisitionsPath,
} from "../../../shared/stores.js";
import { cash } from "../../../shared/rupees.js";
import { fullDate } from "../fin/words.js";
export const value = (key, n) =>
  n == null ? "—" : key === "stockValue" ? cash(n) : n.toLocaleString("en-IN");
export const rowToItem = (row, t = (k) => k) => ({
  ...row,
  label: t(row.label),
  title: row.title,
  meta: [row.reference, row.store, row.quantity].filter(Boolean).join(" · "),
  date: fullDate(row.due ?? row.since),
  step: row.stepBar.at,
});
export const homeConfig = {
  titleKey: "Stores",
  subtitleKey:
    "What comes in today, what runs out, what waits and what the stock is worth",
  chips: homeChips,
  value,
  formatMetric: value,
  rowToItem,
  dateTitle: (row) => (row.due ? "Due" : "Since"),
  // The word of a tile, with the figure that explains it.
  note: (tile, t) =>
    tile.key === "deliveries" && tile.late
      ? t("Late " + tile.lateDays + " day" + (tile.lateDays === 1 ? "" : "s"))
      : tile.key === "awaited" && tile.value
        ? t("PO awaited") +
          " · " +
          cash(tile.paise) +
          " · " +
          tile.oldest +
          " d"
        : tile.key === "slow" && tile.value
          ? cash(tile.paise) +
            (tile.afterPaise < tile.paise
              ? " · " + cash(tile.afterPaise) + " " + t("after reduction")
              : "")
          : null,
  tiles: [
    ["deliveries", "Deliveries today and late", receiptsPath],
    ["receipts", "Receipts waiting", receiptsPath, "Waiting for photo"],
    ["awaited", "Received without a PO", receiptsPath],
    ["allocate", "Requisitions to allocate", requisitionsPath],
    ["low", "Below reorder level", reorderPath],
    ["out", "Runs out soon", reorderPath],
    ["waiting", "Waiting approval", homePath],
    ["transit", "In transit", homePath, "In transit"],
    ["stockValue", "Stock value", homePath],
    ["slow", "Slow and non-moving", ageingPath],
  ].map(([key, labelKey, to, chip = "All"]) => ({ key, labelKey, to, chip, phoneLabel: {"deliveries": "Due or late", "awaited": "No PO", "allocate": "To allocate", "low": "Low stock", "out": "Runs out", "slow": "Slow stock"}[key] })),
};
