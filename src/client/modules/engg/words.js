import { sentences } from "../../../shared/words/sentences.js";
import engg from "../../../shared/words/text/engg.json" with { type: "json" };
import register from "../../../shared/words/text/enggRegister.json" with { type: "json" };
import movement from "../../../shared/words/text/enggMovement.json" with { type: "json" };
import design from "../../../shared/words/text/enggDesign.json" with { type: "json" };
import { procText } from "../proc/words.js";
const sentence = sentences({ ...engg, ...register, ...movement, ...design });
export const enggText = (lang) => {
  const common = procText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
