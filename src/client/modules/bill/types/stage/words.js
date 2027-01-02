import "../../../../../shared/words/billStages.js";
import { sentences } from "../../../../../shared/words/sentences.js";
import stages from "../../../../../shared/words/text/billStages.json" with { type: "json" };
import { variationText } from "../../deviationWords.js";
const sentence = sentences(stages);
export const stageText = (lang) => {
  const common = variationText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
