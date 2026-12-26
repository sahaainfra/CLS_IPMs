import { say, texts } from "../../../shared/words/say.js";
import { sentences } from "../../../shared/words/sentences.js";
import dictionary from "../../../shared/words/text/inv.json" with { type: "json" };
import { procText, quantity } from "../proc/words.js";
export { quantity };
const sentence = sentences(dictionary);
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Balance: "Balance|remaining",
  Receipt: "Receipt|paper",
  Handover: "Handover|team",
  Day: "Day|count",
  day: "day|count",
  Record: "Record|button",
};
export const storesText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (typeof key !== "string" || lang === "en") return key;
    if (keys[key] || texts.has(key)) return say(lang, keys[key] ?? key);
    const days = /^(\d+) days?$/.exec(key);
    if (days) return say(lang, "{count} days", { count: days[1] });
    const compared =
      /^(.+?) · Quantity not compared: the budget is in (.+)$/.exec(key);
    if (compared)
      return say(
        lang,
        "{label} · Quantity not compared: the budget is in {unit}",
        { label: common(compared[1]), unit: compared[2] },
      );
    return sentence(lang, key) ?? common(key);
  };
};
