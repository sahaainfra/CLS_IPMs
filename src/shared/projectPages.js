export const projectFlag = "ff.proj.p1004";
export const steps = ["Plan", "Mobilise", "Build", "Finish", "Hand over"];
export const projectPages = [
  ["home", "Projects home", "ప్రాజెక్టులు", "project.view", ""],
  ["projects", "Project Portfolio", "ప్రాజెక్టుల జాబితా", "project.view", ""],
  ["project", "Project", "ప్రాజెక్ట్", "project.view", ""],
  ["wizard", "Project Setup Wizard", "ప్రాజెక్ట్ ఏర్పాటు", "project.view", "SETUP"],
  [
    "from-award",
    "Project from Award",
    "ఒప్పందం నుండి ప్రాజెక్ట్",
    "project.view",
    "AWARD",
  ],
  [
    "baseline-packs",
    "Commercial Baseline",
    "వాణిజ్య ప్రాతిపదిక",
    "baseline_pack.view",
    "PACK",
  ],
  [
    "baseline-pack",
    "Commercial Baseline Pack",
    "వాణిజ్య ప్రాతిపదిక పత్రం",
    "baseline_pack.view",
    "PACK",
  ],
  [
    "baseline-compare",
    "Baseline vs Current",
    "ప్రాతిపదికతో ప్రస్తుత పోలిక",
    "baseline_pack.view",
    "",
  ],
  ["wbs", "WBS Editor", "పని విభజన", "wbs.view", "WBS"],
  ["locations", "Location Breakdown", "ప్రాంతాల విభజన", "wbs.view", "SITE"],
  ["work-packages", "Work Packages", "పని ప్యాకేజీలు", "wbs.view", "PACKAGE"],
  ["work-package", "Work Package", "పని ప్యాకేజీ", "wbs.view", "PACKAGE"],
  ["versions", "BOQ Versions", "బీఓక్యూ సంచికలు", "version.view", "VERSION"],
  ["version", "BOQ", "బీఓక్యూ", "version.view", "VERSION", "ff.proj.p1004"],
  [
    "boq-import",
    "Import BOQ",
    "బీఓక్యూ దిగుమతి",
    "version.view",
    "VERSION",
    "ff.proj.boq",
  ],
  [
    "boq-mapping",
    "WBS and Location Mapping",
    "పని విభజన మరియు ప్రాంతాల అనుసంధానం",
    "version.view",
    "VERSION",
    "ff.proj.boq",
  ],
  [
    "boq-reports",
    "BOQ Reports",
    "బీఓక్యూ నివేదికలు",
    "version.view",
    "VERSION",
    "ff.proj.boq",
  ],
  [
    "team",
    "Project Team",
    "ప్రాజెక్ట్ బృందం",
    "project.view",
    "TEAM",
    "ff.proj.coordination",
  ],
  [
    "stakeholders",
    "Stakeholders",
    "భాగస్వాములు",
    "project.view",
    "STAKEHOLDER",
    "ff.proj.coordination",
  ],
  [
    "meetings",
    "Meetings",
    "సమావేశాలు",
    "project.view",
    "MEETING",
    "ff.proj.coordination",
  ],
  [
    "meeting",
    "Meeting",
    "సమావేశం",
    "project.view",
    "MEETING",
    "ff.proj.coordination",
  ],
  [
    "action-tracker",
    "Action Item Tracker",
    "చర్యల నమోదు",
    "project.view",
    "ACTION",
    "ff.proj.coordination",
  ],
  [
    "risk-dashboard",
    "Risk Dashboard",
    "ప్రమాదాల సమీక్ష",
    "project.view",
    "RISK",
    "ff.proj.p1004",
  ],
  [
    "risks",
    "Risk and Opportunity Register",
    "ప్రమాదాలు మరియు అవకాశాల పట్టిక",
    "project.view",
    "RISK",
    "ff.proj.p1004",
  ],
  ["risk", "Risk", "ప్రమాదం", "project.view", "RISK", "ff.proj.p1004"],
  ["milestones", "Milestones", "మైలురాళ్లు", "project.view", "MILESTONE"],
  ["changes", "Change requests", "మార్పు అభ్యర్థనలు", "project.view", "CHANGE"],
].map(([key, label, te, right, kind, flag = projectFlag]) => ({
  flag,
  key,
  label,
  te,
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
      ].includes(p.key),
  );
export const projectLink = (r) =>
  documentPage(r.kind).path +
  "?" +
  new URLSearchParams({ project: r.project_id, id: r.id });
