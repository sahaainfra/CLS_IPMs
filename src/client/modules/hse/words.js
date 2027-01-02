import { sentences } from "../../../shared/words/sentences.js";
import hse from "../../../shared/words/text/hse.json" with { type: "json" };
import workers from "../../../shared/words/text/hseWorkers.json" with { type: "json" };
import ppe from "../../../shared/words/text/hsePpe.json" with { type: "json" };
import checks from "../../../shared/words/text/hseChecks.json" with { type: "json" };
import penalties from "../../../shared/words/text/hsePenalties.json" with { type: "json" };
import risk from "../../../shared/words/text/hseRisk.json" with { type: "json" };
import permits from "../../../shared/words/text/hsePermits.json" with { type: "json" };
import incidents from "../../../shared/words/text/hseIncidents.json" with { type: "json" };
import { qaText } from "../qa/words.js";
const sentence = sentences({ ...hse, ...workers, ...ppe, ...checks, ...penalties, ...risk, ...permits, ...incidents });
// A worker who may enter is another word than a quantity that may be taken.
// A critical danger is another word than a critical activity of the plan.
const meanings = { Allowed: "Allowed|gate", Critical: "Critical|severity" };
export const hseText = (lang) => {
  const common = qaText(lang);
  return Object.assign(
    (key) => (lang === "en" ? key : (sentence(lang, meanings[key] ?? key) ?? common(key))),
    { lang },
  );
};
