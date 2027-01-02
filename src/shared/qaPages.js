// The pages of the Quality menu that are built. The server leaves out every
// other entry, so that no link opens an empty page. Each prompt sets its own
// line to true together with its page in src/client/modules/qa/index.js.
export const qaPages = {
  // ERP-101
  "/qa/settings": true,
  // ERP-102
  "/qa/home": false,
  // ERP-103, ERP-104
  "/qa/inspection-requests": true,
  "/qa/inspection-requests/new": true,
  "/qa/inspection-requests/inspect": true,
  // ERP-105
  "/qa/pour-cards": true,
  "/qa/hold-points": true,
  // ERP-106
  "/qa/portal": true,
  // ERP-107
  "/qa/ncrs": true,
  // ERP-108
  "/qa/test-tracker": true,
  // ERP-109
  "/qa/external-samples": true,
  "/qa/contract-rules": true,
  "/qa/tpqa": true,
  "/qa/method-statements": true,
  // ERP-110
  "/qa/checklists": true,
  // ERP-111
  "/qa/curing": true,
  "/qa/element-files": true,
  "/qa/lookahead": true,
  "/qa/audits": true,
  // ERP-112
  "/qa/approvals": false,
  // ERP-113
  "/qa/reports": false,
};
export const qaPageBuilt = (path) =>
  !path.startsWith("/qa/") || qaPages[path] === true;
