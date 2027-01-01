import "../../../shared/words/billBook.js";
import { sentences } from "../../../shared/words/sentences.js";
import bill from "../../../shared/words/text/bill.json" with { type: "json" };
import book from "../../../shared/words/text/billBook.json" with { type: "json" };
import { qaText } from "../qa/words.js";
// The third is worded with the drawings; here it stands in the line of a gate.
const sentence = sentences({ ...bill, ...book, "Superseded by Rev {revision}": true });
// Work that may go into a bill is another word than the credit of a tax.
const meanings = { Eligible: "Eligible|bill" };
export const bookText = (lang) => {
  const common = qaText(lang);
  return (key) =>
    lang === "en"
      ? key
      : (sentence(lang, meanings[key] ?? key) ?? common(key));
};
