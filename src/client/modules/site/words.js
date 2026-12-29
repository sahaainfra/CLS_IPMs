import { sentences } from "../../../shared/words/sentences.js";
import site from "../../../shared/words/text/site.json" with { type: "json" };
import { procText } from "../proc/words.js";
import siteMeasure from "../../../shared/words/text/siteMeasure.json" with { type: "json" };
import siteDpr from "../../../shared/words/text/siteDpr.json" with { type: "json" };
const sentence = sentences({ ...site, ...siteMeasure, ...siteDpr });
export const siteText = (lang) => {
  const common = procText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
