// The tiles and words of the Site work dashboard. The figures come from the
// server; a tile that the server leaves out (no right, switched off) is not shown.
import { say } from "../../../../shared/words/say";
// A few of its words are those of the dashboards of Client billing.
import "../../../../shared/words/billHome";
import "../../../../shared/words/siteHome";
import { cash } from "../../../../shared/rupees";
import { fullDate } from "../../../../shared/longDate";

export const wordsOf = (language) => (key, values) => say(language, key, values);
export const percent = (bp) =>
  bp == null ? "—" : (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";

const join = (...parts) => parts.filter(Boolean).join(" · ");
// The label of a tile, the short one of a phone, and the line under its figure.
export const tiles = [
  {
    key: "items",
    labelKey: "Work items open",
    shortKey: "Items open",
    note: (x, t) =>
      join(
        x.overdue > 0 && t("Overdue") + " " + x.overdue,
        x.blocked > 0 && t("Blocked") + " " + x.blocked,
      ),
  },
  {
    key: "due",
    labelKey: "Due today",
    note: (x, t) =>
      x.value > 0 && join(x.late ? t("Overdue") : t("Due"), x.dueTime),
  },
  {
    key: "requests",
    labelKey: "Requisitions waiting",
    shortKey: "Requisitions",
    note: (x, t) => x.waiting > 0 && t("Waiting") + " " + x.waiting,
  },
  {
    key: "short",
    labelKey: "Labour short",
    shortKey: "Short|tile",
    text: (x, t, phone) =>
      !x.value
        ? "0"
        : phone
          ? percent(x.shortBp)
          : t("{count} gangs", { count: x.value }),
    note: (x, t) => x.day && t("on {day}", { day: fullDate(x.day) }),
  },
  { key: "measure", labelKey: "Measurement waiting", shortKey: "Measurement" },
  {
    key: "week",
    labelKey: "This week's plan",
    shortKey: "This week",
    text: (x, t) =>
      x.of ? t("{count} behind", { count: x.value }) : t("No plan"),
    note: (x, t) => x.of > 0 && t("of {count} works", { count: x.of }),
  },
  {
    key: "hindrances",
    labelKey: "Hindrances open",
    shortKey: "Hindrances|tile",
    // A tile of a phone has the number alone.
    text: (x, t, phone) =>
      x.value && !phone
        ? x.value + " · " + t("{count} days", { count: x.days })
        : String(x.value),
    note: (x, t) => x.causes.map((c) => t(c.cause) + " " + c.count).join(", "),
  },
  { key: "reports", labelKey: "Reports waiting", shortKey: "Reports" },
  {
    key: "gang",
    labelKey: "Our gang labour cost",
    shortKey: "Gang cost",
    note: (x, t) =>
      x.budgetPaise == null
        ? t("Not in the approved budget")
        : t("Budget") + " " + cash(x.budgetPaise),
  },
  {
    key: "behind",
    labelKey: "Lines behind",
    shortKey: "Behind",
    text: (x, t) => t("{count} lines", { count: x.value }),
    note: (x, t) => x.of > 0 && t("of {count} with work", { count: x.of }),
  },
  { key: "approvals", labelKey: "Waiting with me", shortKey: "With me" },
];
export const desktopTiles = [
  "items",
  "due",
  "requests",
  "short",
  "measure",
  "week",
  "hindrances",
  "reports",
  "gang",
  "behind",
];
// A phone has four in a row: those of the person who enters, or of who decides.
export const phoneTiles = {
  entry: ["due", "items", "short", "behind"],
  decide: ["approvals", "behind", "short", "hindrances"],
};
export const workHomeConfig = {
  titleKey: "Site work dashboard",
  tiles,
};
export const metric = (key, n) =>
  n == null ? "—" : key === "gang" ? cash(n) : n.toLocaleString("en-IN");
