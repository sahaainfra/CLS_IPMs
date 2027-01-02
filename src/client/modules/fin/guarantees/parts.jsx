// What the page Guarantees and EMD shares with its record and its forms.
import { tones, words } from "../../../../shared/finGuarantees";
import { say } from "../../../../shared/words/say";
import { budgetText } from "../budget/parts";
import { State } from "../centres/parts";
import "../../../../shared/words/finGuarantees.js";
import "../centres/centres.css";
export { Loaded, money } from "../budget/parts";
export { State };
// The words of Accounts, and a refusal of the server with a number in it.
export const gText = budgetText;
const shade = { warn: "wait" };
export const Word = ({ x, lang, t }) => <State tone={shade[tones[x.word]] ?? tones[x.word]}>{x.word === "EXPIRING" ? say(lang, words.EXPIRING, { n: x.daysLeft }) : t(words[x.word])}</State>;
/** A guarantee that we gave is extended by our bank, one that we hold by the party. */
export const askLabel = (x) => (x.direction === "GIVEN" ? "Ask bank for extension" : "Ask the party for an extension");
