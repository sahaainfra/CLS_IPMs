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
    "GST tax codes",
    ["code", "rate", "effective", "until", "cess"],
  ],
  [
    "hsn-sac",
    "/admin/master-data/common/hsn-sac",
    "HSN/SAC Codes",
    ["code", "name", "gst", "effective", "until"],
  ],
  [
    "items",
    "/admin/items",
    "Item Master",
    [
      "name",
      "category",
      "unit",
      "hsn",
      "gst",
      "stockUnit",
      "otherUnits",
      "shelfLife",
      "scrapItem",
    ],
  ],
];
export const pages = definitions.map(([key, path, label, fields]) => ({
  key,
  path,
  label,
  fields,
  permission: key === "duplicates" ? governance : mdmView,
}));
export const pageFor = (key) => registers.find((page) => page.key === key);
export const filters = {
  inUse: ["items", "Items in use"],
  requests: ["change-requests", "New item requests"],
  duplicates: ["duplicates", "Duplicates to merge"],
  missingTax: ["items", "Missing HSN or GST"],
};
export const recordLink = (key, project, id) =>
  pageFor(key).path + "?" + new URLSearchParams({ project, id });

export const catalog = [
  {
    key: "categories",
    path: "/admin/items/categories",
    label: "Item Categories & Attribute Templates",
    permission: mdmView,
    fields: [
      "code",
      "name",
      "category",
      "steward",
      "unit",
      "hsn",
      "gst",
      "template",
      "allowedTypes",
      "gl",
    ],
  },
  {
    key: "migration",
    path: "/admin/items/migration",
    label: "Item Migration",
    permission: "mdm.item.migrate",
    fields: ["code", "name", "category", "unit", "hsn", "gst", "source"],
  },
  {
    key: "rates",
    path: "/admin/rate-library",
    label: "Resource Rate Library",
    permission: "mdm.analyse.view",
    fields: ["code", "name", "unit", "price", "effective", "source"],
  },
  {
    key: "partners",
    path: "/admin/partners",
    label: "Business Partners",
    permission: "mdm.partner.edit",
    fields: ["code", "name", "kind", "city", "phone", "gstin", "tds"],
  },
  {
    key: "approvals",
    path: "/admin/partners/approvals",
    label: "Partner Approvals & Bank Changes",
    permission: "mdm.partner.queue",
    fields: ["partner", "bank", "lastFour", "reason"],
  },
];
export const taxPages = ["gst-rates", "hsn-sac", "states"];
export const registers = [
  ...pages,
  ...catalog,
  {
    key: "states",
    label: "States and places of supply",
    path: "/admin/master-data/common/states",
    permission: mdmView,
    fields: ["code", "name", "gstState", "site"],
  },
];
export const itemTypes = [
  "Material",
  "Consumable",
  "Spare",
  "Tool",
  "Returnable",
  "Labour",
  "Equipment",
  "Service",
  "Subcontract",
  "Work item",
  "Composite",
];
export const partnerKinds = [
  "Supplier",
  "Subcontractor",
  "Consultant",
  "Customer",
];
export const optionalField = (key, k) =>
  [
    "gstin",
    "phone",
    "tds",
    "template",
    "until",
    "cess",
    "gl",
    "allowedTypes",
    "site",
  ].includes(k) ||
  (key === "hsn-sac" && k === "effective") ||
  (key === "items" &&
    ["stockUnit", "otherUnits", "shelfLife", "scrapItem"].includes(k)) ||
  (["items", "categories", "migration"].includes(key) &&
    ["hsn", "gst"].includes(k));
export const aliases = [
  ["items", "/admin/items/item", "Item"],
  ["partners", "/admin/partners/partner", "Partner 360"],
  ["partners", "/admin/partners/new", "Partner Registration"],
  ["items", "/admin/items/new", "New item"],
];
