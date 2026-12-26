import { say } from "../../../../shared/words/say.js";
const keys = {
  Open: "Open|button",
  open: "Open|status",
  record: "Record|noun",
  Loading: "Loading|page",
};
export const setupText = (language) => (key) => say(language, keys[key] ?? key);
