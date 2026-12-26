import { say } from "../../../shared/words/say.js";
const english = {
  account: "New account",
  role: "Role",
  module: "Module access",
  posting: "Site posting",
  temporary: "Temporary access",
  device: "Device",
  password: "Password reset",
  factor: "Factor reset",
  removal: "Removal",
  limit: "Approval limit",
  transfer: "Transfer",
  monthly: "Monthly",
  weekly: "Weekly",
  daily: "Daily",
  mis: "MIS",
  manual: "On demand",
  OPS_RESTORE: "Restore",
  OPS_DOWNLOAD: "Download",
  weekly_day: "Weekday (0 is Sunday)",
  Day: "Day|count",
  Failed: "Failed|check",
  Open: "Open|button",
  Loading: "Loading|page",
};
export const translate = (lang) => (k) =>
  say(lang, english[k] ?? String(k).replaceAll("_", " "));
