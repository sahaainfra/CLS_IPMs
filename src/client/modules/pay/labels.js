import { say } from "../../../shared/words/say.js";
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Balance: "Balance|remaining",
};
export const payText = (language) => (key) => say(language, keys[key] ?? key);
