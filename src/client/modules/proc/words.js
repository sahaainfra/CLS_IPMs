import { sentences } from "../../../shared/words/sentences.js";
import dictionary from "../../../shared/words/text/proc.json" with { type: "json" };
import orderTerms from "../../../shared/words/text/procTerms.json" with { type: "json" };
import { finText } from "../fin/words.js";
export const quantity = (milli, unit) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }) +
  " " +
  unit;
export const monthTitle = (month, lang) =>
  new Date(month + "-01").toLocaleDateString(
    lang === "en" ? "en-GB" : lang === "hi" ? "hi-IN" : "te-IN",
    {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    },
  );

const sentence = sentences({ ...dictionary, ...orderTerms });
const meanings = {
  Open: "Open|button",
  Loading: "Loading|page",
  Day: "Day|count",
  day: "day|count",
  Terms: "Terms|order",
  Tolerance: "Tolerance|measurement",
};
export const procText = (lang) => {
  const common = finText(lang);
  return (key) =>
    lang === "en" ? key : (sentence(lang, meanings[key] ?? key) ?? common(key));
};
