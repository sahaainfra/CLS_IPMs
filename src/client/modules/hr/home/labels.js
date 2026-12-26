import { say } from "../../../../shared/words/say.js";
const keys = {
  Open: "Open|status",
  Loading: "Loading|page",
  Day: "Day|count",
  Balance: "Balance|remaining",
};
export const hrText =
  (language) =>
  (key, values = {}) =>
    say(language, keys[key] ?? key, values);
