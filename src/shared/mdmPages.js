export const mdmView = "mdm.record.view";
export const governance = "mdm.governance.view";
export const categories = [
  "Civil materials",
  "Electrical",
  "Plumbing",
  "Plant spares",
];
/** @type {Array<[string, string, string, string[]]>} */
const definitions = [
  [
    "change-requests",
    "/admin/master-data/change-requests",
    "Master Change Requests",
    ["name", "reason", "due"],
  ],
  [
    "duplicates",
    "/admin/master-data/duplicates",
    "Duplicate Candidates",
    ["code", "duplicate", "due"],
  ],
  [
    "uom",
    "/admin/master-data/common/uom",
    "Units of Measure",
    ["code", "name"],
  ],
  [
    "gst-rates",
    "/admin/master-data/common/gst-rates",
    "GST Rates",
    ["code", "rate", "effective"],
  ],
  [
    "hsn-sac",
    "/admin/master-data/common/hsn-sac",
    "HSN/SAC Codes",
    ["code", "name", "gst"],
  ],
  [
    "items",
    "/admin/items",
    "Item Master",
    ["name", "category", "unit", "hsn", "gst"],
  ],
];
export const pages = definitions.map(([key, path, label, fields]) => ({
  key,
  path,
  label,
  fields,
  permission: key === "duplicates" ? governance : mdmView,
}));
export const pageFor = (key) => pages.find((page) => page.key === key);
export const filters = {
  inUse: ["items", "Items in use"],
  requests: ["change-requests", "New item requests"],
  duplicates: ["duplicates", "Duplicates to merge"],
  missingTax: ["items", "Missing HSN or GST"],
};
export const recordLink = (key, project, id) =>
  pageFor(key).path + "?" + new URLSearchParams({ project, id });
