import { iam } from "../index.js";
import { iamRows } from "../../../../../seeds/demo/two-projects.js";
export const homeConfig = {
  titleKey: iam[0].label,
  subtitleKey: "Who can see and do what",
  mainAction: {
    labelKey: "Give access",
    to: iam[5].path,
    permission: iam[5].permission,
  },
  steps: ["Requested", "Manager", "Admin", "Done"],
  rows: iamRows,
  tiles: [
    ["Users", 86, 52, 34, 5, ""],
    ["Access requests", 5, 2, 3, 7, ""],
    ["Unused for 60 days", 7, 4, 3, 5, "error", "Unused"],
    ["Two-step sign-in on", "92%", "94%", "88%", 5, "good", "MFA on"],
  ].map(([labelKey, total, a, b, i, tone, query]) => ({
    labelKey,
    values: [total, a, b],
    tone,
    to: iam[i].path,
    permission: iam[i].permission,
    query,
  })),
  chart: {
    titleKey: "Users by role",
    data: [
      ["Site", 28, 23],
      ["Office", 16, 8],
      ["Partners", 8, 3],
    ],
  },
};
