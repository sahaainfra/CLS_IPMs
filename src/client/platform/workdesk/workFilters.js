import {
  countChips,
  grnChips,
  issueKinds,
  reqChips,
  returnChips,
  transferChips,
} from "../../../shared/stores.js";
export const chips = ["All", "Late", "Waiting", "Done"];
// Chips of the finance set-up, Procurement and Stores, beside the usual ones.
const more = [
  "Sent back",
  "Withdrawn",
  "Blocked",
  "Waiting with me",
  "Today",
  "In transit",
  ...grnChips,
  ...reqChips,
  ...Object.values(issueKinds),
  ...returnChips,
  ...transferChips,
  ...countChips,
  "Scrap",
];
export const allowed = (entry, access) =>
  (!entry.permission || access.includes(entry.permission)) &&
  (!entry.flag || access.includes(entry.flag));
export const filterRows = (rows, chip) =>
  rows.filter(
    (row) => chip === "All" || row.status === chip || row.chips?.includes(chip),
  );
export const counts = (rows) =>
  Object.fromEntries(
    chips.map((chip) => [chip, filterRows(rows, chip).length]),
  );
export function groups(rows) {
  const result = new Map();
  for (const item of rows) {
    if (!result.has(item.project)) result.set(item.project, []);
    result.get(item.project).push(item);
  }
  return [...result.entries()];
}
export function address(path, project = "", chip = "All", id = "") {
  const params = new URLSearchParams();
  if (project) params.set("project", project);
  if (chip !== "All") params.set("chip", chip);
  if (id) params.set("id", id);
  return path + (params.size ? "?" + params : "");
}
export function readAddress(url) {
  const { pathname, searchParams } = new URL(url, "https://demo.invalid");
  const chip = searchParams.get("chip");
  return {
    path: pathname,
    project:
      searchParams.get("project") === "all"
        ? ""
        : searchParams.get("project") || "",
    chip: [...chips, ...more].includes(chip) ? chip : "All",
    id: searchParams.get("id") || "",
  };
}
export function visibleTiles(config, access) {
  return config.tiles.filter((tile) => allowed(tile, access));
}
export function normalizeItem(item, t) {
  const label = item.statusKey ? t(item.statusKey) : item.label;
  return {
    ...item,
    label,
    status:
      item.status ??
      { late: "Late", waiting: "Waiting", done: "Done", info: "Progress" }[
        item.tone
      ] ??
      item.statusKey,
    date: item.date ?? item.due,
  };
}
