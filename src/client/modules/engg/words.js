import { priorities } from "../../../shared/engg.js";
import { say } from "../../../shared/words/say.js";
import { sentences } from "../../../shared/words/sentences.js";
import engg from "../../../shared/words/text/engg.json" with { type: "json" };
import register from "../../../shared/words/text/enggRegister.json" with { type: "json" };
import movement from "../../../shared/words/text/enggMovement.json" with { type: "json" };
import design from "../../../shared/words/text/enggDesign.json" with { type: "json" };
import approvals from "../../../shared/words/text/enggApprovals.json" with { type: "json" };
import { procText } from "../proc/words.js";
const sentence = sentences({ ...engg, ...register, ...movement, ...design, ...approvals });
// Words that mean something else on other pages: a wheel, "with".
const meanings = Object.fromEntries(
  ["Cycle", "With", "Since", "Release"].map((k) => [
    k,
    k + "|design",
  ]),
);
export const enggText = (lang) => {
  const common = procText(lang);
  const t = (key) => {
    if (lang === "en") return key;
    // The priority of a query. The long word speaks of the critical path.
    if (key === priorities.CRITICAL) return say(lang, key, {}, { short: true });
    return sentence(lang, meanings[key] ?? key) ?? common(key);
  };
  // For a tile or a badge: the short word where the list has one.
  t.short = (key) => (lang === "en" ? key : say(lang, key, {}, { short: true }));
  // A number of days: one day, two days.
  t.count = (key, count) => {
    const text = say(lang, key, { count });
    return lang === "en" && count === 1 ? text.replace("1 days", "1 day") : text;
  };
  return t;
};
