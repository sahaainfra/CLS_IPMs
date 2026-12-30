// Drawings (Step 18): the rights, flags, words and rules that the server and the
// pages share. Request for Inspection (RFI) is a paper of the site quality work.
// The question to the designer is a Technical query (TQ).
export const enggFlag = "ff.engg.p1801",
  homeFlag = "ff.engg.p1802",
  registerFlag = "ff.engg.p1101",
  siteFlag = "ff.engg.p1102",
  transmittalFlag = "ff.engg.p1103",
  queryFlag = "ff.engg.p1104",
  scheduleFlag = "ff.engg.p1105",
  releaseFlag = "ff.engg.p1803",
  usesFlag = "ff.engg.p1804",
  movementFlag = "ff.engg.p1805",
  submittalFlag = "ff.engg.p1806",
  approvalFlag = "ff.engg.p1807",
  reportFlag = "ff.engg.p1808";
export const homeView = "engg.home.view",
  drawingView = "engg.drawing.view",
  drawingCreate = "engg.drawing.create",
  drawingImport = "engg.drawing.import",
  // An approved revision that the Project Manager has not released yet.
  unreleasedView = "engg.drawing.unreleased",
  drawingRelease = "engg.drawing.release",
  transmittalView = "engg.transmittal.view",
  transmittalCreate = "engg.transmittal.create",
  transmittalRespond = "engg.transmittal.respond",
  copyAcknowledge = "engg.copy.acknowledge",
  queryView = "engg.rfi.view",
  queryCreate = "engg.rfi.create",
  queryAnswer = "engg.rfi.answer",
  queryClose = "engg.rfi.close",
  submittalView = "engg.dsp.view",
  submittalCreate = "engg.dsp.create",
  submittalRecord = "engg.dsp.record",
  drawingPick = "engg.drawing_ref.pick",
  usesView = "engg.use_log.view",
  reportView = "engg.report.view",
  settingsEdit = "engg.settings.edit";
// The types of the papers in the approval engine.
export const issueType = "ENGG_DRAWING_IFC",
  transmittalType = "ENGG_TRANSMITTAL",
  queryIssueType = "ENGG_RFI_ISSUE",
  queryCloseType = "ENGG_RFI_CLOSE",
  withdrawalType = "ENGG_WITHDRAWAL",
  // Not a paper of the engine: the Project Manager gives an approved revision to
  // the project or to some of its work.
  releaseType = "ENGG_RELEASE";
export const enggTypes = [
  issueType,
  transmittalType,
  queryIssueType,
  queryCloseType,
  withdrawalType,
];
// What each paper asks for.
export const paperNames = {
  [issueType]: "Issue for construction",
  [transmittalType]: "Transmittal",
  [queryIssueType]: "Technical query",
  [queryCloseType]: "Closing of a technical query",
  [withdrawalType]: "Withdrawal of a revision",
  [releaseType]: "Release to site",
};
// Who sends a paper back says at least this much.
export const leastRemark = 10;
export const approvalsPath = "/engg/approvals";
export const settingsPath = "/engg/settings",
  usesPath = "/engg/uses",
  // One revision with its file: the codes on the papers open it.
  filePath = "/engg/file";

