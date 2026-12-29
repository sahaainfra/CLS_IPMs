import { sentences } from "../../../shared/words/sentences.js";
import qa from "../../../shared/words/text/qa.json" with { type: "json" };
import rfi from "../../../shared/words/text/qaRfi.json" with { type: "json" };
import { siteText } from "../site/words.js";
const sentence = sentences({ ...qa, ...rfi });
export const qaText = (lang) => {
  const common = siteText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
