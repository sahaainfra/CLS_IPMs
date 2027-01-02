import "../../../shared/words/billHome.js";
import "../../../shared/words/billRa.js";
import "../../../shared/words/billDeviation.js";
import { sentences } from "../../../shared/words/sentences.js";
import bill from "../../../shared/words/text/bill.json" with { type: "json" };
import deviation from "../../../shared/words/text/billDeviation.json" with { type: "json" };
import ra from "../../../shared/words/text/billRa.json" with { type: "json" };
import { bookText } from "./bookWords.js";
const sentence = sentences({ ...bill, ...ra, ...deviation });
export const raText = (lang) => {
  const common = bookText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, key) ?? common(key)));
};
