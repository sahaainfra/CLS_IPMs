import { ChevronRight } from "lucide-react";
import { sideOf } from "../../../../shared/finParties";
import { cash } from "../../../../shared/rupees";
import { finText } from "../words";
// Words that mean something else on other pages.
const own = {
  Party: "Party|ledger",
  Statement: "Statement|party",
  Differs: "Differs|balance",
  "Not checked yet": "Not checked yet|books",
};
export const partyText = (lang) => {
  const t = finText(lang);
  return (key) => (lang === "en" ? key : t(own[key] ?? key));
};
// Small parts of the party ledgers, the same on every page of them.
/** An amount with the word of its side. */
export const sided = (paise, t) =>
  paise == null
    ? t("Hidden")
    : cash(Math.abs(paise)) + (paise ? " " + t(sideOf(paise)) : "");
/** An amount that a module may not know yet. */
export const known = (paise) => (paise == null ? "—" : cash(paise));
export const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
/** The figures over a page, a word and an amount each. */
export function Figures({ rows, t }) {
  return (
    <dl className="partyFigures">
      {rows.filter(Boolean).map(([label, value, note, tone]) => (
        <div key={label} data-figure={label}>
          <dt>{t(label)}</dt>
          <dd data-tone={tone || undefined}>
            {value}
            {note && <small>{note}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
/** The number of a paper: a link for a person who may open it. */
export function PaperNo({ no, link, go, hasPath }) {
  return link && hasPath(link.path) ? (
    <button
      type="button"
      className="partyLink"
      onClick={() => go(link.path, "All", link.id, link.project)}
    >
      {no}
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  ) : (
    <b>{no}</b>
  );
}
/** A name with its value, a line under a line. */
export const Fact = ({ label, children, note = "" }) => (
  <li>
    <span>
      {label}
      {note && <small>{note}</small>}
    </span>
    <span className="postMoney">{children}</span>
  </li>
);
