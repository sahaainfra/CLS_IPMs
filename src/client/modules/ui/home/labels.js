import { say } from "../../../../shared/words/say.js";
const keys = {
  Record: "Record|noun",
  Loading: "Loading|page",
  "ui.home.needsYou": "Needs you",
  "ui.home.lateItems": "Late items",
  "ui.home.photosToCheck": "Photos to check",
  "ui.home.spendThisMonth": "Spend this month",
  "ui.home.chart": "Work by project",
  unavailable: "Home unavailable",
  open: "Open|status",
  late: "Late",
  Open: "Open|status",
};
export const homeText = (language) => (key) =>
  say(language, Object.hasOwn(keys, key) ? keys[key] : key);
