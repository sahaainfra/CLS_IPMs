import { procText, quantity } from "../proc/words.js";
import { sentences } from "../../../shared/words/sentences.js";
import dictionary from "../../../shared/words/text/subcontracts.json" with { type: "json" };
export { quantity };
export const percent = (bp) => bp / 100 + " %";
const sentence = sentences(dictionary);
export const subText = (lang) => {
  const common = procText(lang);
  return (key) =>
    lang === "en"
      ? key
      : (sentence(lang, key === "Certified" ? "Certified|client" : key) ??
        common(key));
};
