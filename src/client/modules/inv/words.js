import { storesLabels } from "../../../shared/i18n/locales/te/stores";
import { procText, quantity } from "../proc/words";
export { quantity };
// Sentences that carry a figure or a name.
/** @type {[RegExp, string][]} */
const patterns = [
  [
    /^Open (.+)\. Up to (.+) can be accepted \((.+) %\)\.$/,
    "ఇంకా రావాల్సింది $1. $2 వరకు తీసుకోవచ్చు ($3 %).",
  ],
  [/^Needs (.+) and (.+) to approve$/, "$1, $2 ఆమోదించాలి"],
  [/^Needs (.+) to approve$/, "$1 ఆమోదించాలి"],
  [/^(\d+) days old$/, "తయారై $1 రోజులు"],
  [
    /^Received\. PO awaited\. (.+) has been told\.$/,
    "సరుకు తీసుకున్నారు. PO రావాలి. $1కు తెలియజేశాం.",
  ],
  [/^(\d+) lines? on hold now$/, "ఇప్పుడు $1 లైన్లు ఆపి ఉన్నాయి"],
  [
    /^(\d+) lines? (?:is|are) on hold now\. Release them as No test report\?$/,
    "ఇప్పుడు $1 లైన్లు ఆపి ఉన్నాయి. వాటిని టెస్ట్ రిపోర్ట్ లేదు అని విడుదల చేయాలా?",
  ],
  [/^Challan (.+) is received already: (.+)$/, "చలానా $1 ఇప్పటికే వచ్చింది: $2"],
  [
    /^More than the order and its tolerance: (.+)$/,
    "ఆర్డర్, అనుమతించిన తేడా కంటే ఎక్కువ: $1",
  ],
  [/^Another item: the order is for (.+)$/, "వేరే వస్తువు: ఆర్డర్ $1 కోసం"],
  [/^Another supplier: the order is with (.+)$/, "వేరే సరఫరాదారు: ఆర్డర్ $1తో"],
  [/^Another unit: the order is in (.+)$/, "వేరే యూనిట్: ఆర్డర్ $1లో"],
];
export const storesText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (lang !== "te") return key;
    const unit = /^The item's unit is (.+)$/.exec(key);
    if (unit) return "ఈ వస్తువు యూనిట్ " + unit[1];
    const about = /^about (\d+) days at the last 14 days' use$/.exec(key);
    if (about) return "గత 14 రోజుల వాడకంతో సుమారు " + about[1] + " రోజులు";
    for (const [pattern, words] of patterns)
      if (pattern.test(key)) return key.replace(pattern, words);
    return storesLabels[key] ?? common(key);
  };
};
