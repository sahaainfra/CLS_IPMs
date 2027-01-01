import { ChevronRight, Download, Printer } from "lucide-react";
import { useState } from "react";
import { sideOf } from "../../../../shared/finBooks";
import { tracePath, traceTo } from "../../../../shared/finTrace";
import { cash } from "../../../../shared/rupees";
import { displayError } from "../../../../shared/words/serverWording";
import { paperFile, saveBlob } from "../../../platform/print/paperFiles";
import { PrintSheet } from "../../../platform/print/PrintSheet";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { finText, fullDate } from "../words";
import "../accountSettings.css";
import "../postings.css";
import "./books.css";
// What the books, the ledger and the vouchers share.
// Words that mean something else on other pages.
const own = {
  Opening: "Opening|voucher",
  "Head office": "Head office|place",
};
export const bookText = (lang) => {
  const t = finText(lang);
  return (key) => {
    if (lang === "en" || typeof key !== "string") return key;
    const words = t(own[key] ?? key);
    // A refusal of the server with a number or a day in it.
    return words === key ? displayError({ message: key }, lang) : words;
  };
};
/** An amount with the word of its side. */
export const sided = (paise, t) =>
  paise == null
    ? t("Hidden")
    : cash(Math.abs(paise)) + (paise ? " " + t(sideOf(paise)) : "");
export const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
/** The words of a narration in the language of the person. What the engine wrote
 * is made of parts, and a part that is no word stays as it is. */
export const narration = (words, t) =>
  words
    .split(" · ")
    .map((x) => (x.startsWith("gross ") ? t("Gross") + " " + x.slice(6) : t(x)))
    .join(" · ");
export const Link = ({ children, label = undefined, onClick }) => (
  <button
    type="button"
    className="bookLink"
    aria-label={label}
    onClick={onClick}
  >
    {children}
    <ChevronRight size={14} aria-hidden="true" />
  </button>
);
/** The paper behind a line: its number opens where the money went. */
export function Paper({ paper, no, tools: { go, hasPath, scope, t } }) {
  return paper?.no && hasPath(tracePath) ? (
    <Link
      label={t("Where this money went") + ": " + paper.no}
      onClick={() => go(traceTo(paper.type, paper.id), "All", "", scope)}
    >
      {paper.no}
    </Link>
  ) : (
    no
  );
}
export function Loaded({ of: { data, error }, t, children }) {
  return data ? (
    children(data)
  ) : error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
}
/** Two days, and what a page adds to them. */
export function Days({ from, to, set, t, children = null }) {
  return (
    <div className="bookBar">
      {[
        ["from", "First day", from],
        ["to", "Last day", to],
      ].map(([key, label, value]) => (
        <label key={key}>
          {t(label)}
          <input
            type="date"
            required
            value={value ?? ""}
            onChange={(e) => {
              const day = e.target.value;
              if (!day) return;
              // The other day moves with the one that passes it.
              set({
                [key]: day,
                ...(key === "from" && to < day && { to: day }),
                ...(key === "to" && from > day && { from: day }),
              });
            }}
          />
        </label>
      ))}
      {children}
    </div>
  );
}
/** PDF and Excel in the report standard. */
export function Files({ path, name, query, lang, t }) {
  const [printing, print] = useState(false),
    [fault, fail] = useState("");
  async function excel() {
    fail("");
    try {
      const { blob } = await paperFile(path, { ...query, format: "xlsx" });
      saveBlob(blob, name + ".xlsx");
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <span className="bookFiles">
      <button type="button" onClick={() => print(true)}>
        <Printer size={16} aria-hidden="true" />
        {t("PDF")}
      </button>
      <button type="button" onClick={excel}>
        <Download size={16} aria-hidden="true" />
        {t("Excel")}
      </button>
      {fault && <span role="alert">{t(fault)}</span>}
      {printing && (
        <PrintSheet
          path={path}
          fileName={name + ".pdf"}
          language={lang}
          extra={{ ...query, format: "pdf" }}
          close={() => print(false)}
          t={t}
          plain
        />
      )}
    </span>
  );
}
export const Pages = ({ page, more, turn, t }) =>
  (page > 1 || more) && (
    <div className="bookPages">
      <button
        type="button"
        disabled={page === 1}
        onClick={() => turn(page - 1)}
      >
        {t("Previous page")}
      </button>
      <span>{page}</span>
      <button type="button" disabled={!more} onClick={() => turn(page + 1)}>
        {t("Next page")}
      </button>
    </div>
  );
const End = ({ label, day, paise, t }) => (
  <tr className="bookEnd" data-end={label}>
    <td data-name={t("Date")}>{fullDate(day)}</td>
    <th scope="row" colSpan={4}>
      {t(label)}
    </th>
    <td className="num" data-name={t("Balance")}>
      {sided(paise, t)}
    </td>
  </tr>
);
/** The lines of one account with the balance after each of them. */
export function AccountTable({ x, from, to, open, tools, last = true }) {
  const { t } = tools;
  return (
    <div className="accTable bookTable">
      <table>
        <thead>
          <tr>
            <th>{t("Date")}</th>
            <th>{t("Voucher")}</th>
            <th>{t("Narration")}</th>
            <th className="num">{t("Dr")}</th>
            <th className="num">{t("Cr")}</th>
            <th className="num">{t("Balance")}</th>
          </tr>
        </thead>
        <tbody>
          {x.page === 1 && (
            <End
              label="Opening balance"
              day={from}
              paise={x.openingPaise}
              t={t}
            />
          )}
          {x.lines.map((l) => (
            <tr key={l.id} data-line={l.journal.number}>
              <td data-name={t("Date")}>{fullDate(l.day)}</td>
              <th scope="row">
                <Link onClick={() => open(l.journal.id)}>
                  {l.journal.number}
                </Link>
              </th>
              <td className="bookWords">
                <span>
                  {narration(l.narration, t)}
                  <small>
                    <Paper paper={l.paper} no={null} tools={tools} />
                    {[l.project, l.wbs, l.costCode, l.partner]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </td>
              {["debitPaise", "creditPaise"].map((k, i) => (
                <td
                  key={k}
                  className="num"
                  data-name={t(i ? "Cr" : "Dr")}
                  data-none={l[k] === 0 || undefined}
                >
                  {l[k] == null ? t("Hidden") : l[k] ? cash(l[k]) : ""}
                </td>
              ))}
              <td className="num" data-name={t("Balance")}>
                {sided(l.balancePaise, t)}
              </td>
            </tr>
          ))}
          {last && !x.more && (
            <End
              label="Closing balance"
              day={to}
              paise={x.closingPaise}
              t={t}
            />
          )}
        </tbody>
      </table>
    </div>
  );
}
