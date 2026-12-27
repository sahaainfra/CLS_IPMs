export const value = (key, n) =>
  ["claimable", "held"].includes(key)
    ? "₹" +
      (n / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : key === "contract"
      ? "₹" +
        (n / 1e9).toLocaleString("en-IN", { maximumFractionDigits: 2 }) +
        " Cr"
      : n.toLocaleString("en-IN") + (key === "done" ? "%" : "");
export function rowToItem({ permission, ...row }, t = (k) => k) {
  return {
    ...row,
    openPermission: permission,
    step: row.stepBar.at,
    label: t(row.label),
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
    meta:
      t(
        { MILESTONE: "Milestone", CHANGE: "Change request", RISK: "Risk" }[
          row.kind
        ],
      ) +
      " " +
      row.reference +
      " · " +
      t(row.category),
  };
}
export const homeConfig = {
  titleKey: "Projects",
  subtitleKey: "Progress, money and risks for each project",
  dateLabel: "Reporting date",
  tiles: [
    ["done", "Work done"],
    ["contract", "Contract value"],
    ["month", "Milestones this month"],
    ["late", "Milestones late"],
    ["setup", "Setup to finish"],
    ["attention", "Milestones late or at risk"],
    ["held", "Money withheld"],
    ["termChecks", "Terms to check"],
    ["claimable", "Claimable now"],
    ["stageMonth", "Stages achieved this month"],
  ].map(([key, labelKey]) => ({
    key,
    labelKey,
    phoneLabel: {"month": "This month", "late": "Late", "setup": "Setup", "attention": "At risk", "termChecks": "Terms"}[key],
    query: key,
    to: [
      "setup",
      "attention",
      "held",
      "termChecks",
      "claimable",
      "stageMonth",
    ].includes(key)
      ? "/proj/project"
      : ["month", "late"].includes(key)
        ? "/proj/milestones"
        : "/proj/projects",
    tone: key === "late" ? "error" : "",
    permission: "proj.project.view",
  })),
  mainAction: {
    tile: "month",
    to: "/proj/milestones?q=new",
    labelKey: "New milestone",
    permission: "proj.milestone.create",
  },
  formatMetric: value,
  rowToItem,
  value,
};
