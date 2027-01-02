import "../../../../../shared/words/billBoq.js";
import { sentences } from "../../../../../shared/words/sentences.js";
import boq from "../../../../../shared/words/text/billBoq.json" with { type: "json" };
import { variationText } from "../../deviationWords.js";
const sentence = sentences(boq);
export const boqText = (lang) => {
  const common = variationText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
