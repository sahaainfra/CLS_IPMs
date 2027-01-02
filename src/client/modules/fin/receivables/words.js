import "../../../../shared/words/receivables.js";
import { sentences } from "../../../../shared/words/sentences.js";
import words from "../../../../shared/words/text/receivables.json" with { type: "json" };
import { invoiceText } from "../../bill/invoiceWords.js";
const sentence = sentences(words);
export const arText = (lang) => {
  const common = invoiceText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
