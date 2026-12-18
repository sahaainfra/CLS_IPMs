import { core } from "../index.js";
import { coreRows } from "../../../../../seeds/demo/two-projects.js";
export const homeConfig = {
  titleKey: core[0].label,
  subtitleKey:
    "Company details, financial years, number series, parameters and holidays",
  mainAction: {
    labelKey: "New number series",
    to: core[3].path,
    permission: core[3].permission,
  },
  steps: ["Draft", "Checked", "Approved", "Live"],
  rows: coreRows,
  tiles: [
    ["Number series", 42, 24, 18, 3, ""],
    ["Financial year", "2026-27", "Open", "Open", 2, "good"],
    ["Holidays 2027", "22 days", "12 days", "10 days", 5, ""],
    ["Set-up checks open", 3, 1, 2, 4, "error"],
  ].map(([labelKey, total, a, b, i, tone]) => ({
    labelKey,
    values: [total, a, b],
    tone,
    to: core[i].path,
    permission: core[i].permission,
  })),
  chart: {
    titleKey: "Set-up items",
    data: [
      ["Live", 36, 30],
      ["In review", 3, 4],
      ["Draft", 2, 1],
    ],
  },
};
