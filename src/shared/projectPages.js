import { say } from "./words/say.js";
export const projectFlag = "ff.proj.p1004";
export const steps = ["Plan", "Mobilise", "Build", "Finish", "Hand over"];
export const projectPages = [
  ["home", "Projects home", "project.view", ""],
  ["projects", "Project Portfolio", "project.view", ""],
  ["project", "Project", "project.view", "", "ff.proj.p1001"],
  [
    "wizard",
    "Project Setup Wizard",
    "project.create",
    "SETUP",
    "ff.proj.p1001",
  ],
  ["from-award", "Project from Award", "project.view", "AWARD"],
  ["baseline-packs", "Commercial Baseline", "baseline_pack.view", "PACK"],
  ["baseline-pack", "Commercial Baseline Pack", "baseline_pack.view", "PACK"],
  ["baseline-compare", "Baseline vs Current", "baseline_pack.view", ""],
  ["wbs", "WBS Editor", "wbs.view", "WBS"],
  ["locations", "Location Breakdown", "wbs.view", "SITE"],
  ["work-packages", "Work Packages", "wbs.view", "PACKAGE"],
  ["work-package", "Work Package", "wbs.view", "PACKAGE"],
  ["versions", "BOQ Versions", "version.view", "VERSION"],
  ["version", "BOQ", "version.view", "VERSION", "ff.proj.p1004"],
  ["boq-import", "Import BOQ", "boq.import", "VERSION", "ff.proj.boq"],
  [
    "boq-mapping",
    "WBS and Location Mapping",
    "version.view",
    "VERSION",
    "ff.proj.boq",
  ],
  ["boq-reports", "BOQ Reports", "version.view", "VERSION", "ff.proj.boq"],
  ["team", "Project Team", "project.view", "TEAM", "ff.proj.coordination"],
  [
    "stakeholders",
    "Stakeholders",
    "project.view",
    "STAKEHOLDER",
    "ff.proj.coordination",
  ],
  ["meetings", "Meetings", "project.view", "MEETING", "ff.proj.coordination"],
  ["meeting", "Meeting", "project.view", "MEETING", "ff.proj.coordination"],
  [
    "action-tracker",
    "Action Item Tracker",
    "project.view",
    "ACTION",
    "ff.proj.coordination",
  ],
  ["risk-dashboard", "Risk Dashboard", "project.view", "RISK", "ff.proj.p1004"],
  [
    "risks",
    "Risk and Opportunity Register",
    "project.view",
    "RISK",
    "ff.proj.p1004",
  ],
  ["risk", "Risk", "project.view", "RISK", "ff.proj.p1004"],
  ["issues", "Issue Log", "project.view", "ISSUE", "ff.proj.field"],
  ["issue", "Issue", "project.view", "ISSUE", "ff.proj.field"],
  ["map", "Project Map", "project.view", "", "ff.proj.field"],
  [
    "strip-chart",
    "Chainage Progress Strip Chart",
    "project.view",
    "",
    "ff.proj.field",
  ],
  [
    "gis-config",
    "Layers and Overlays",
    "project.view",
    "LAYER",
    "ff.proj.field",
  ],
  ["project-360", "Project 360", "project.view", "", "ff.proj.field"],
  ["portfolio", "Portfolio Overview", "project.view", "", "ff.proj.field"],
  ["milestones", "Milestones", "project.view", "MILESTONE"],
  ["changes", "Change requests", "project.view", "CHANGE"],
  ["money", "Money in and out", "project.view", "", "ff.proj.p1001"],
].map(([key, label, right, kind, flag = projectFlag]) => ({
  flag,
  key,
  label,
  te: say("te", label),
  hi: say("hi", label),
  kind,
  path: "/proj/" + key,
  permission: "proj." + right,
}));
export const projectPage = (key) => projectPages.find((p) => p.key === key);
export const documentPage = (kind) =>
  projectPages.find(
    (p) =>
      p.kind === kind &&
      ![
        "work-packages",
        "baseline-packs",
        "versions",
        "meetings",
        "risk-dashboard",
        "risks",
        "issues",
      ].includes(p.key),
  );
export const projectLink = (r) =>
  documentPage(r.kind).path +
  "?" +
  new URLSearchParams({ project: r.project_id, id: r.id });
