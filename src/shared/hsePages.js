// The pages of the Safety menu that are built. The server leaves out every other
// entry, so that no link opens an empty page. Each prompt sets its own line to
// true together with its page in src/client/modules/hse/index.js.
export const hsePages = {
  // ERP-115
  "/hse/settings": true,
  // ERP-116
  "/hse/home": false,
  // ERP-117
  "/hse/plans": true,
  "/hse/hira": true,
  "/hse/jsa": true,
  "/hse/permit-needs": true,
  // ERP-118
  "/hse/permits": true,
  "/hse/permit-request": true,
  "/hse/permit-board": true,
  "/hse/permit-approvals": true,
  // ERP-119
  "/hse/workers": true,
  "/hse/gate": true,
  "/hse/induction": true,
  "/hse/toolbox": true,
  "/hse/labour-documents": true,
  // ERP-120
  "/hse/ppe-issue": true,
  "/hse/ppe-register": true,
  // ERP-121
  "/hse/observations": true,
  "/hse/inspection-schedules": true,
  "/hse/scaffolds": true,
  "/hse/equipment": true,
  "/hse/checklist-settings": true,
  // ERP-122
  "/hse/penalties": true,
  "/hse/penalty-schedule": true,
  "/hse/client-penalties": true,
  // ERP-123
  "/hse/incident-report": true,
  "/hse/incidents": true,
  // ERP-124
  "/hse/portal": false,
  "/hse/client-inspections": false,
  // ERP-125
  "/hse/welfare": false,
  // ERP-126
  "/hse/rounds": false,
  "/hse/safety-score": false,
  // ERP-127
  "/hse/approvals": false,
  // ERP-128
  "/hse/reports": false,
};
/** @param {string} path */
export const hsePageBuilt = (path) =>
  !path.startsWith("/hse/") || hsePages[path] === true;
