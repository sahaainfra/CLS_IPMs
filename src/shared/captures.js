// Entity types are stable even if a page label changes.
export const captures = [
  ["grn", "GRN", "inventory", "inv.receipt.create"],
  ["invoice", "INVOICE", "procurement", "fin.invoice.create"],
  ["identity", "ID_PROOF", "hr", "hr.employee.view"],
  ["gate", "GATE", "safety", "ui.safety.view"],
  ["inspection", "INSPECTION", "quality", "ui.quality.view"],
  ["progress", "PROGRESS", "site", "site.dpr.create"],
  ["progress", "INCIDENT", "site", "ui.safety.view"],
].map(([id, purpose, module, permission]) => ({
  id,
  purpose,
  permission,
  entityType: module + "_" + purpose.toLowerCase(),
  route: "/" + module + "/" + id,
  flag: module === "hr" ? "ff.hr.p0701" : "ff.ui.p0307",
}));
