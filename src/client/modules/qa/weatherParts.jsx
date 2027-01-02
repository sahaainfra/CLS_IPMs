// The weather of a pour on its card: the figures, the warning with its measures, and who
// was told.
import { useState } from "react";
import { CloudRain } from "lucide-react";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { cardsApi } from "./pourParts";
import { clock, Facts, fromField, moment, toField } from "./rfiParts";
import { EntryForm, milli, whole } from "./testParts";
import "./additions.css";
const degrees = (v) => (v === null ? null : v / 1000 + " °C"),
  warm = (w) =>
    w.mostMilli === null ? null : w.leastMilli === null || w.leastMilli === w.mostMilli ? degrees(w.mostMilli) : `${w.leastMilli / 1000} – ${degrees(w.mostMilli)}`,
  rainWords = (w, t) =>
    w.rainPercent === null ? null : [`${w.rainPercent} %`, w.rainFrom && `${clock(w.rainFrom)} – ${clock(w.rainTo)}`].filter(Boolean).join(", ") || t("None");
// "Weather warning · Rain 70 %, 05:00 – 09:00", or that there is none.
const line = (w, t) =>
  !w.source
    ? t("No weather entered for this pour yet")
    : w.warnings.length
      ? t("Weather warning") + " · " + w.warnings.map((x) => t(x.word) + " " + (x.key === "RAIN" ? rainWords(w, t) : degrees(x.key === "HOT" ? w.mostMilli : w.leastMilli))).join(" · ")
      : t("No weather warning");
export const WeatherLine = ({ w, t }) => (
  <p className="weatherLine" role="note" data-weather={w.warnings.length ? "warning" : w.source ? "good" : "none"}>
    <CloudRain size={16} aria-hidden="true" />
    <span>{line(w, t)}</span>
  </p>
);
export function Weather({ d, act, t }) {
  const w = d.weather;
  return (
    <section className="siteCard" data-section="weather">
      <DeskSection title={t("Weather of the pour")} icon={CloudRain}>
        <WeatherLine w={w} t={t} />
        {w.source && (
          <Facts
            rows={[
              [t("Time of the pour"), [moment(w.from), w.to && clock(w.to)].filter(Boolean).join(" – ")],
              [t("Chance of rain"), rainWords(w, t)],
              [t("Temperature"), warm(w)],
              [t("From"), [t(w.sourceWord), w.readAt && moment(w.readAt)].filter(Boolean).join(" · ")],
              [t("Warning from"), `${w.limits.rain} % · ${w.limits.hot} °C · ${w.limits.cold} °C`],
            ]}
          />
        )}
        {w.warnings.length > 0 && (
          <>
            <h4 className="pourHead">{t("Measures")}</h4>
            <ul className="siteLevels" data-measures="">
              {w.measures.map((m) => (
                <li key={m.key} data-measure={m.key}>
                  <span>
                    {t(m.text)}
                    {m.key === "JOINT" && w.joint && <small>{w.joint}</small>}
                  </span>
                  <span className="siteState" data-tone={m.ticked ? "good" : "bad"}>
                    {t(m.ticked ? "Ready" : "Not ready yet")}
                  </span>
                </li>
              ))}
              {w.toldTo && (
                <li data-told="">
                  <span>
                    {t("Project Manager told")}
                    <small>{[w.toldTo, moment(w.toldAt)].join(" · ")}</small>
                  </span>
                </li>
              )}
            </ul>
            {w.reason && (
              <p className="siteNote">
                {w.reasonBy}: {w.reason}
              </p>
            )}
            {!w.settled && <p className="siteNote">{t("The pouring permission needs these measures, or a reason of the Project Manager.")}</p>}
          </>
        )}
        {w.can.enter && (
          <div className="siteButtons">
            {w.can.tick && (
              <button type="button" data-act="measures" onClick={() => act("measures")}>
                {t("Tick the measures")}
              </button>
            )}
            <button type="button" data-act="weather" onClick={() => act("weather")}>
              {t("Enter the weather")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
const Head = ({ d }) => (
  <p>
    <b>{d.reference}</b> · {d.title}
  </p>
);
export function WeatherForm({ d, ...props }) {
  const { t } = props,
    w = d.weather,
    [rain, wet] = useState(w.rainPercent === null ? "" : String(w.rainPercent));
  const later = (at) => new Date(Date.parse(at) + 8 * 3600000).toISOString();
  return (
    <EntryForm
      {...props}
      title={t("Weather of the pour")}
      press="Save"
      save={(v, send) =>
        send(`${cardsApi}/${d.id}/weather`, {
          from: fromField(v.from),
          to: fromField(v.to),
          rainPercent: whole(v.rain),
          ...(v.rainFrom && { rainFrom: fromField(v.rainFrom) }),
          ...(v.rainTo && { rainTo: fromField(v.rainTo) }),
          leastMilli: milli(v.least),
          mostMilli: milli(v.most),
        })
      }
    >
      <Head d={d} />
      <label>
        {t("Start of the pour")}
        <input name="from" type="datetime-local" required defaultValue={toField(w.from)} />
      </label>
      <label>
        {t("End of the pour")}
        <input name="to" type="datetime-local" required defaultValue={toField(w.to ?? later(w.from))} />
      </label>
      <label>
        {t("Chance of rain") + ", %"}
        <input name="rain" type="number" inputMode="numeric" min="0" max="100" step="1" required value={rain} onChange={(e) => wet(e.target.value)} />
      </label>
      {Number(rain) > 0 && (
        <>
          <label>
            {t("Rain from, if known")}
            <input name="rainFrom" type="datetime-local" defaultValue={w.rainFrom ? toField(w.rainFrom) : ""} />
          </label>
          <label>
            {t("Rain until, if known")}
            <input name="rainTo" type="datetime-local" defaultValue={w.rainTo ? toField(w.rainTo) : ""} />
          </label>
        </>
      )}
      <div className="sitePair">
        <label>
          {t("Coldest") + ", °C"}
          <input name="least" type="number" inputMode="decimal" min="-50" max="70" step="0.1" required defaultValue={w.leastMilli === null ? "" : w.leastMilli / 1000} />
        </label>
        <label>
          {t("Hottest") + ", °C"}
          <input name="most" type="number" inputMode="decimal" min="-50" max="70" step="0.1" required defaultValue={w.mostMilli === null ? "" : w.mostMilli / 1000} />
        </label>
      </div>
    </EntryForm>
  );
}
export function MeasureForm({ d, ...props }) {
  const { t } = props,
    w = d.weather,
    [ticked, set] = useState(w.measures.filter((m) => m.ticked).map((m) => m.key));
  return (
    <EntryForm
      {...props}
      title={t("Measures")}
      press="Save"
      save={(v, send) => send(`${cardsApi}/${d.id}/weather/measures`, { version: w.version, measures: ticked, joint: v.joint || null })}
    >
      <Head d={d} />
      <WeatherLine w={w} t={t} />
      <ul className="pourChecks">
        {w.measures.map((m) => (
          <li key={m.key} data-measure={m.key}>
            <label>
              <input
                type="checkbox"
                checked={ticked.includes(m.key)}
                onChange={(e) => set(e.target.checked ? [...ticked, m.key] : ticked.filter((k) => k !== m.key))}
              />
              {t(m.text)}
            </label>
          </li>
        ))}
      </ul>
      {ticked.includes("JOINT") && (
        <label>
          {t("Where the pour can stop")}
          <input name="joint" maxLength={100} required defaultValue={w.joint ?? ""} />
        </label>
      )}
    </EntryForm>
  );
}
