import "../../../../shared/words/finStock.js";
import { ChevronRight } from "lucide-react";
import { Overlay } from "../../../platform/shell/ShellParts";
import { finText, fullDate } from "../words";
import { money, State } from "../centres/parts";
import "./stock.css";
// What the tabs of Stock in the books share. A word that means something else on another
// page has its own entry here.
const own = new Set(["Within the limit", "Below the limit", "Not known yet", "Used", "Theory", "Outstanding", "Value", "State", "Items", "Store"]);
export const stockText = (lang) => {
  const t = finText(lang);
  return (key) => (lang === "en" ? key : t(own.has(key) ? key + "|stock" : key));
};
export const figure = (milli, unit) =>
  milli == null ? "—" : (milli < 0 ? "−" : "") + (Math.abs(milli) / 1000).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + (unit ? " " + unit : "");
export const signedPercent = (bp) => (bp == null ? "—" : (bp > 0 ? "+" : bp < 0 ? "−" : "") + (Math.abs(bp) / 100).toLocaleString("en-IN", { minimumFractionDigits: bp % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " %");
/** A table on a desk, a card for each row on a phone.
 * columns: [heading, cell(row), isFigure, hide(row)]. The first column names the row. */
export function Table({ name, columns, rows, keyOf, t }) {
  return (
    <div className="accTable stockTable" data-table={name}>
      {/* On a phone the headings of the columns are gone: this one says what the cards are. */}
      <p className="stockGroup" aria-hidden="true">
        {t(columns[0][0])}
      </p>
      <table>
        <thead>
          <tr>
            {columns.map(([label, , number]) => (
              <th key={label} className={number ? "num" : undefined}>
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={keyOf(r)} data-row={keyOf(r)}>
              {columns.map(([label, cell, number, hide], i) =>
                i ? (
                  <td key={label} className={number ? "num" : undefined} data-name={t(label)} data-none={hide?.(r) || undefined}>
                    {cell(r)}
                  </td>
                ) : (
                  <th key={label} scope="row">
                    {cell(r)}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** A name that opens what stands behind it. */
export const Open = ({ children, onClick, label = undefined }) => (
  <button type="button" className="stockOpen" aria-haspopup="dialog" aria-label={label} onClick={onClick}>
    {children}
    <ChevronRight size={14} aria-hidden="true" />
  </button>
);
export const Name = ({ name, small }) => (
  // One element: in a card on a phone each child would get a column of its own.
  <span>
    {name}
    {small && <small>{small}</small>}
  </span>
);
const tones = { EQUAL: "good", DIFFERENCE: "bad", EMPTY: "wait" };
/** The stock ledger beside the books, in one line with its word. */
export function Check({ label, side, open, words, t }) {
  return (
    <li data-check={label} data-state={side.state}>
      <span>
        <b>{t(label)}</b>
        <small>
          {t("In Stores")} {money(side.storesPaise)} · {t("In the books")} {money(side.booksPaise)}
        </small>
      </span>
      <State tone={tones[side.state]}>{t(words[side.state]) + (side.differencePaise ? ": " + money(Math.abs(side.differencePaise)) : "")}</State>
      {side.reasons.length > 0 && (
        <button type="button" aria-haspopup="dialog" aria-label={t("Why") + ": " + t(label)} onClick={open}>
          {t("Why")}
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
/** Every paper whose two amounts are not the same, by the reason. */
export function Reasons({ title, side, words, close, t }) {
  return (
    <Overlay title={title} close={close} t={t}>
      <div className="accAbout">
        {side.reasons.map((r) => (
          <section key={r.kind} data-reason={r.kind}>
            <h3>
              {t(words[r.kind])} · {money(r.differencePaise)}
            </h3>
            <ul className="accLevels">
              {r.papers.map((p) => (
                <li key={p.doc} data-paper={p.no}>
                  <span>
                    <b>{p.no}</b>
                    <small>{fullDate(p.day)}</small>
                    <small>
                      {t("In Stores")} {money(p.storesPaise)} · {t("In the books")} {money(p.booksPaise)}
                    </small>
                  </span>
                  <span className="postMoney">{money(p.differencePaise)}</span>
                </li>
              ))}
            </ul>
            {r.count > r.papers.length && <p>{t("Only the first papers are listed")}</p>}
          </section>
        ))}
        <p>{t("In Stores less in the books. The reasons add up to the difference.")}</p>
      </div>
    </Overlay>
  );
}
