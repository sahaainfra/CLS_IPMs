import { useState } from "react";
import { cash } from "../../../shared/rupees";
import { Overlay } from "../../platform/shell/ShellParts";
import { Problem, useSend } from "./ohpParts";
const milli = (v) => Math.round(Number(v) * 1000),
  paise = (v) => Math.round(Number(v) * 100);
const Acts = ({ busy, close, t }) => (
  <div className="noteActs">
    <button type="button" onClick={close}>
      {t("Cancel")}
    </button>
    <button className="primary" disabled={busy}>
      {t("Save")}
    </button>
  </div>
);
// Accounts enter three figures of a closed year.
export function BookYearForm({ d, close, done, t }) {
  const { busy, error, send } = useSend(done),
    f = d.figures;
  return (
    <Overlay title={t("Figures of the year")} close={close} t={t}>
      <form
        className="noteForm ohpSheet"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget));
          send("bd/ohp/book-years", {
            year: d.year,
            headOfficePaise: paise(v.headOffice),
            tenderingPaise: paise(v.tendering),
            turnoverPaise: paise(v.turnover),
            source: String(v.source).trim(),
          });
        }}
      >
        <p className="muted">{t("Financial year {year}", { year: d.year })}</p>
        {[
          ["headOffice", "Head office cost", f?.headOfficePaise],
          ["tendering", "Tendering cost", f?.tenderingPaise],
          ["turnover", "Turnover", f?.turnoverPaise],
        ].map(([name, label, value]) => (
          <label key={name}>
            {t(label)} (₹)
            <input
              name={name}
              type="number"
              inputMode="decimal"
              required
              min={name === "turnover" ? 1 : 0}
              step="0.01"
              defaultValue={value == null ? "" : value / 100}
            />
            {value != null && <small>{cash(value)}</small>}
          </label>
        ))}
        <label>
          {t("Where the figures come from")}
          <input
            name="source"
            required
            maxLength={200}
            defaultValue={f?.source}
          />
        </label>
        <Problem words={error} t={t} />
        <Acts {...{ busy, close, t }} />
      </form>
    </Overlay>
  );
}
// The Estimation Manager types what a book uses in its own analysis.
export function NormForm({ d, row, close, done, t }) {
  const { busy, error, send } = useSend(done),
    [remove, mark] = useState(false),
    old = !!row.id;
  return (
    <Overlay title={t("Figure of a book")} close={close} t={t}>
      <form
        className="noteForm ohpSheet"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)),
            place = old
              ? { bookId: row.bookId, kind: row.kind }
              : { bookId: v.bookId, kind: v.kind };
          send(
            "bd/ohp/norms",
            remove
              ? { ...place, remove }
              : {
                  ...place,
                  pctMilli: milli(v.percent),
                  page: String(v.page).trim(),
                  note: String(v.note).trim(),
                },
          );
        }}
      >
        <label>
          {t("Book of rates")}
          <select
            name="bookId"
            required
            disabled={old}
            defaultValue={row.bookId ?? ""}
          >
            <option value="" disabled>
              {t("Choose")}
            </option>
            {d.books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} {b.year}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Component")}
          <select
            name="kind"
            required
            disabled={old}
            defaultValue={row.kind ?? ""}
          >
            <option value="" disabled>
              {t("Choose")}
            </option>
            {d.kinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {t(k.name)}
              </option>
            ))}
          </select>
        </label>
        <div className="ohpPair">
          <label>
            {t("Percentage")} (%)
            <input
              name="percent"
              type="number"
              inputMode="decimal"
              required={!remove}
              min={0}
              max={100}
              step="0.001"
              defaultValue={old ? row.pctMilli / 1000 : ""}
            />
          </label>
          <label>
            {t("Page in the book")}
            <input
              name="page"
              required={!remove}
              maxLength={40}
              defaultValue={row.page}
            />
          </label>
        </div>
        <label>
          {t("Note")} ({t("optional")})
          <input name="note" maxLength={200} defaultValue={row.note ?? ""} />
        </label>
        {old && (
          <label className="ohpTick">
            <input
              type="checkbox"
              checked={remove}
              onChange={(e) => mark(e.target.checked)}
            />
            {t("Remove this figure")}
          </label>
        )}
        <Problem words={error} t={t} />
        <Acts {...{ busy, close, t }} />
      </form>
    </Overlay>
  );
}
