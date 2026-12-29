import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { indexText } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { Row, Word } from "../ctr/labourParts";
import { useWords } from "./partners/parts";
import "../ctr/measurements.css";
import "../ctr/debitNotes.css";
import "./sorLibrary.css";
export { useWords };
const stateWords = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Released",
  SUPERSEDED: "Superseded",
};
// An edition in force is active; a slip or an index is released.
export const PaperState = ({ state, edition = false, t }) => (
  <Word
    t={t}
    text={edition && state === "APPROVED" ? "Active" : stateWords[state]}
    good={state === "APPROVED"}
    bad={["RETURNED", "REJECTED"].includes(state)}
  />
);
export const stateWord = (state, t) =>
  t(state === "APPROVED" ? "Active" : stateWords[state]);
export const per = (paise, unit, t) =>
  cash(paise) + " " + t("per {unit}", { unit });
export const signed = (percent) =>
  (percent > 0 ? "+" : percent < 0 ? "−" : "") +
  Math.abs(percent).toFixed(2) +
  " %";
// The action of a page in its heading: an icon alone where the title needs the room.
export function HeadAction({ icon: Icon, label, ...button }) {
  const phone = usePhone();
  return (
    <button type="button" aria-label={phone ? label : undefined} {...button}>
      <Icon size={16} aria-hidden="true" />
      {!phone && label}
    </button>
  );
}
export const Wait = ({ error, t }) => (
  <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
);
// Long words are cut after a word; "More" shows them whole.
export function LongWords({ text, t, most = 150 }) {
  const [open, set] = useState(false);
  if (text.length <= most) return <>{text}</>;
  return (
    <>
      {open ? text : text.slice(0, text.lastIndexOf(" ", most)) + " … "}{" "}
      <button
        type="button"
        className="sorMore"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          set(!open);
        }}
      >
        {t(open ? "Show less" : "More")}
      </button>
    </>
  );
}
export function Pages({ page, size, total, turn, t }) {
  const last = Math.max(1, Math.ceil(total / size));
  if (last === 1) return null;
  return (
    <nav className="sorPages" aria-label={t("Pages")}>
      <button
        type="button"
        aria-label={t("Previous page")}
        disabled={page <= 1}
        onClick={() => turn(page - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <span>
        {(page - 1) * size + 1}–{Math.min(total, page * size)} / {total}
      </span>
      <button
        type="button"
        aria-label={t("Next page")}
        disabled={page >= last}
        onClick={() => turn(page + 1)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
// One step of the working: what it is, where it comes from, and the rate after it.
function stepWords(x, r, t, dates) {
  const book = r.book.code + " " + r.book.year;
  if (x.kind === "SLIP")
    return [
      t(x.added ? "Added by slip {number}" : "Slip {number}", {
        number: x.number,
      }),
      t("from {day}", { day: dates(x.from) }),
    ];
  if (x.kind === "INDEX")
    return [
      t("Cost index") + " × " + indexText(x.index.milli),
      [
        x.index.place,
        t("from {day}", { day: dates(x.index.from) }),
        x.index.circular,
        x.index.note,
      ]
        .filter(Boolean)
        .join(" · "),
    ];
  if (x.kind === "ESCALATION")
    return [
      t("Escalated from {book}, not the book's own rate", { book }),
      [
        x.from.place,
        t("Cost index") +
          " " +
          indexText(x.from.milli) +
          " ÷ " +
          indexText(x.to.milli),
        t("level of {year}", { year: x.year }),
      ].join(" · "),
    ];
  return [
    t(x.kind === "REGION" ? "Rate of the region" : "Rate of the book"),
    [book, t("Item {code}", { code: r.item.code }), x.region, r.book.note]
      .filter(Boolean)
      .join(" · "),
  ];
}
export function Working({ r, t, dates }) {
  return (
    <div className="sorWorking">
      <ol>
        {r.steps.map((x, i) => {
          const [title, about] = stepWords(x, r, t, dates);
          return (
            <li key={i}>
              <span>
                <b>{title}</b>
                <small>{about}</small>
              </span>
              <b className="num">{cash(x.paise)}</b>
            </li>
          );
        })}
      </ol>
      <div className="noteRow noteTotal">
        <span>{[r.place, dates(r.day)].filter(Boolean).join(" · ")}</span>
        <b>{per(r.paise, r.item.unit, t)}</b>
      </div>
      {r.noIndex && (
        <p className="noteWords muted" role="note">
          {t("No cost index for this place on this date.")}
        </p>
      )}
    </div>
  );
}
// The rate of one item as on a date, with every step of the working.
export function RateSheet({ item, book, close, t, dates }) {
  const [ask, set] = useState({
      place: book.places[0] ?? "",
      date: book.day,
      region: "",
      escalateTo: "",
    }),
    change = (key) => (e) => set({ ...ask, [key]: e.target.value }),
    released = ["APPROVED", "SUPERSEDED"].includes(book.state),
    priced = released && item.kind !== "NOT_PRICED",
    { data: r, error } = useServerData(
      priced && !!ask.date,
      "mdm/sor/items/" + item.id + "/rate",
      "",
      ask,
    ),
    newer = book.editions.filter(
      (e) => ["APPROVED", "SUPERSEDED"].includes(e.state) && e.from > book.from,
    );
  return (
    <Overlay title={t("Rate as on a date")} close={close} t={t}>
      <div className="jmsPage jmsStack notePage sorSheet">
        <div className="noteWho">
          <strong>{item.code}</strong>
          <small>
            {book.code} · {book.year}
          </small>
        </div>
        <p className="noteWords">{item.words}</p>
        {item.labour != null && (
          <Row label={t("Labour in the rate")}>{cash(item.labour)}</Row>
        )}
        {item.material != null && (
          <Row label={t("Material in the rate")}>{cash(item.material)}</Row>
        )}
        {item.note && <p className="noteWords muted">{item.note}</p>}
        {item.analysis && (
          <Row label={t("Analysis in the data book")}>{item.analysis}</Row>
        )}
        {!priced ? (
          <p className="noteWords muted">
            {t(
              released
                ? "A heading has no rate"
                : "The edition is not released yet",
            )}
          </p>
        ) : (
          <>
            <div className="sorAsk">
              {book.indexOn && (
                <label>
                  {t("Place")}
                  <select value={ask.place} onChange={change("place")}>
                    <option value="">{t("Without a place")}</option>
                    {book.places.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {t("Date")}
                <input
                  type="date"
                  required
                  value={ask.date}
                  onChange={change("date")}
                />
              </label>
              {item.regions && (
                <label>
                  {t("Region")}
                  <select value={ask.region} onChange={change("region")}>
                    <option value="">{t("Rate of the book")}</option>
                    {Object.keys(item.regions).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              )}
              {book.escalateOn && newer.length > 0 && (
                <label>
                  {t("Bring to the year")}
                  <select
                    value={ask.escalateTo}
                    onChange={change("escalateTo")}
                  >
                    <option value="">{t("Not escalated")}</option>
                    {newer.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.year}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {r ? (
              <Working {...{ r, t, dates }} />
            ) : (
              <Wait error={error} t={t} />
            )}
          </>
        )}
      </div>
    </Overlay>
  );
}
