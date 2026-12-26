import { say } from "../../../shared/words/say.js";
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Balance: "Balance|remaining",
};
export const estText = (language) => (key) => say(language, keys[key] ?? key);
export const money = (n) =>
  "₹" +
  (n >= 1e9
    ? (n / 1e9).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " Cr"
    : (n / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }));

export const rateTabs = {
  materials: "Materials with GST",
  machines: "Machine rates",
  plant: "Plant cost for 1 m³",
  labour: "Labour",
};
