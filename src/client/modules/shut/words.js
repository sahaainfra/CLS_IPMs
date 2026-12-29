import { sentences } from "../../../shared/words/sentences.js";
import dictionary from "../../../shared/words/text/shut.json" with { type: "json" };
import { storesText } from "../inv/words.js";
const sentence = sentences(dictionary);
export const shutText = (lang) => {
  const common = storesText(lang);
  return (key) =>
    typeof key !== "string" || lang === "en"
      ? key
      : (sentence(lang, key) ?? common(key));
};
