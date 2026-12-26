import {say,texts} from "../../../shared/words/say.js";
import { storesLabels } from "../../../shared/i18n/locales/te/stores";
import { procText, quantity } from "../proc/words";
export { quantity };
// Sentences that carry a figure or a name.
/** @type {[RegExp, string][]} */
const patterns = [
  [/^1 item is not counted$/, "1 వస్తువు లెక్కించలేదు"],
  [/^(\d+) items are not counted$/, "$1 వస్తువులు లెక్కించలేదు"],
  [/^(.+) is in (CNT-\d+) already$/, "$1 ఇప్పటికే $2లో ఉంది"],
  [/^Only (.+) can be written off$/, "$1 మాత్రమే రైట్ ఆఫ్ చేయవచ్చు"],
  [/^Only (.+) of (.+) can be scrap$/, "$2లో $1 మాత్రమే స్క్రాప్ కావచ్చు"],
  [
    /^Open (.+)\. Up to (.+) can be accepted \((.+) %\)\.$/,
    "ఇంకా రావాల్సింది $1. $2 వరకు తీసుకోవచ్చు ($3 %).",
  ],
  [/^Needs (.+) and (.+) to approve$/, "$1, $2 ఆమోదించాలి"],
  [/^Needs (.+) to approve$/, "$1 ఆమోదించాలి"],
  [
    /^(.+) · Quantity not compared: the budget is in (.+)$/,
    "$1 · పరిమాణం పోల్చలేదు: బడ్జెట్ $2లో ఉంది",
  ],
  [
    /^More than the (.+) plan: (.+) planned, (.+) asked$/,
    "$1 ప్రణాళిక కంటే ఎక్కువ: ప్రణాళిక $2, అడిగినది $3",
  ],
  [/^In the (.+) plan$/, "$1 ప్రణాళికలో ఉంది"],
  [/^Not in the (.+) plan$/, "$1 ప్రణాళికలో లేదు"],
  [/^No approved plan for (.+)$/, "$1కు ఆమోదించిన ప్రణాళిక లేదు"],
  [
    /^(.+): only (.+) is free\. In stock (.+), on hold (.+), reserved (.+)$/,
    "$1: $2 మాత్రమే ఖాళీగా ఉంది. స్టాక్ $3, ఆపినది $4, కేటాయించినది $5",
  ],
  [/^(.+): only (.+) is left to allocate$/, "$1: ఇంకా $2 మాత్రమే కేటాయించాలి"],
  [/^Waiting for acknowledgement (\d+) hours?$/, "అందినట్టు ఒప్పుకోవాలి: $1 గంటలు"],
  [/^Overdue (\d+) days?$/, "$1 రోజులు ఆలస్యం"],
  [/^(.+): only (.+) can come back$/, "$1: $2 మాత్రమే తిరిగి రావచ్చు"],
  [/^(.+): only (.+) is allocated on (.+)$/, "$1: $3లో $2 మాత్రమే కేటాయించారు"],
  [
    /^(.+) from week (\d+) is past (\d+) days: ask Quality to test or write it off$/,
    "$2వ వారం $1కు $3 రోజులు దాటాయి: క్వాలిటీతో పరీక్ష చేయించండి లేదా రైట్ ఆఫ్ చేయండి",
  ],
  [/^The meter was at (.+) already$/, "మీటర్ ఇప్పటికే $1 దగ్గర ఉంది"],
  [/^Enter the day it comes back: (.+)$/, "తిరిగి వచ్చే తేదీ రాయండి: $1"],
  [/^(.+) · (.+), litres not compared$/, "$1 · $2, లీటర్లు పోల్చలేదు"],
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
  [
    /^(.+): good, damaged and short together must be (.+)$/,
    "$1: మంచిది, పాడైనది, తగ్గినది కలిపి $2 ఉండాలి",
  ],
  [/^(.+): say what is damaged or short$/, "$1: ఏది పాడైందో, తగ్గిందో చెప్పండి"],
  [/^Not more than (.+) is approved$/, "$1 కంటే ఎక్కువ ఆమోదం లేదు"],
  [
    /^Enter the e-way bill number: the value is (.+) or more$/,
    "ఈ-వే బిల్లు నంబర్ రాయండి: విలువ $1 లేదా ఎక్కువ",
  ],
  [
    /^(.+) is not an approved (?:service|hire) order of (.+)$/,
    "$1 $2లో ఆమోదించిన ఆర్డర్ కాదు",
  ],
  [
    /^Finance has not set the GST registration of (.+)$/,
    "$1 GST రిజిస్ట్రేషన్‌ను ఫైనాన్స్ పెట్టలేదు",
  ],
  [/^(.+) has no GST rate in force$/, "$1కు అమలులో GST రేటు లేదు"],
  [/^(.+): only (.+) is out$/, "$1: $2 మాత్రమే బయట ఉంది"],
  [/^1 day$/, "1 రోజు"],
  [/^(\d+) days$/, "$1 రోజులు"],
  [/^(\d+) items$/, "$1 వస్తువులు"],
  [/^(\d+) photos$/, "$1 ఫోటోలు"],
  [/^about (\d+) days$/, "సుమారు $1 రోజులు"],
  [
    /^On purchase plan (\S+), order by (.+)$/,
    "కొనుగోలు ప్రణాళిక $1లో ఉంది, $2 లోపు ఆర్డర్ చేయాలి",
  ],
  [/^On purchase plan (\S+)$/, "కొనుగోలు ప్రణాళిక $1లో ఉంది"],
  [/^(\d+) days without stock$/, "$1 రోజులు స్టాక్ ఉండదు"],
  [/^(\d+) lead days$/, "సరుకు రావడానికి $1 రోజులు"],
  [/^Already asked: draft (\S+) with (.+)$/, "ఇప్పటికే అడిగారు: డ్రాఫ్ట్ $1, $2 దగ్గర"],
  [/^Asked: draft (\S+) with (.+)$/, "అడిగారు: డ్రాఫ్ట్ $1, $2 దగ్గర"],
  [
    /^Procurement buys this in (.+)\. Ask with a purchase indent$/,
    "కొనుగోలు విభాగం దీన్ని $1లో కొంటుంది. ఇండెంట్‌తో అడగండి",
  ],
  [/^(.+) is in (MRC-\d+) already$/, "$1 ఇప్పటికే $2లో ఉంది"],
  [/^(.+) has no stock here until (.+)$/, "$2 వరకు ఇక్కడ $1 స్టాక్ లేదు"],
  [/^(.+): only (.+) is free$/, "$1: $2 మాత్రమే ఖాళీగా ఉంది"],
];
export const storesText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (texts.has(key)) return say(lang,key);
    if (lang !== "te") return key;
    const unit = /^The item's unit is (.+)$/.exec(key);
    if (unit) return "ఈ వస్తువు యూనిట్ " + unit[1];
    const about = /^about (\d+) days at the last 14 days' use$/.exec(key);
    if (about) return "గత 14 రోజుల వాడకంతో సుమారు " + about[1] + " రోజులు";
    const compared = /^(.+?)( · Quantity not compared: .+)$/.exec(key);
    if (compared)
      key = (storesLabels[compared[1]] ?? common(compared[1])) + compared[2];
    for (const [pattern, words] of patterns)
      if (pattern.test(key)) return key.replace(pattern, words);
    return storesLabels[key] ?? common(key);
  };
};
