import { say } from "../../../shared/words/say.js";
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Day: "Day|daylight",
  Balance: "Balance|remaining",
  Tolerance: "Tolerance|measurement",
  Receipt: "Receipt|paper",
};
export const plantText = (language) => (key) => say(language, keys[key] ?? key);
