// The pages of the Site work menu that are built. The server leaves out every
// other entry, so that no link opens an empty page. Each prompt sets its own
// line to true together with its page in src/client/modules/site/index.js.
export const sitePages = {
  // ERP-090
  "/site/settings": true,
  // ERP-091
  "/site/work": false,
  // ERP-092
  "/site/desk": true,
  "/site/planning": true,
  "/site/quantities": true,
  // ERP-093
  "/site/requisitions": true,
  // ERP-094
  "/site/labour": true,
  // ERP-095
  "/site/measure": true,
  // ERP-096
  "/site/hindrances": true,
  // ERP-097
  "/site/dprs": true,
  // ERP-098
  "/site/approvals": true,
  // ERP-394
  "/site/productivity": true,
  // ERP-099
  "/site/reports": false,
};
export const sitePageBuilt = (path) =>
  !path.startsWith("/site/") || sitePages[path] === true;
