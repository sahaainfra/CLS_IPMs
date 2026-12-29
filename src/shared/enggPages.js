// The pages of the Drawings menu that are built. The server leaves out every
// other entry, so that no link opens an empty page. Each prompt sets its own
// line to true together with its page in src/client/modules/engg/index.js.
export const enggPages = {
  // ERP-081
  "/engg/settings": true,
  // ERP-082
  "/engg/home": false,
  // ERP-083
  "/engg/drawings": true,
  "/engg/drawing": true,
  "/engg/site": true,
  // ERP-084
  "/engg/uses": true,
  "/engg/file": true,
  // ERP-085
  "/engg/transmittals": true,
  "/engg/transmittal": true,
  "/engg/copy": true,
  "/engg/rfis": true,
  "/engg/rfi": true,
  "/engg/rfi-raise": true,
  // ERP-086
  "/engg/design-submittals": true,
  // ERP-087
  "/engg/approvals": false,
  // ERP-088
  "/engg/reports": false,
};
export const pageBuilt = (path) =>
  !path.startsWith("/engg/") || enggPages[path] === true;
