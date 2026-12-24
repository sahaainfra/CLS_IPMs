import { createContext, useContext } from "react";
import { planLabels } from "../../../shared/i18n/locales/te/plan";
import { words } from "../updates/labels";

// Number groups such as "9 days late" share one entry, "# days late".
const amount = /-?\d[\d,]*(?:\.\d+)?/g;
// Sentences around a name or date use * in the entry and $1, $2 in Telugu.
const sentences = Object.keys(planLabels)
  .filter((key) => key.includes("*"))
  .map((key) => ({
    pattern: RegExp(
      "^" +
        key
          .replace(/[.?+^${}()|[\]\\]/g, "\\$&")
          .replaceAll("*", "(.+)")
          .replaceAll("#", "([\\d,.]+)") +
        "$",
    ),
    value: planLabels[key],
  }));
function phrase(text) {
  if (planLabels[text]) return planLabels[text];
  const numbers = text.match(amount);
  const counted = numbers && planLabels[text.replace(amount, "#")];
  if (counted) return counted.replace(/#/g, () => numbers.shift() ?? "");
  for (const { pattern, value } of sentences) {
    const parts = text.match(pattern);
    if (parts) return value.replace(/\$(\d)/g, (_, i) => phrase(parts[i]));
  }
  return words("te")(text);
}
// A joined line is translated piece by piece. Codes, names and dates stay as
// they were entered.
const telugu = (text) =>
  typeof text !== "string"
    ? text
    : planLabels[text] ||
      text
        .split(/(\s*·\s*|: |, )/)
        .map((part, i) => (i % 2 ? part : phrase(part)))
        .join("");
const english = (text) => text;
// "Open" is a button on some rows and a status on others.
export const stateText = (t, state) =>
  t === telugu && state === "Open" ? t("OPEN") : t(state);
export const planText = (language) => (language === "te" ? telugu : english);
export const PlanText = createContext(english);
export const usePlanText = () => useContext(PlanText);
