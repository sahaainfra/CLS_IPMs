import "../../../shared/words/billHome.js";
import "../../../shared/words/billRa.js";
import "../../../shared/words/billDeductions.js";
import "../../../shared/words/billDeviation.js";
import "../../../shared/words/billGuarantees.js";
import { sentences } from "../../../shared/words/sentences.js";
import bill from "../../../shared/words/text/bill.json" with { type: "json" };
import deviation from "../../../shared/words/text/billDeviation.json" with { type: "json" };
import ra from "../../../shared/words/text/billRa.json" with { type: "json" };
import deductions from "../../../shared/words/text/billDeductions.json" with { type: "json" };
import guarantees from "../../../shared/words/text/billGuarantees.json" with { type: "json" };
import { bookText } from "./bookWords.js";
const sentence = sentences({ ...bill, ...ra, ...deductions, ...deviation, ...guarantees });
// Words that mean something else on other pages: the state of a bill is no state of India.
const own = new Set(["State", "Working", "Not yet", "Expected", "Up to", "Achieved", "Instalment"]);
export const raText = (lang) => {
  const common = bookText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, own.has(key) ? key + "|bill" : key) ?? common(key)));
};
