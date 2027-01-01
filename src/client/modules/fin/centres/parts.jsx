import { yearStart } from "../../../../shared/finCentres";
import { cash } from "../../../../shared/rupees";
import { todayIST } from "../../../../shared/today";
import { ApiState } from "../../../platform/workdesk/ApiState";
import "../accountSettings.css";
import "../postings.css";
import "./centres.css";
// What the pages of the centres share.
const tones = {
  "Within budget": "good",
  "Close to budget": "wait",
  "Over budget": "bad",
  "Not in the approved budget": "bad",
};
export const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
export const BudgetWord = ({ word, t }) =>
  word ? <State tone={tones[word]}>{t(word)}</State> : null;
export const money = (n) => (n == null ? "—" : cash(n));
/** A result is a profit or a loss in words, not only by its sign. */
export function Result({ paise, t }) {
  return (
    <span className="centreResult">
      <b className="postMoney" data-loss={paise < 0 || undefined}>
        {cash(paise)}
      </b>
      {paise !== 0 && (
        <State tone={paise < 0 ? "bad" : "good"}>
          {t(paise < 0 ? "Loss" : "Profit")}
        </State>
      )}
    </span>
  );
}
export const percent = (bp) =>
  bp == null ? "—" : (bp / 100).toFixed(2) + " %";
export const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
export const monthWord = (m, lang) =>
  new Date(m + "-15T00:00:00Z").toLocaleDateString(
    { te: "te-IN", hi: "hi-IN" }[lang] ?? "en-IN",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
// The last twelve months, this one first.
export const months = () => {
  const [y, m] = todayIST().split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7),
  );
};
export const year = "YEAR";
/** The days of a choice: one month, or the financial year up to today. */
export const daysOf = (choice) =>
  choice === year
    ? { from: yearStart(todayIST()), to: todayIST() }
    : { month: choice };
export const Period = ({ value, choose, withYear = false, lang, t }) => (
  <select
    aria-label={t("Period")}
    value={value}
    onChange={(e) => choose(e.target.value)}
  >
    {withYear && <option value={year}>{t("This financial year")}</option>}
    {months().map((m) => (
      <option key={m} value={m}>
        {monthWord(m, lang)}
      </option>
    ))}
  </select>
);
export function Loaded({ of: { data, error }, t, children }) {
  return data ? (
    children(data)
  ) : error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
}
export const Figures = ({ rows, t }) => (
  <dl className="postFigures centreFigures">
    {rows.map(([label, value, tone]) => (
      <div key={label} data-figure={label}>
        <dt>{t(label)}</dt>
        <dd data-tone={tone || undefined}>{value}</dd>
      </div>
    ))}
  </dl>
);
