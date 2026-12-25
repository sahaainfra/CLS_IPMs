// The words of the approval protocol of Stores papers. English keys, Telugu
// values; sentences with a name or a figure are patterns.
const te = {
  Check: "తనిఖీ",
  Approve: "ఆమోదం",
  Finance: "ఆర్థిక విభాగం",
  Acknowledge: "అందినట్టు ఒప్పుకోవడం",
  Approval: "ఆమోదం",
  History: "చరిత్ర",
  Issue: "ఇష్యూ",
  Return: "వాపసు",
  Transfer: "బదిలీ",
  "Project Manager": "ప్రాజెక్ట్ మేనేజర్",
  "Project Director": "ప్రాజెక్ట్ డైరెక్టర్",
  "Procurement Manager": "కొనుగోలు మేనేజర్",
  "Procurement In-charge": "కొనుగోలు ఇన్‌చార్జ్",
  Director: "డైరెక్టర్",
  CFO: "ముఖ్య ఆర్థిక అధికారి",
  "Site Engineer": "సైట్ ఇంజనీర్",
  Storekeeper: "స్టోర్‌కీపర్",
  "Storekeeper or Site Engineer": "స్టోర్‌కీపర్ లేదా సైట్ ఇంజనీర్",
  "Month-end run": "నెల చివరి లెక్క",
  "Project Manager check": "ప్రాజెక్ట్ మేనేజర్ తనిఖీ",
  "Site Engineer check": "సైట్ ఇంజనీర్ తనిఖీ",
  "Storekeeper check": "స్టోర్‌కీపర్ తనిఖీ",
  "Site Accountant check": "సైట్ అకౌంటెంట్ తనిఖీ",
  "Quality check": "క్వాలిటీ తనిఖీ",
  "Quality release": "క్వాలిటీ విడుదల",
  "Project Manager, sending": "ప్రాజెక్ట్ మేనేజర్, పంపే సైట్",
  "Project Manager, receiving": "ప్రాజెక్ట్ మేనేజర్, అందుకునే సైట్",
  "Site Engineer check, receiving": "సైట్ ఇంజనీర్ తనిఖీ, అందుకునే సైట్",
  "Second counter check": "రెండో వ్యక్తి లెక్క తనిఖీ",
  "Receiver check": "అందుకున్నవారి తనిఖీ",
  "Security check, out and back": "సెక్యూరిటీ తనిఖీ, బయటకు మరియు తిరిగి",
  "Gate, out": "గేటు, బయటకు",
  "Gate, back": "గేటు, తిరిగి",
  Dispatch: "పంపడం",
  Receipt: "రసీదు",
  "No free issue": "ఉచిత ఇష్యూ కాదు",
  "No sale value": "అమ్మకం విలువ లేదు",
  "Not a cash purchase": "నగదు కొనుగోలు కాదు",
  "Not past its shelf life": "వాడే గడువు దాటలేదు",
  "No item on quality hold": "క్వాలిటీ కోసం ఆపిన వస్తువు లేదు",
  "Not received by measurement": "కొలతతో తీసుకోలేదు",
  "No second counter was named": "రెండో వ్యక్తి పేరు ఇవ్వలేదు",
  "no Site Accountant on this project": "ఈ ప్రాజెక్ట్‌లో సైట్ అకౌంటెంట్ లేరు",
  "The Site Engineer checks it": "సైట్ ఇంజనీర్ తనిఖీ చేస్తారు",
  "The Storekeeper checks it": "స్టోర్‌కీపర్ తనిఖీ చేస్తారు",
  "Nothing to recover": "రాబట్టాల్సినది ఏదీ లేదు",
  "Excess below ₹1 lakh": "ఎక్కువ వాడకం ₹1 లక్ష కంటే తక్కువ",
  "The budget stops this requisition": "బడ్జెట్ ఈ అభ్యర్థనను ఆపింది",
  "Waiting for the challan photo": "చలానా ఫోటో కోసం వేచి ఉంది",
  // What does not happen while the paper is on its way.
  "Nothing enters stock": "స్టాక్‌లో ఏమీ చేరదు",
  "Not allocated and not issued": "కేటాయించరు, ఇష్యూ చేయరు",
  "Not posted to stock": "స్టాక్‌లో చేరదు",
  "The supplier's bill is not paid": "సరఫరాదారు బిల్లు చెల్లించరు",
  "Not handed over": "అప్పగించరు",
  "Not back in stock": "తిరిగి స్టాక్‌లో చేరదు",
  "Not dispatched": "పంపరు",
  "Not allowed out": "బయటకు వెళ్లనివ్వరు",
  "Stock does not change": "స్టాక్ మారదు",
  "Stock and cost do not change": "స్టాక్, ఖర్చు మారవు",
  "No value changes": "విలువ మారదు",
  "Not final and no recovery": "తుది కాదు, రికవరీ ఉండదు",
  "Prints say DRAFT": "ప్రింట్‌పై DRAFT అని ఉంటుంది",
  "The old level stays in force": "పాత స్థాయి అమలులో ఉంటుంది",
  "Nothing waits": "ఏదీ ఆగదు",
  // When a step is needed.
  always: "ఎప్పుడూ",
  "between projects": "ప్రాజెక్టుల మధ్య",
  "within 24 hours": "24 గంటల్లో",
  "when it is sold": "అమ్మినప్పుడు",
  "when it stays without a PO": "PO లేకుండానే ఉంటే",
  "when it is received by measurement or the weighbridge differs":
    "కొలతతో తీసుకున్నప్పుడు లేదా వేబ్రిడ్జ్ తేడా ఉన్నప్పుడు",
  "when an item is on quality hold": "వస్తువు క్వాలిటీ కోసం ఆగినప్పుడు",
  "when the Storekeeper made it": "స్టోర్‌కీపర్ తయారు చేస్తే",
  "when the Site Engineer made it": "సైట్ ఇంజనీర్ తయారు చేస్తే",
  "when something is recovered": "రికవరీ ఉన్నప్పుడు",
  "where the project has one": "ప్రాజెక్ట్‌లో ఉంటే",
  "where the project has a Site Accountant": "ప్రాజెక్ట్‌లో సైట్ అకౌంటెంట్ ఉంటే",
  "for stock past its shelf life": "వాడే గడువు దాటిన స్టాక్‌కు",
  Took: "పట్టిన సమయం",
  "Due back": "తిరిగి రావాల్సిన తేదీ",
};
/** @type {[RegExp, string][]} */
const patterns = [
  [/^below (.+)$/, "$1 కంటే తక్కువ"],
  [
    /^In the plan, within budget and below (.+)$/,
    "ప్రణాళికలో ఉంది, బడ్జెట్‌లో ఉంది, $1 కంటే తక్కువ",
  ],
  [/^measured (.+)$/, "కొలత $1"],
  [/^(.+) allocated$/, "$1 కేటాయించారు"],
  [
    /^when it is not in the plan, over the budget, or from (.+)$/,
    "ప్రణాళికలో లేనప్పుడు, బడ్జెట్ దాటినప్పుడు, లేదా $1 నుండి",
  ],
  [/^for a cash purchase from (.+)$/, "నగదు కొనుగోలు $1 నుండి"],
  [
    /^for a free issue to a subcontractor from (.+)$/,
    "సబ్‌కాంట్రాక్టర్‌కు ఉచిత ఇష్యూ $1 నుండి",
  ],
  [/^for damaged material from (.+)$/, "పాడైన సరుకు $1 నుండి"],
  [/^between projects, from (.+)$/, "ప్రాజెక్టుల మధ్య, $1 నుండి"],
  [/^when it does not come back, or from (.+)$/, "తిరిగి రానప్పుడు, లేదా $1 నుండి"],
  [/^from (.+)$/, "$1 నుండి"],
  [/^(.+) on leave: with (.+) as cover$/, "$1 సెలవులో ఉన్నారు: బదులుగా $2 వద్ద"],
];
/** @type {[RegExp, string][]} */
const stops = [
  [/^(.+) until (.+) sends it again$/, "$2 మళ్లీ పంపే వరకు "],
  [/^(.+) until (.+) sends it$/, "$2 పంపే వరకు "],
  [/^(.+) until (.+) approves$/, "$2 ఆమోదించే వరకు "],
  [/^(.+) until (.+) checks$/, "$2 తనిఖీ చేసే వరకు "],
];
export const approvalText = (language) => {
  if (language !== "te") return (key) => key;
  const say = (key) => {
    if (te[key]) return te[key];
    for (const [pattern, words] of stops) {
      const found = pattern.exec(key);
      if (found)
        return (
          words.replace("$2", say(found[2]).replaceAll(" or ", " లేదా ")) +
          say(found[1])
        );
    }
    for (const [pattern, words] of patterns)
      if (pattern.test(key)) return key.replace(pattern, words);
    return key;
  };
  return say;
};
