import { sentences } from "../../../shared/words/sentences.js";
import hse from "../../../shared/words/text/hse.json" with { type: "json" };
import workers from "../../../shared/words/text/hseWorkers.json" with { type: "json" };
import ppe from "../../../shared/words/text/hsePpe.json" with { type: "json" };
import { qaText } from "../qa/words.js";
const sentence = sentences({ ...hse, ...workers, ...ppe });
export const hseText = (lang) => {
  const common = qaText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
