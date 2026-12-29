import { ohpPath } from "../../../shared/ohp.js";
export const analysisPath = "/admin/rate-analyses";
export const recordPath = analysisPath + "/analysis";
export const impactPath = analysisPath + "/impact";
export const libraryPath = "/admin/rate-library";
export const schedulePath = "/admin/schedule-of-rates";
export const rateTabs = [
  [libraryPath, "Rate library"],
  [schedulePath, "Schedule of rates"],
  // Shown as soon as the page of ERP-365 is there.
  ["/bd/settings/overheads-profit", "Overheads and profit"],
  [analysisPath, "Rate analyses"],
  [impactPath, "Impact"],
  [ohpPath, "Overheads and profit"],
];
