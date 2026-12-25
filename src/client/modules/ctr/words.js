import { subcontractLabels } from "../../../shared/i18n/locales/te/subcontracts";
import { procText, quantity } from "../proc/words";
export { quantity };
export const percent = (bp) => bp / 100 + " %";
// Sentences that carry a name.
/** @type {[RegExp, string][]} */
const patterns = [
  [/^Use a file with 1 to (\d+) rows$/, "1 నుంచి $1 వరుసల ఫైల్ వాడండి"],
  [/^(.+) is not in the budget in force$/, "$1 అమలులో ఉన్న బడ్జెట్‌లో లేదు"],
  [/^Lower deduction certificate (.+)$/, "తక్కువ TDS సర్టిఫికెట్ $1"],
];
export const subText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (lang !== "te") return key;
    for (const [pattern, words] of patterns)
      if (pattern.test(key)) return key.replace(pattern, words);
    return subcontractLabels[key] ?? common(key);
  };
};
