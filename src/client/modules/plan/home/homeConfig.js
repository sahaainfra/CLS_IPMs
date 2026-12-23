import { planLabels } from "../../../../shared/i18n/locales/en/plan.js";
export const homeConfig = {
  title: planLabels[0],
  subtitle: "Schedule, milestones and the next six weeks of each project",
  tiles: planLabels.slice(1, 5),
  actions: planLabels.slice(5),
};
export const day = (s, compact = false) =>
  s
    ? new Date(s).toLocaleDateString("en-GB", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: compact ? "2-digit" : "numeric",
      })
    : "—";
export const value = (tile, compact = false) =>
  tile.key === "finish"
    ? typeof tile.value === "number"
      ? tile.value + " late"
      : day(tile.value, compact)
    : tile.total != null
      ? tile.value + " of " + tile.total
      : String(tile.value);
export const rowToItem = (r) => ({
  ...r,
  date: day(r.due),
  step: r.stepBar.at,
});
