import "../../../shared/words/billTypes.js";
import { sentences } from "../../../shared/words/sentences.js";
import types from "../../../shared/words/text/billTypes.json" with { type: "json" };
import { raText } from "./raWords.js";
const sentence = sentences(types);
export const typeText = (lang) => {
  const common = raText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
