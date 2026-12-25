import { procLabels } from "../../../shared/i18n/locales/te/proc";
import { storesLabels } from "../../../shared/i18n/locales/te/stores";
import { finText } from "../fin/words";
export const quantity = (milli, unit) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }) +
  " " +
  unit;
export const monthTitle = (month, lang) =>
  new Date(month + "-01").toLocaleDateString(
    lang === "te" ? "te-IN" : "en-GB",
    {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    },
  );
// The words of the budget check, with the figures the server put in them.
/** @type {[RegExp, string][]} */
const gateWords = [
  [/^Within budget · (.+)$/, "బడ్జెట్‌లో ఉంది · $1"],
  [
    /^Over budget: blocked · (.+) left in (.+)$/,
    "బడ్జెట్ దాటింది: ఆగింది · $2లో మిగిలింది $1",
  ],
  [
    /^Over budget: (?:warning|allowed) · (.+) left in (.+)$/,
    "బడ్జెట్ దాటింది: హెచ్చరిక · $2లో మిగిలింది $1",
  ],
  [
    /^Not in the approved budget · (.+) is not in (.+)$/,
    "ఆమోదించిన బడ్జెట్‌లో లేదు · $2లో $1 లేదు",
  ],
  [
    /^Waiting for a revision · Allowed once (.+) is approved \(waiting with (.*)\)$/,
    "బడ్జెట్ సవరణ కోసం వేచి ఉంది · $1 ఆమోదమైతే కొనవచ్చు ($2 వద్ద ఉంది)",
  ],
  [
    /^Waiting for a revision · Needs (.+) more than (.+) has on (.+)\. Allowed once (.+) is approved \(waiting with (.*)\)$/,
    "బడ్జెట్ సవరణ కోసం వేచి ఉంది · $3లో $2 కంటే $1 ఎక్కువ కావాలి. $4 ఆమోదమైతే పంపవచ్చు ($5 వద్ద ఉంది)",
  ],
  [
    /^Over budget: blocked · Needs (.+) more than (.+) has on (.+)$/,
    "బడ్జెట్ దాటింది: ఆగింది · $3లో $2 కంటే $1 ఎక్కువ కావాలి",
  ],
  [
    /^Over budget: (?:warning|allowed) · Needs (.+) more than (.+) has on (.+)$/,
    "బడ్జెట్ దాటింది: హెచ్చరిక · $3లో $2 కంటే $1 ఎక్కువ కావాలి",
  ],
  [/^Is this for (.+)\?$/, "ఇది $1 కోసమా?"],
  [/^Received short (.+)$/, "వచ్చింది, $1 తక్కువ"],
  [/^Vendor on hold: .+$/, "విక్రేత నిలిపివేతలో ఉన్నారు"],
  [/^Payment term blocked: (.+)$/, "చెల్లింపు గడువు నిలిపివేయబడింది: $1"],
  [/^(.+) is not Active in the Item Master$/, "$1 ఐటెమ్ మాస్టర్‌లో వాడుకలో లేదు"],
  [
    /^(.+) is not in the approved budget(?: at this WBS code)?$/,
    "$1 ఆమోదించిన బడ్జెట్‌లో లేదు",
  ],
  [
    /^The order will need a budget revision: (.+) more than (.+) has$/,
    "ఆర్డర్‌కు బడ్జెట్ సవరణ కావాలి: $2 కంటే $1 ఎక్కువ",
  ],
  [
    /^The order will need (Rev \d+): (.+) more than (.+) has$/,
    "ఆర్డర్‌కు $1 కావాలి: $3 కంటే $2 ఎక్కువ",
  ],
];
export const procText = (lang) => {
  const common = finText(lang);
  return (key) => {
    if (lang !== "te") return key;
    for (const [pattern, words] of gateWords)
      if (pattern.test(key)) return key.replace(pattern, words);
    const uses = /^Uses (.+) of (.+) in Rev (\d+)$/.exec(key);
    if (uses)
      return "Rev " + uses[3] + "లోని " + uses[2] + "లో " + uses[1] + " వాడుతుంది";
    const late = /^Late (\d+) days?$/.exec(key);
    if (late) return late[1] + " రోజులు ఆలస్యం";
    const unit = /^The budget uses the unit (.+)$/.exec(key);
    if (unit) return "బడ్జెట్‌లో యూనిట్ " + unit[1];
    const check = /^bank change being checked(?: by (.+))?$/.exec(key);
    if (check)
      return (
        "బ్యాంక్ మార్పును తనిఖీ చేస్తున్నారు" + (check[1] ? " (" + check[1] + ")" : "")
      );
    return procLabels[key] ?? storesLabels[key] ?? common(key);
  };
};
