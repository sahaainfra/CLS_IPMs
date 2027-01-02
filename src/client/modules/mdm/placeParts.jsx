// What the pages of the basic rates and of lead and lift share: the switch of the place,
// its fields in a form, and a distance in words.
import { useState } from "react";
import { api } from "../../platform/api/client";
import { placeKey, rateBases } from "../../../shared/basicRates";
export { placeKey };
export const readPlace = (key) => {
  const [level, state, city] = (key || "").split("|");
  return { level, state: state || null, city: city || null };
};
// "CITY|MP|Bhopal" as a question for the server.
export const askPlace = (p) => ({
  level: p.level,
  ...(p.state && { state: p.state }),
  ...(p.city && { city: p.city }),
});
const grouped = [
  ["CITY", "Cities"],
  ["STATE", "States"],
];
// The choice that is no place: the rates that each project has of its own.
export const projectRates = ["", "Rates of the projects"];
// `first` are choices that are no place of the list, each as [value, words].
export function PlaceSwitch({ places, value, choose, first = [], t }) {
  const listed = places.some((p) => placeKey(p) === value) || first.some(([k]) => k === value),
    other = !listed && value ? readPlace(value) : null;
  return (
    <label className="placeSwitch">
      <span>{t("Place")}</span>
      <select aria-label={t("Place")} value={value} onChange={(e) => choose(e.target.value)}>
        {first.map(([key, words]) => (
          <option key={key} value={key}>
            {t(words)}
          </option>
        ))}
        {other && <option value={value}>{other.city ?? other.state}</option>}
        {grouped.map(([level, words]) => {
          const list = places.filter((p) => p.level === level);
          return list.length ? (
            <optgroup key={level} label={t(words)}>
              {list.map((p) => (
                <option key={placeKey(p)} value={placeKey(p)}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </label>
  );
}
// The state and the city of a form. A city is typed; the known ones are offered.
export function PlaceFields({ states, places, value, change, t, cityNeeded = false }) {
  return (
    <div className="sorAsk">
      <label>
        {t("State")}
        <select required={cityNeeded || undefined} value={value.state ?? ""} onChange={(e) => change({ ...value, state: e.target.value })}>
          <option value="">{t(cityNeeded ? "Choose" : "Everywhere (central)")}</option>
          {states.map((x) => (
            <option key={x.code} value={x.code}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      {(value.state || cityNeeded) && (
        <label>
          {t("City")} {!cityNeeded && <small>({t("empty for the whole state")})</small>}
          <input
            required={cityNeeded}
            maxLength={80}
            list="basicCities"
            value={value.city ?? ""}
            onChange={(e) => change({ ...value, city: e.target.value })}
          />
          <datalist id="basicCities">
            {places
              .filter((p) => p.city && (!value.state || p.state === value.state))
              .map((p) => (
                <option key={placeKey(p)} value={p.city} />
              ))}
          </datalist>
        </label>
      )}
    </div>
  );
}
// The level follows from what is filled in.
export const placeBody = (p) => ({
  level: p.state ? (p.city?.trim() ? "CITY" : "STATE") : "CENTRAL",
  state: p.state || undefined,
  city: p.city?.trim() || undefined,
});
export const km = (metres) => (metres / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) + " km";
export const paiseOf = (rupees) => Math.round(Number(rupees) * 100);
export const share = (bp) => (bp > 0 ? "+" : bp < 0 ? "−" : "") + (Math.abs(bp) / 100).toFixed(2) + " %";
// Looks for an item of a released book by words and gives the one that is pressed.
export function BookItem({ path, label, picked, pick, t }) {
  const [words, write] = useState(""),
    [rows, show] = useState(/** @type {any[] | null} */ (null)),
    [fault, fail] = useState("");
  async function find() {
    fail("");
    try {
      show((await api(path + "?" + new URLSearchParams({ search: words.trim() }))).rows);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div className="sorPick">
      <span>
        {t(label)}
        {picked && (
          <b className="basicPicked">
            {[picked.book, picked.year, picked.code].filter(Boolean).join(" ")}
          </b>
        )}
      </span>
      <div className="sorSearch">
        <input
          type="search"
          maxLength={80}
          value={words}
          aria-label={t(label)}
          placeholder={t("Search the released books")}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (words.trim()) find();
          }}
        />
        <button type="button" disabled={!words.trim()} onClick={find}>
          {t("Search")}
        </button>
      </div>
      {fault && <p role="alert">{t(fault)}</p>}
      {rows && (
        <ul className="sorFound">
          {rows.map((r) => (
            <li key={r.id} data-found={r.code}>
              <button
                type="button"
                className="sorCode"
                onClick={() => {
                  pick(r);
                  show(null);
                }}
              >
                {r.book} {r.code}
              </button>
              <p>{r.words}</p>
            </li>
          ))}
          {!rows.length && <li>{t("Nothing found")}</li>}
        </ul>
      )}
    </div>
  );
}
// Where a rate comes from, in one line.
export const sourceWords = (r, t, dates) =>
  r.copied
    ? t("Copied from {city}, {day}", { city: r.copied.city, day: dates(r.copied.day) })
    : [t(rateBases[r.basis]), r.source].filter(Boolean).join(" · ");
