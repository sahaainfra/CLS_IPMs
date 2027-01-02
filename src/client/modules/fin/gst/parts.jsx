import { heads, taxHeads } from "../../../../shared/gstLedgers";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { displayError } from "../../../../shared/words/serverWording";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { finText } from "../words";
import "../accountSettings.css";
import "../postings.css";
import "../payables.css";
import "../payments.css";
import "./gst.css";
// What the tabs of GST share.
export const gstText = (lang) => {
  const t = finText(lang);
  return (key) => {
    if (lang === "en" || typeof key !== "string") return key;
    const words = t(key);
    // A refusal of the server with a number in it.
    return words === key ? displayError({ message: key }, lang) : words;
  };
};
export const money = (n) => (n == null ? "—" : cash(n));
export const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
/** The figures of a month: a word, the amount and what stands behind it. */
export const Tiles = ({ rows, t }) => (
  <dl className="postFigures gstTiles">
    {rows.map(([label, value, tone, note]) => (
      <div key={label} data-figure={label}>
        <dt>{t(label)}</dt>
        <dd data-tone={tone || undefined}>{value}</dd>
        {note && <small>{note}</small>}
      </div>
    ))}
  </dl>
);
/** Rows of a ledger by the three heads of the tax. A tablet has the heads under the
 * word, a phone shows the total. */
export function HeadTable({ rows, labels, strong, caption, t }) {
  const wide = !usePhone(899),
    phone = usePhone(699);
  return wide ? (
    <div className="accTable gstTable">
      <table aria-label={caption}>
        <thead>
          <tr>
            <th>{t("Line")}</th>
            {heads.map((h) => (
              <th key={h} className="num">
                {taxHeads[h]}
              </th>
            ))}
            <th className="num">{t("Total")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.key}
              data-line={r.key}
              className={strong.includes(r.key) ? "gstSum" : undefined}
            >
              <th scope="row">{t(labels[r.key])}</th>
              {heads.map((h) => (
                <td key={h} className="num postMoney">
                  {money(r[h])}
                </td>
              ))}
              <td className="num postMoney">{money(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <dl className="gstLines">
      {rows.map((r) => (
        <div
          key={r.key}
          data-line={r.key}
          className={strong.includes(r.key) ? "gstSum" : undefined}
        >
          <dt>
            {t(labels[r.key])}
            {!phone && r.total !== null && (
              <small>
                {heads.map((h) => taxHeads[h] + " " + money(r[h])).join(" · ")}
              </small>
            )}
          </dt>
          <dd className="postMoney">{money(r.total)}</dd>
        </div>
      ))}
    </dl>
  );
}
/** "20 Dec 2026 · 2 days left" */
export const dueWords = (due, day, lang) =>
  !due.on
    ? null
    : due.daysLeft === 0
      ? say(lang, "Due today")
      : due.daysLeft > 0
        ? say(lang, "{n} days left", { n: due.daysLeft, count: due.daysLeft })
        : say(lang, "Late by {n} days", {
            n: -due.daysLeft,
            count: -due.daysLeft,
          });
