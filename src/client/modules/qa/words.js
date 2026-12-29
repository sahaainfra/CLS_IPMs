import { sentences } from "../../../shared/words/sentences.js";
import qa from "../../../shared/words/text/qa.json" with { type: "json" };
import { siteText } from "../site/words.js";
const sentence = sentences(qa);
export const qaText = (lang) => {
  const common = siteText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