export const disciplines = {
  STR: "Structure",
  ARC: "Architecture",
  MEP: "Electrical and plumbing",
  CIV: "Civil",
  GEN: "General",
};
// What a revision was issued for.
export const statusCodes = {
  IFR: "Issued for review",
  IFA: "Issued for approval",
  IFC: "Issued for construction",
  AB: "As-built",
};
export const responses = {
  A: "Approved",
  B: "Approved with comments",
  C: "Revise and resubmit",
  D: "Rejected",
};
export const passes = (code) => code === "A" || code === "B";
export const priorities = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};
// Why a drawing may not be used.
export const refusals = {
  SUPERSEDED: "Superseded",
  NOT_IFC: "Not issued for construction",
  NOT_ISSUED: "Not released to the site",
  WITHDRAWN: "Withdrawn",
  OTHER_PROJECT: "Drawing of another project",
};
// The way of a design submittal, in order.
export const submittalStages = {
  FROM_DESIGNER: "From designer",
  OUR_CHECK: "Our design check",
  PROOF_CHECK: "Proof check (vetting)",
  VETTED: "Vetting approved",
  WITH_CLIENT: "With client",
  CLIENT_APPROVED: "Client approved",
  IFC: "Issued for construction",
};
// The stages that have a number of days. The setting engg.dsp_sla_days holds them.
export const slaStages = Object.fromEntries(
  ["OUR_CHECK", "PROOF_CHECK", "WITH_CLIENT"].map((k) => [k, submittalStages[k]]),
);
// Who has a submittal while it stands at a stage.
export const holders = {
  CLIENT: ["WITH_CLIENT"],
  PROOF: ["PROOF_CHECK"],
  DESIGNER: ["FROM_DESIGNER"],
  OURS: ["OUR_CHECK", "VETTED", "CLIENT_APPROVED"],
};
export const submittalsPath = "/engg/design-submittals";
// The options of the settings page. `standard` is the value before anyone
// changes it. The projects and the company keep their own in engg_options.
export const enggOptions = [
  {
    key: "engg.opt.block_superseded",
    label: "Block old drawings",
    help: "A record that names a drawing is refused when the revision is superseded, not issued for construction, not released or withdrawn.",
    unit: "SWITCH",
    standard: true,
  },
  {
    key: "engg.opt.client_approval_before_ifc",
    label: "Client approval first",
    help: "A revision is issued for construction only after the answer A or B of the client or the consultant is recorded.",
    unit: "SWITCH",
    standard: false,
  },
  {
    key: "engg.opt.reflag_on_new_revision",
    label: "Mark older records",
    help: "Open records that name the old revision are marked, and the person who made them is told.",
    unit: "SWITCH",
    standard: true,
  },
  {
    key: "engg.opt.design_submittals",
    label: "Design submittals (EPC)",
    help: "For work where the design is ours: every step from the designer to the approval of the client is followed, with dates and comments.",
    unit: "SWITCH",
    standard: false,
  },
  {
    key: "engg.opt.proof_check",
    label: "Proof check of designs",
    help: "A design submittal goes to the proof consultant before it goes to the client.",
    unit: "SWITCH",
    standard: true,
    // Without design submittals there is nothing to check.
    needs: "engg.opt.design_submittals",
  },
  {
    key: "engg.opt.pm_release",
    label: "Project Manager releases",
    help: "Engineers see an approved revision only after the Project Manager releases it. Until then the old revision stays in use.",
    unit: "SWITCH",
    standard: true,
  },
  {
    key: "engg.copy_ack_hours",
    label: "Time to confirm a copy",
    help: "A controlled copy that is not acknowledged in this time shows as late.",
    unit: "HOURS",
    standard: 24,
  },
  {
    key: "engg.tq_sla_days",
    label: "Days to answer a query",
    help: "Days that the designer has for the answer, by priority.",
    unit: "DAYS_BY_PRIORITY",
    standard: { CRITICAL: 2, HIGH: 5, MEDIUM: 7, LOW: 14 },
  },
  {
    key: "engg.dsp_sla_days",
    label: "Days for a design stage",
    help: "Days that a design submittal may stay at each stage. A new value counts from the next stage that starts.",
    unit: "DAYS_BY_STAGE",
    standard: { OUR_CHECK: 2, PROOF_CHECK: 7, WITH_CLIENT: 14 },
  },
];
// The options that hold one number of days for each of these.
export const dayParts = {
  DAYS_BY_PRIORITY: priorities,
  DAYS_BY_STAGE: slaStages,
};
export const optionKey = (name) => "engg." + name;
