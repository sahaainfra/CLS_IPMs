import "../../../shared/words/billCert.js";
import { sentences } from "../../../shared/words/sentences.js";
import cert from "../../../shared/words/text/billCert.json" with { type: "json" };
import { raText } from "./raWords.js";
const sentence = sentences(cert);
// Words that mean something else on other pages: a certification of staff, a slip of paper.
const own = new Set(Object.keys(cert).filter((k) => k.endsWith("|cert")).map((k) => k.slice(0, -5)));
export const certText = (lang) => {
  const common = raText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, own.has(key) ? key + "|cert" : key) ?? common(key)));
};
