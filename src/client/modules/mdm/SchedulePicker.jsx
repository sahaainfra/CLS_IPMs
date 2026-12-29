import { BookOpenText } from "lucide-react";
import { useState } from "react";
import { indexText } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { LongWords, per, useWords, Wait } from "./sorParts";
// What an analysis is compared with, in one line: the edition and year, the
// item, and the index of the place.
export const comparedWith = (c, t) =>
  [
    c.edition + " " + c.year,
    c.code,
    c.place
      ? c.place + " " + indexText(c.milli)
      : c.milli !== 100000 && indexText(c.milli),
    cash(c.paise),
    c.noIndex && t("No cost index for this place on this date."),
  ]
    .filter(Boolean)
    .join(" · ");
// Chooses an item of the company's schedules, and the place of its cost index.
export function SchedulePicker({ actor, chosen, place, choose }) {
  const { t } = useWords(actor),
    [open, set] = useState(false);
  return (
    <div className="sorPick">
      <button type="button" onClick={() => set(true)}>
        <BookOpenText size={16} aria-hidden="true" />
        {t("Company schedules")}
      </button>
      {chosen && <small>{comparedWith(chosen, t)}</small>}
      {open && (
        <Picker
          {...{ place, t }}
          close={() => set(false)}
          choose={(x) => {
            set(false);
            choose(x);
          }}
        />
      )}
    </div>
  );
}
function Picker({ place: old, close, choose, t }) {
  const [text, write] = useState(""),
    [ask, search] = useState(""),
    [place, at] = useState(old || ""),
    places = useServerData(true, "mdm/sor/cost-index").data?.places ?? [],
    { data, error } = useServerData(!!ask, "mdm/sor/search", "", { q: ask });
  return (
    <Overlay title={t("Company schedules")} close={close} t={t}>
      <div className="jmsPage jmsStack notePage sorSheet">
        <label>
          {t("Place of the cost index")}
          <select value={place} onChange={(e) => at(e.target.value)}>
            <option value="">{t("Without a place")}</option>
            {places.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <form
          role="search"
          className="sorSearch"
          onSubmit={(e) => {
            e.preventDefault();
            search(text.trim());
          }}
        >
          <input
            type="search"
            enterKeyHint="search"
            maxLength={200}
            value={text}
            aria-label={t("Search every book")}
            placeholder={t("Search every book")}
            onChange={(e) => write(e.target.value)}
          />
          <button disabled={!text.trim()}>{t("Search")}</button>
        </form>
        {!ask ? null : !data ? (
          <Wait error={error} t={t} />
        ) : (
          <ul className="sorFound">
            {data.rows.map((r) => (
              <li key={r.id} data-code={r.code}>
                <div>
                  <button
                    type="button"
                    className="sorCode"
                    onClick={() => choose({ sorId: r.id, sorPlace: place })}
                  >
                    {r.code}
                  </button>
                  <b className="num">{per(r.rate, r.unit, t)}</b>
                </div>
                <p>
                  <LongWords text={r.words} t={t} />
                </p>
                <small>
                  {r.book.code} {r.book.year}
                </small>
              </li>
            ))}
            {!data.rows.length && <li>{t("No item has all these words")}</li>}
          </ul>
        )}
      </div>
    </Overlay>
  );
}
