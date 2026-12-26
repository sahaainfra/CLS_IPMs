import { say } from "../../../shared/words/say.js";
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Balance: "Balance|remaining",
  Handover: "Handover|client",
};
export const projectText = (lang) => (key) => say(lang, keys[key] ?? key);
export const money = (n) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const stateLabel = (s) =>
  s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
