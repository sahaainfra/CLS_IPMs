import {
  comparisonPath,
  subHomeChips,
  subHomePath,
} from "../../../shared/subcontracts.js";
import { cash } from "../../../shared/rupees.js";
import { fullDate } from "../fin/words.js";
const paise = [
  "unbilledValue",
  "certified",
  "committed",
  "retention",
  "advances",
];
export const value = (key, n) =>
  n == null
    ? "—"
    : paise.includes(key)
      ? cash(n)
      : key === "budgetUsed"
        ? Number((n / 100).toFixed(2)) + " %"
        : n.toLocaleString("en-IN");
export const rowToItem = (row, t = (k) => k) => ({
  ...row,
  label: t(row.label),
  title: t(row.title),
  meta: [
    row.reference,
    row.subcontractor,
    row.amountPaise == null ? "" : cash(row.amountPaise),
    row.reason && t(row.reason),
  ]
    .filter(Boolean)
    .join(" · "),
  date: fullDate(row.due ?? row.since),
  step: row.stepBar.at,
});
// The word of a tile with the figure that explains it.
const notes = {
  waiting: (x, t) =>
    x.names.length > 0 &&
    [x.mine && t("With me") + " " + x.mine, x.names.join(", ")]
      .filter(Boolean)
      .join(" · "),
  billsWaiting: (x, t) =>
    t("Gross") + " " + cash(x.gross) + " · " + t("Net") + " " + cash(x.net),
  billsDue: (x, t) =>
    cash(x.net) +
    (x.due ? " · " + fullDate(x.due) : "") +
    (x.holds ? " · " + t("On hold") + " " + x.holds : ""),
  budgetUsed: (x, t) =>
    [
      [x.over, "Over budget"],
      [x.close, "Close to budget"],
      [x.missing, "Not in the approved budget"],
    ]
      .filter(([n]) => n)
      .map(([n, word]) => t(word) + " " + n)
      .join(" · "),
  retention: (x, t) => x.soon > 0 && t("Due in 30 days") + " " + cash(x.soon),
  advances: (x, t) =>
    x.guarantees.length > 0 &&
    t("Guarantee ends") + " " + fullDate(x.guarantees[0].to),
  notes: (x, t) =>
    x.disputed > 0 &&
    t("Disputed") +
      " " +
      x.disputed +
      (x.paise == null ? "" : " · " + cash(x.paise)),
  excess: (x) => x.paise != null && cash(x.paise),
  holds: (x) => x.names.join(", "),
};
export const subHomeConfig = {
  titleKey: "Subcontracts dashboard",
  subtitleKey: "What waits, and how each work order stands against its budget",
  chips: subHomeChips,
  value,
  formatMetric: value,
  rowToItem,
  dateTitle: (row) => (row.due ? "Due" : "Since"),
  note: (tile, t) => (tile.value && notes[tile.key]?.(tile, t)) || null,
  tiles: [
    ["waiting", "Waiting approval"],
    ["toSign", "Measurements to sign or check", "To sign"],
    ["unbilledValue", "Measured not billed"],
    ["unbilled", "Measured not billed"],
    ["billsWaiting", "Bills waiting"],
    ["billsDue", "Bills approved and due"],
    ["certified", "Certified this month"],
    ["committed", "Committed"],
    ["budgetUsed", "Budget used"],
    ["retention", "Retention held"],
    ["advances", "Advances left"],
    ["notes", "Debit notes", "Disputed"],
    ["excess", "Material excess to recover"],
    ["labour", "Labour shortfall"],
    ["blocked", "Blocked", "Blocked"],
    ["holds", "Payment holds", "On hold"],
  ].map(([key, labelKey, chip = "All"]) => ({
    key,
    labelKey,
    phoneLabel: {"billsDue": "Bills due"}[key],
    chip,
    to: key === "budgetUsed" ? comparisonPath : subHomePath,
  })),
};
// The four figures of a phone, for the person who holds it.
export const phoneTiles = (can) =>
  can("ctr.jms.create") && !can("ctr.statement.view")
    ? ["toSign", "unbilled", "notes", "blocked"]
    : can("ctr.subbill.create")
      ? ["billsWaiting", "unbilledValue", "retention", "excess"]
      : ["waiting", "billsDue", "budgetUsed", "holds"];
