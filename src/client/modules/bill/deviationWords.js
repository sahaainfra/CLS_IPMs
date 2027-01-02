import "../../../shared/words/billTerms.js";
import { sentences } from "../../../shared/words/sentences.js";
import terms from "../../../shared/words/text/billTerms.json" with { type: "json" };
import { typeText } from "./typeWords.js";
const sentence = sentences(terms);
export const variationText = (lang) => {
  const common = typeText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
