import { createContext, useContext } from "react";
import { say, texts } from "../../../shared/words/say.js";
import planning from "../../../shared/words/text/plan.json" with { type: "json" };

const meanings = {
  Open: "Open|button",
  OPEN: "Open|status",
  Loading: "Loading|page",
  Record: "Record|noun",
  Balance: "Balance|remaining",
  Day: "Day|count",
  day: "day|count",
};
const amount = /-?\d[\d,]*(?:\.\d+)?/g;
const templates = Object.keys(planning)
  .filter((key) => key.includes("{first}"))
  .map((key) => ({
    key,
    pattern: new RegExp(
      "^" +
        key
          .split(/\{(?:first|second)\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("(.+)") +
        "$",
    ),
  }));
function phrase(language, text) {
  const key = meanings[text] ?? text;
  if (texts.has(key)) return say(language, key);
  const numbers = text.match(amount);
  if (numbers) {
    let i = 0;
    const counted = text.replace(amount, () => (i++ ? "{total}" : "{count}"));
    if (texts.has(counted))
      return say(language, counted, { count: numbers[0], total: numbers[1] });
    if (counted === "{count} day")
      return say(language, "{count} days", { count: numbers[0] });
  }
  for (const template of templates) {
    const parts = template.pattern.exec(text);
    if (parts)
      return say(language, template.key, { first: parts[1], second: parts[2] });
  }
  return text;
}
export const planText = (language) => (text) => {
  if (typeof text !== "string") return text;
  if (language === "en") return text.split("|")[0];
  const full = phrase(language, text);
  if (full !== text) return full;
  return text
    .split(/(\s*·\s*|: |, )/)
    .map((part, i) => (i % 2 ? part : phrase(language, part)))
    .join("");
};
export const stateText = (t, state) =>
  t(state === "Open" ? "Open|status" : state);
export const PlanText = createContext(planText("en"));
export const usePlanText = () => useContext(PlanText);
