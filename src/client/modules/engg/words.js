import { priorities } from "../../../shared/engg.js";
import { say } from "../../../shared/words/say.js";
import { sentences } from "../../../shared/words/sentences.js";
import engg from "../../../shared/words/text/engg.json" with { type: "json" };
import register from "../../../shared/words/text/enggRegister.json" with { type: "json" };
import movement from "../../../shared/words/text/enggMovement.json" with { type: "json" };
import design from "../../../shared/words/text/enggDesign.json" with { type: "json" };
import { procText } from "../proc/words.js";
const sentence = sentences({ ...engg, ...register, ...movement, ...design });
export const enggText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (lang === "en") return key;
    // The priority of a query. The long word speaks of the critical path.
    if (key === priorities.CRITICAL) return say(lang, key, {}, { short: true });
    return sentence(lang, key) ?? common(key);
  };
};
