export const core = [
  ["/core/home", "Company set-up", "settings"],
  ["/admin/company-settings", "Company Settings", "settings"],
  ["/admin/financial-years", "Financial Years", "fy"],
  ["/admin/numbering", "Numbering", "numbering"],
  ["/admin/parameters", "Parameters", "param"],
  ["/admin/holidays", "Holidays", "settings"],
].map(([path, label, key]) => ({
  path,
  label,
  permission: "core." + key + ".view",
  flag: "ff.core.p0103",
}));
export const numberingFeature = { flag: "ff.core.numbering" };
