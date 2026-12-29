import { sentences } from "../../../shared/words/sentences.js";
import site from "../../../shared/words/text/site.json" with { type: "json" };
import { procText } from "../proc/words.js";
const sentence = sentences(site);
export const siteText = (lang) => {
  const common = procText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
