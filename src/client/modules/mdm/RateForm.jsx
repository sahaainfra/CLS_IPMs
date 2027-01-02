// One basic rate: a new one, or a new price of one that is there. It goes into the
// draft sheet of its place, where several rates are sent for release together.
import { useState } from "react";
import { rateBases, resourceKinds, surveyQuotes } from "../../../shared/basicRates";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { Failed, useSend } from "./partners/parts";
import { BookItem, PlaceFields, paiseOf, placeBody, placeKey } from "./placeParts";
// A line as the server keeps it, as the form and the sheet send it back.
export const lineBody = (l) => ({
  code: l.code,
  name: l.name,
  kind: l.kind,
  unit: l.unit,
  basis: l.basis,
  source: l.source,
  effective: l.effective,
  ratePaise: l.paise,
  atSource: l.atSource,
  bookItemId: l.bookItemId,
  ...(l.quotes && {
    quotes: l.quotes.map(({ supplier, paise, date }) => ({ supplier, paise, date })),
    chosen: l.quotes.findIndex((x) => x.chosen),
  }),
});
const empty = { supplier: "", rupees: "", date: "" };
export function RateForm({ form, states, places, sheets, close, done, actor: _actor, t }) {
  const { line, sheet } = form,
    [place, setPlace] = useState({ state: form.place.state, city: form.place.city }),
    [kind, setKind] = useState(line?.kind ?? "MATERIAL"),
    // A new price says anew where it comes from; a line of a draft keeps it.
    [basis, setBasis] = useState(line && (sheet ? line.basis !== "COPIED" : true) && line.basis !== "COPIED" ? line.basis : "QUOTATION"),
    [quotes, setQuotes] = useState(() =>
      Array.from({ length: surveyQuotes }, (_, i) =>
        sheet && line?.quotes?.[i]
          ? { supplier: line.quotes[i].supplier, rupees: String(line.quotes[i].paise / 100), date: line.quotes[i].date }
          : empty,
      ),
    ),
    [chosen, choose] = useState(Math.max(0, (sheet && line?.quotes?.findIndex((x) => x.chosen)) || 0)),
    [item, pick] = useState(line?.bookItemId ? { id: line.bookItemId, ...(line.book && { book: line.book.book, year: line.book.year, code: line.book.itemCode }) } : null),
    at = placeBody(place),
    { busy, error, send } = useSend((answer) => done({ id: answer.id, place: at })),
    survey = basis === "MARKET_SURVEY",
    quote = (i, more) => setQuotes(quotes.map((x, n) => (n === i ? { ...x, ...more } : x)));
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (k) => String(f.get(k) ?? "").trim(),
      made = {
        code: line?.code ?? text("code").toUpperCase(),
        name: line?.name ?? text("name"),
        kind,
        unit: line?.unit ?? text("unit"),
        basis,
        source: text("source"),
        effective: text("effective"),
        atSource: kind === "MATERIAL" && f.get("atSource") === "on",
        bookItemId: item?.id ?? null,
        ...(survey
          ? { quotes: quotes.map((x) => ({ supplier: x.supplier, paise: paiseOf(x.rupees), date: x.date })), chosen }
          : { ratePaise: paiseOf(text("rate")) }),
      };
    send(async (key) => {
      // The draft of this person at the place takes one more line.
      const own = sheet?.id ?? (placeKey(at) === placeKey(form.place) && sheets.find((x) => x.mine && x.state === "DRAFT")?.id),
        old = own ? await api("mdm/resource-rates/sheets/" + own) : null,
        others = (old?.lines ?? []).filter((l) => l.code !== made.code).map(lineBody);
      return api("mdm/resource-rates/sheets", {
        method: "POST",
        key,
        body: { ...(old ? { id: old.id, version: old.version, note: old.note } : at), lines: [...others, made] },
      });
    });
  }
  return (
    <Overlay title={line ? line.name + " · " + t("New rate") : t("Add rate")} close={close} t={t}>
      <form className="jmsPage jmsStack noteForm sorForm" onSubmit={submit}>
        {sheet ? null : <PlaceFields {...{ states, places, value: place, change: setPlace, t }} />}
        {!line && (
          <div className="sorAsk">
            <label>
              {t("Code")}
              <input name="code" required maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9.\/\-]*" />
            </label>
            <label>
              {t("Name")}
              <input name="name" required maxLength={120} />
            </label>
            <label>
              {t("Kind")}
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.entries(resourceKinds).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Unit")}
              <input name="unit" required maxLength={20} />
            </label>
          </div>
        )}
        <div className="sorAsk">
          <label>
            {t("Where the rate comes from")}
            <select value={basis} onChange={(e) => setBasis(e.target.value)}>
              {Object.entries(rateBases)
                .filter(([k]) => k !== "COPIED")
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
            </select>
          </label>
          {!survey && (
            <label>
              {t("Rate")} (₹{line && " " + t("per {unit}", { unit: line.unit })})
              <input name="rate" type="number" required min="0.01" step="0.01" inputMode="decimal" defaultValue={line ? line.paise / 100 : ""} />
            </label>
          )}
          <label>
            {t("Date")}
            <input name="effective" type="date" required defaultValue={sheet ? line?.effective : ""} />
          </label>
        </div>
        {survey && (
          <fieldset className="basicQuotes">
            <legend>{t("Three quotations. The chosen one gives the rate.")}</legend>
            {quotes.map((x, i) => (
              <div key={i} className="basicQuote" data-quote={i + 1}>
                <label className="basicChoose">
                  <input type="radio" name="chosen" checked={chosen === i} onChange={() => choose(i)} />
                  <span>{t("Quotation {n}", { n: i + 1 })}</span>
                </label>
                <input required maxLength={120} aria-label={t("Supplier")} placeholder={t("Supplier")} value={x.supplier} onChange={(e) => quote(i, { supplier: e.target.value })} />
                <input type="number" required min="0.01" step="0.01" inputMode="decimal" aria-label={t("Rate")} placeholder="₹" value={x.rupees} onChange={(e) => quote(i, { rupees: e.target.value })} />
                <input type="date" required aria-label={t("Date of the quotation")} value={x.date} onChange={(e) => quote(i, { date: e.target.value })} />
              </div>
            ))}
          </fieldset>
        )}
        <label>
          {t("Source")} ({t("optional")})
          <input name="source" maxLength={200} defaultValue={line && sheet ? (line.source ?? "") : ""} />
        </label>
        {kind === "MATERIAL" && (
          <label className="basicChoose">
            <input type="checkbox" name="atSource" defaultChecked={line?.atSource} />
            <span>{t("The rate is at the quarry or depot, without carriage")}</span>
          </label>
        )}
        <BookItem path="mdm/resource-rates/book-items" label="The same resource in a book" picked={item} pick={pick} t={t} />
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button className="primary" disabled={busy}>
            {t("Put into the draft")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
