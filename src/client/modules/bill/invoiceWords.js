import "../../../shared/words/billTerms.js";
import "../../../shared/words/billInvoice.js";
import { sentences } from "../../../shared/words/sentences.js";
import words from "../../../shared/words/text/billInvoice.json" with { type: "json" };
import { certText } from "./certWords.js";
const sentence = sentences(words);
export const invoiceText = (lang) => {
  const common = certText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
