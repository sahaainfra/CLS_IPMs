// Small parts that the pages of the NCRs share.
import { ncrsPath, severities } from "../../../shared/qa";
import { rupees } from "../site/deskParts";
import { amount } from "./rfiParts";
import "./requests.css";
import "./pour.css";
import "./ncr.css";
export const ncrsApi = ncrsPath.slice(1);
export { rupees };
// "Open" is also the word of a button. Here it is a state.
export const openWord = "Open|status";
export const ncrWord = (word) => (word === "Open" ? openWord : word);
const tones = { CLOSED: "good", CONCESSION_APPROVED: "good", OPEN: "bad" };
export const NcrWord = ({ d, t, big = false }) => (
  <span className={"siteState" + (big ? " pourWord" : "")} data-state={d.status} data-tone={tones[d.status]}>
    {t(ncrWord(d.stateWord))}
  </span>
);
export const Severity = ({ value, t }) => (
  <span className="siteState ncrSeverity" data-severity={value} data-tone={value === "MINOR" ? undefined : "bad"}>
    {t(severities[value] ?? value)}
  </span>
);
export const linesHeld = (n, t) => `${n} ${t(n === 1 ? "bill line held" : "bill lines held")}`;
export const daysWord = (n, t) => `${n} ${t(n === 1 ? "day" : "days")}`;
/** "16 man-days", "0.500 t" : a quantity in the words of its kind. */
export const used = (l, t) =>
  l.kind === "MATERIAL"
    ? amount(l.quantityMilli) + " " + l.unit
    : l.kind === "TEST"
      ? t("Order")
      : l.quantityMilli / 1000 + " " + t(l.kind === "LABOUR" ? "man-days" : "days");
